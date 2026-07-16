import { styles, styleToAnsi, visibleLength, wrapToLines, stripAnsi } from "../ansi.js";
import { renderInlineAnsi, renderTableRows, renderCanvasRows, MIN_FIELD_WIDTH } from "./render.js";
import { evaluate } from "../expr.js";
import { collectPalettes } from "../palette.js";
import { collectThemes, resolveThemeStyle, resolveBaseTextStyle } from "../theme.js";

const { RESET } = styles;

// A layout turns a document AST into a flat, screen-agnostic array of lines
// plus block metadata (where each block starts/ends, and — for blocks that
// can overflow horizontally, currently code blocks and tables, including
// ones nested inside a quote — how wide their content actually is). It knows nothing
// about a real terminal: no size queries, no cursor moves, no raw mode. That
// split is what lets scrolling math (viewport.js) and layout be unit-tested
// without a TTY, and lets a future DOM host reuse the same block model
// instead of this line grid.
//
// Every produced line is self-contained w.r.t. ANSI state (its own opening
// codes + trailing RESET), because lines are displayed independently once
// scrolling clips out a window of them — they're never guaranteed to be
// printed as one contiguous block starting from column/row zero.
//
// `blocks` is flat and in document order, depth-first: a quote contributes
// no entry of its own (it has no scrollable content), but each of its
// children — including a nested quote's own children — gets a real entry at
// the point it's encountered, exactly like a top-level block. That's what
// lets Tab-focus and horizontal scroll reach a code block or table nested
// inside a quote: it's just another entry in the same flat array, with its
// own `viewportWidth` (the width left over after the enclosing quote markers).
//
// `focusables` is a second flat, document-order list of every element the
// CLI runtime's Tab key should be able to reach: scrollable code blocks and
// tables (`{ type: "scroll", blockIndex }`, referencing the `blocks` entry above),
// `[input:name]` fields (`{ type: "input", name }`), `[action:id|label]`
// buttons (`{ type: "action", id, label }`), and `[label](url)` links
// (`{ type: "link", url, external, blockIndex, node }` — `node` is the
// link's own AST node, kept so focus can be matched by instance rather than
// by URL, since two links to the same target must be focusable
// independently; `node` alone isn't quite enough, though, because a `@for`
// loop re-renders the very same link node once per iteration, so `blockIndex`
// — fresh per iteration, same as for any other block — is paired with it to
// tell those iterations apart). `state`/`focus` (the live app state and
// `{ input, action, link }` naming whichever one is currently focused, `link`
// holding that same `{ blockIndex, node }` pair) flow into every inline
// render so `{expr}`/conditionals show live values and the focused
// input/action/link is highlighted in place — nothing about *finding* them
// needs a second pass over the tree.

// `state` is only needed to resolve a computed link target (`urlExpr`, from
// a URL that's a single `{expr}` rather than a literal address) into a
// concrete string at the moment it's collected.
// Field content is rendered as literal, deterministic text ("[" + padded
// value + "]" — see render.js's renderFieldChars), so its on-screen needle
// can be reconstructed directly from `state` without re-rendering anything.
// Returns one needle per raw ("\n"-split) line of the value — always one
// entry for an input, one per line for a textarea.
function fieldNeedles(name, state) {
    return String(state[name] ?? "").split("\n").map(line => {
        const width = Math.max(MIN_FIELD_WIDTH, line.length + 1);
        return "[" + line.padEnd(width, " ") + "]";
    });
}

// Every focusable's on-screen needle(s) — the exact plain (post-ANSI-strip)
// text findHitRegions searches for to recover its column span. A link's
// needle is re-derived from its own children rather than reusing the styled
// line text (palette/theme are omitted since they only ever affect which
// color codes wrap the text, never the characters themselves, and those
// codes are stripped right back out by the caller). `state` must be the
// snapshot active at the point this exact focusable was collected — a link
// inside a `@for` loop body can reference the loop's item binding (e.g.
// `{doc.title}`), which only exists in that per-iteration state, not the
// outer one buildLayout was called with.
function focusableNeedles(entry, state) {
    if (entry.type === "link") return [stripAnsi(renderInlineAnsi(entry.node.children, state, {}, undefined, undefined, entry.blockIndex))];
    if (entry.type === "action") return ["[" + entry.label + "]"];
    if (entry.type === "input") return fieldNeedles(entry.name, state);
    if (entry.type === "textarea") return fieldNeedles(entry.name, state);
    return [];
}

// Precomputes, for every non-"scroll" focusable, the on-screen [lineIndex,
// startCol, endCol) span(s) it occupies — the missing piece a mouse click
// needs to be resolved to a specific link/action/field rather than just "the
// block it landed in" (blockIndex-granularity, all `focusables` otherwise
// offers). Deliberately reuses no rendering-internal state: it re-derives
// each focusable's plain needle text (see focusableNeedles) and locates it
// with a simple left-to-right substring search across the block's own
// lines — cheap, and correct for the overwhelming common case, but not
// foolproof: if a block's plain text happens to repeat a focusable's exact
// label before its real position, the search can lock onto the wrong
// occurrence. A per-focusable search cursor (line + column) that only ever
// advances forward is what keeps *distinct* focusables in the same block
// (e.g. two links in one paragraph) from ever being confused with each
// other, since each one's search starts exactly where the previous one's
// match ended.
//
// Columns are in the same "content space" `line.text` already is — i.e.
// *before* a scrollable block's horizontal scroll offset is applied (see
// cli-runtime's renderLine, which clips `line.text` by `scrollX` at draw
// time). For a non-scrollable block that space is exactly the screen
// column; for a scrollable one, translating a screen click into it (and
// accounting for `line.prefix`, a quote gutter that isn't part of this
// space at all) is the mouse hit-test layer's job, not this one's.
function findHitRegions(blocks, lines, lineBlocks, focusables, focusableStates) {
    const byBlock = new Map();
    focusables.forEach((entry, focusableIndex) => {
        if (entry.type === "scroll") return;
        if (!byBlock.has(entry.blockIndex)) byBlock.set(entry.blockIndex, []);
        byBlock.get(entry.blockIndex).push(focusableIndex);
    });

    const regions = [];

    for (const [blockIndex, focusableIndexes] of byBlock) {
        const block = blocks[blockIndex];
        let searchLine = block.firstLine;
        let searchCol = 0;

        for (const focusableIndex of focusableIndexes) {
            const entry = focusables[focusableIndex];

            focusableNeedles(entry, focusableStates[focusableIndex]).forEach((needle, part) => {
                for (let li = searchLine; li <= block.lastLine; li++) {
                    if (lineBlocks[li] !== blockIndex || lines[li].horizontalScrollbarFor !== undefined) continue;

                    const idx = stripAnsi(lines[li].text).indexOf(needle, li === searchLine ? searchCol : 0);
                    if (idx === -1) continue;

                    regions.push({ focusableIndex, lineIndex: li, startCol: idx, endCol: idx + needle.length, part });
                    searchLine = li;
                    searchCol = idx + needle.length;
                    return;
                }
            });
        }
    }

    return regions;
}

// `focusableStates` is a second flat array, parallel to `focusables` (same
// index space), recording the state snapshot active at the moment each
// entry was collected — needed by findHitRegions to re-derive a link's
// plain label later without losing a `@for` loop's per-item binding (the
// state passed to *this* call already has it; buildLayout's own top-level
// `state` argument doesn't).
function collectFocusables(children, focusables, focusableStates, blockIndex, state) {
    for (const child of children) {
        if (child.type === "input") {
            focusables.push({ type: "input", name: child.name, blockIndex });
            focusableStates.push(state);
        } else if (child.type === "textarea") {
            focusables.push({ type: "textarea", name: child.name, blockIndex });
            focusableStates.push(state);
        } else if (child.type === "action") {
            focusables.push({ type: "action", id: child.id, label: child.label, blockIndex });
            focusableStates.push(state);
        } else if (child.type === "link") {
            const url = child.urlExpr ? String(evaluate(child.urlExpr, state)) : child.url;
            focusables.push({ type: "link", url, external: child.external, blockIndex, node: child });
            focusableStates.push(state);
        } else if (child.children)
            collectFocusables(child.children, focusables, focusableStates, blockIndex, state);
    }
}

function layoutHeading(node, width, state, focus, palette, theme, blockIndex) {
    const wrapped = wrapToLines(renderInlineAnsi(node.children, state, focus, palette, theme, blockIndex), width);
    const prefix = styleToAnsi(resolveThemeStyle(theme, "heading"), palette);
    return wrapped.map((line, i) => ({
        text: prefix + (i === 0 ? "#".repeat(node.level) + " " : "") + line + RESET
    }));
}

function layoutParagraph(node, width, state, focus, palette, theme, blockIndex) {
    const prefix = styleToAnsi(resolveBaseTextStyle(theme), palette);
    return wrapToLines(renderInlineAnsi(node.children, state, focus, palette, theme, blockIndex), width)
        .map(text => ({ text: prefix ? prefix + text + RESET : text }));
}

function layoutHr(width, palette, theme) {
    const prefix = styleToAnsi(resolveThemeStyle(theme, "hr"), palette);
    return [{ text: prefix + "─".repeat(width) + RESET }];
}

function layoutCodeBlock(node, palette, theme) {
    const rawLines = [
        "```",
        ...node.text.split("\n"),
        "```"
    ];
    const prefix = styleToAnsi(resolveThemeStyle(theme, "code"), palette);
    const lines = rawLines.map(raw => ({ text: prefix + raw + RESET }));
    const contentWidth = Math.max(...rawLines.map(visibleLength));

    return { lines, contentWidth };
}

// Lists get their own hanging indent (the "- "/"  " prefix), independent of
// any enclosing quote marker, which is applied uniformly afterwards by emit().
function layoutList(node, width, state, focus, focusables, focusableStates, blockIndex, palette, theme) {
    const marker = "- ";
    const bodyWidth = Math.max(1, width - marker.length);
    const prefix = styleToAnsi(resolveBaseTextStyle(theme), palette);

    return node.items.flatMap(item => {
        collectFocusables(item.children, focusables, focusableStates, blockIndex, state);
        return wrapToLines(renderInlineAnsi(item.children, state, focus, palette, theme, blockIndex), bodyWidth).map((line, i) => ({
            text: (i === 0 ? marker : " ".repeat(marker.length)) + (prefix ? prefix + line + RESET : line)
        }));
    });
}

function layoutTable(node, state, focus, focusables, focusableStates, blockIndex, palette, theme) {
    node.header.forEach(cell => collectFocusables(cell.children, focusables, focusableStates, blockIndex, state));
    node.rows.forEach(row => row.forEach(cell => collectFocusables(cell.children, focusables, focusableStates, blockIndex, state)));
    const lines = renderTableRows(node, state, focus, palette, theme, blockIndex).map(text => ({ text }));
    const contentWidth = Math.max(...lines.map(line => visibleLength(line.text)));

    return { lines, contentWidth };
}

function layoutCanvas(node, state, palette) {
    return renderCanvasRows(node, state, palette).map(text => ({ text }));
}

// Builds the full layout for a given viewport width against a snapshot of
// app `state` (and, if the CLI runtime has something focused, `focus`).
// Rebuild whenever width, state, or focus changes — wrapping, conditionals,
// `{expr}` values, and focus highlighting all depend on them, so there is no
// cheaper incremental update than recomputing this (cheap: it's plain string
// work, no I/O).
export function buildLayout(ast, width, state = {}, focus = {}) {
    const blocks = [];
    const lines = [];
    const lineBlocks = [];
    const focusables = [];
    const focusableStates = [];
    const palettes = collectPalettes(ast.children);
    // The palette active at the current point in document order — starts as
    // "default" and reassigned in place whenever a `usePalette` node is
    // reached, so every layout call after it (regardless of nesting depth)
    // picks up the switch, same as a mode switch rather than a scoped value.
    let activePalette = palettes.default;
    const themes = collectThemes(ast.children);
    // Same positional mode-switch behaviour as activePalette, but for the
    // active `@theme` (builtin widget colours instead of numeric indices).
    let activeTheme = themes.default;

    // Inserts a blank (or, inside a quote, marker-only) separator between
    // consecutive *visible* siblings — a handler, or a conditional branch
    // that emits nothing, must not leave a stray blank line behind, so the
    // separator is placed only once we know the current node actually
    // produced output, and only if some earlier sibling did too.
    function emitSiblings(nodes, innerWidth, marker, state) {
        let hasVisiblePrior = false;

        nodes.forEach(node => {
            const before = lines.length;
            emit(node, innerWidth, marker, state);
            const emitted = lines.length > before;

            if (emitted && hasVisiblePrior) {
                lines.splice(before, 0, { text: marker ? styleToAnsi(resolveThemeStyle(activeTheme, "quote"), activePalette) + marker + RESET : "" });
                lineBlocks.splice(before, 0, -1);
            }

            if (emitted)
                hasVisiblePrior = true;
        });
    }

    // `marker` is the plain (uncolored) "> " run accumulated from enclosing
    // quotes. It's colored once per line here rather than once per quote
    // level, so a nested quote's own RESET can never clear an ancestor
    // quote's styling for the rest of that line.
    function emit(node, innerWidth, marker, state) {
        if (node.type === "handler")
            return;

        if (node.type === "palette")
            return;

        if (node.type === "usePalette") {
            const target = palettes[node.name];
            if (!target)
                throw new Error(`Unknown palette "${node.name}"`);
            activePalette = target;
            return;
        }

        if (node.type === "theme")
            return;

        if (node.type === "useTheme") {
            const target = themes[node.name];
            if (!target)
                throw new Error(`Unknown theme "${node.name}"`);
            activeTheme = target;
            return;
        }

        if (node.type === "quote") {
            const quoteInnerWidth = Math.max(1, innerWidth - 2);
            emitSiblings(node.children, quoteInnerWidth, marker + "> ", state);
            return;
        }

        if (node.type === "conditional") {
            const branch = evaluate(node.test, state) ? node.consequent : node.alternate;
            emitSiblings(branch ?? [], innerWidth, marker, state);
            return;
        }

        if (node.type === "loop") {
            const items = evaluate(node.iterable, state) ?? [];
            items.forEach(item => emitSiblings(node.children, innerWidth, marker, { ...state, [node.itemName]: item }));
            return;
        }

        const coloredMarker = marker ? styleToAnsi(resolveThemeStyle(activeTheme, "quote"), activePalette) + marker + RESET : "";

        if (node.type === "codeBlock") {
            const { lines: codeLines, contentWidth } = layoutCodeBlock(node, activePalette, activeTheme);
            const scrollable = contentWidth > innerWidth;
            const blockIndex = blocks.length;
            blocks.push({
                type: "code", contentWidth, scrollable, viewportWidth: innerWidth,
                scrollbarStyle: styleToAnsi(resolveThemeStyle(activeTheme, "scrollbar"), activePalette),
                scrollbarFocusStyle: styleToAnsi(resolveThemeStyle(activeTheme, "scrollbar-focus"), activePalette)
            });

            if (scrollable) {
                focusables.push({ type: "scroll", blockIndex });
                focusableStates.push(state); // unused (no inline region for a "scroll" entry) but keeps focusableStates index-aligned with focusables
            }

            codeLines.forEach(line => {
                lines.push({ prefix: coloredMarker, text: line.text });
                lineBlocks.push(blockIndex);
            });
            if (scrollable) {
                lines.push({ text: "", horizontalScrollbarFor: blockIndex, prefix: coloredMarker });
                lineBlocks.push(blockIndex);
            }
            return;
        }

        if (node.type === "table") {
            const blockIndex = blocks.length;
            const { lines: tableLines, contentWidth } = layoutTable(node, state, focus, focusables, focusableStates, blockIndex, activePalette, activeTheme);
            const scrollable = contentWidth > innerWidth;
            blocks.push({
                type: "table", contentWidth, scrollable, viewportWidth: innerWidth,
                scrollbarStyle: styleToAnsi(resolveThemeStyle(activeTheme, "scrollbar"), activePalette),
                scrollbarFocusStyle: styleToAnsi(resolveThemeStyle(activeTheme, "scrollbar-focus"), activePalette)
            });

            if (scrollable) {
                focusables.push({ type: "scroll", blockIndex });
                focusableStates.push(state); // unused (no inline region for a "scroll" entry) but keeps focusableStates index-aligned with focusables
            }

            tableLines.forEach(line => {
                lines.push({ prefix: coloredMarker, text: line.text });
                lineBlocks.push(blockIndex);
            });
            if (scrollable) {
                lines.push({ text: "", horizontalScrollbarFor: blockIndex, prefix: coloredMarker });
                lineBlocks.push(blockIndex);
            }
            return;
        }

        const blockIndex = blocks.length;

        if (node.type === "heading" || node.type === "paragraph")
            collectFocusables(node.children, focusables, focusableStates, blockIndex, state);

        const plainLines =
            node.type === "heading" ? layoutHeading(node, innerWidth, state, focus, activePalette, activeTheme, blockIndex) :
            node.type === "paragraph" ? layoutParagraph(node, innerWidth, state, focus, activePalette, activeTheme, blockIndex) :
            node.type === "hr" ? layoutHr(innerWidth, activePalette, activeTheme) :
            node.type === "list" ? layoutList(node, innerWidth, state, focus, focusables, focusableStates, blockIndex, activePalette, activeTheme) :
            node.type === "canvas" ? layoutCanvas(node, state, activePalette) :
            null;

        if (!plainLines)
            throw new Error(`Unknown node type: ${node.type}`);

        blocks.push({ type: "text" });
        plainLines.forEach(line => {
            lines.push({ text: coloredMarker + line.text });
            lineBlocks.push(blockIndex);
        });
    }

    emitSiblings(ast.children, width, "", state);

    // Each focusable references the block it lives in (`blockIndex`); the
    // CLI runtime needs the *line* range that block occupies to decide
    // whether a focused widget is currently scrolled into view, so derive
    // it once here from `lineBlocks` rather than tracking it as lines are
    // emitted (separator lines carry a synthetic blockIndex of -1 and are
    // skipped).
    blocks.forEach(block => {
        block.firstLine = 0;
        block.lastLine = 0;
    });
    const sawBlock = new Set();
    lineBlocks.forEach((blockIndex, i) => {
        if (blockIndex < 0) return;
        const block = blocks[blockIndex];
        if (!sawBlock.has(blockIndex)) {
            block.firstLine = i;
            sawBlock.add(blockIndex);
        }
        block.lastLine = i;
    });

    const regions = findHitRegions(blocks, lines, lineBlocks, focusables, focusableStates);

    return { blocks, lines, lineBlocks, focusables, regions, height: lines.length };
}
