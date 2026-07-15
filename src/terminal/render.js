import { styles, wrapToLines, wrapCodeLines, visibleLength, fgColor, bgColor, fg256, bg256 } from "../ansi.js";
import { evaluate } from "../expr.js";
import { collectPalettes, resolvePaletteIndex } from "../palette.js";

const { GRAY, ACCENT, RESET, BOLD, ITALIC, UNDERLINE, STRIKETHROUGH, REVERSE } = styles;

// Text inputs (`[input:name]`/`[textarea:name]`) render as at least this many
// columns (brackets excluded), so an empty field still reads as a field
// rather than a stray pair of brackets. There's always at least one blank
// column after the current value too (regardless of focus), reserving room
// for the caret so focusing a full field doesn't resize it.
const MIN_FIELD_WIDTH = 4;

// A subtle background so a field's box is visible even when it isn't
// focused, distinct from the reverse-video (accent-as-background) look
// reserved for the brackets of a focused field and its blinking caret.
const FIELD_BG = bg256(236);
const FIELD_STYLE = FIELD_BG + ACCENT;
const FIELD_STYLE_REVERSE = FIELD_STYLE + REVERSE;

// `caretPos` (0..text.length, or undefined if the caret isn't on this line at
// all) is column-space, already resolved by the caller — the CLI runtime
// tracks where within the bound value the caret sits (Left/Right arrows move
// it) and, for a textarea, which line that flat position falls on. Only the
// brackets get the reverse-video focus look; the field's own content keeps
// its normal subtle background throughout, except at the caret's column,
// which swaps to reverse video (matching the brackets) while `caretVisible`
// is true, and blends back into the plain field style when it's false — the
// blinking is driven by the CLI runtime re-rendering on a timer, not by
// relying on a terminal's own (unreliable/often-disabled) blink attribute.
function renderFieldChars(text, focused, caretVisible, caretPos) {
    const width = Math.max(MIN_FIELD_WIDTH, text.length + 1);
    const padded = text.padEnd(width, " ");

    if (!focused || caretPos === undefined || !caretVisible)
        return FIELD_STYLE + padded;

    return FIELD_STYLE + padded.slice(0, caretPos)
        + RESET + FIELD_STYLE_REVERSE + padded[caretPos]
        + RESET + FIELD_STYLE + padded.slice(caretPos + 1);
}

// Renders a run of inline nodes to a single ANSI string, evaluating
// `{expr}`/input/action content against `state`. `focus` (`{ input, action, link }`,
// each the name/id/url currently focused, or undefined) highlights the
// matching input/action/link widget in reverse video — the interactive CLI
// runtime is the only caller that ever passes a non-empty one. Each span
// carries its own opening code and RESET, so the result stays correct even
// when later split into independent lines (e.g. by layout.js, which
// scrolls/clips per line).
export function renderInlineAnsi(children, state = {}, focus = {}, palette) {
    return children.map(child => renderInlineNodeAnsi(child, state, focus, palette)).join("");
}

function renderInlineNodeAnsi(node, state, focus = {}, palette) {
    switch (node.type) {
        case "text":
            return node.text;
        case "emphasis":
            return ITALIC + renderInlineAnsi(node.children, state, focus, palette) + RESET;
        case "strong":
            return BOLD + renderInlineAnsi(node.children, state, focus, palette) + RESET;
        case "underline":
            return UNDERLINE + renderInlineAnsi(node.children, state, focus, palette) + RESET;
        case "strikethrough":
            return STRIKETHROUGH + renderInlineAnsi(node.children, state, focus, palette) + RESET;
        case "inlineCode":
            return ACCENT + node.text + RESET;
        case "lineBreak":
            return "\n";
        case "colorFg":
            return fgColor(node.color, palette) + renderInlineAnsi(node.children, state, focus, palette) + RESET;
        case "colorBg":
            return bgColor(node.color, palette) + renderInlineAnsi(node.children, state, focus, palette) + RESET;
        case "link": {
            const url = node.urlExpr ? String(evaluate(node.urlExpr, state)) : node.url;
            return (node.external ? GRAY : ACCENT) + UNDERLINE + (focus.link === url ? REVERSE : "") + renderInlineAnsi(node.children, state, focus, palette) + RESET;
        }
        case "input": {
            const focused = focus.input === node.name;
            const raw = String(state[node.name] ?? "");
            const caretPos = focused ? Math.max(0, Math.min(focus.caretPos ?? raw.length, raw.length)) : undefined;
            const content = renderFieldChars(raw, focused, focus.caretVisible, caretPos);
            const bracketStyle = focused ? FIELD_STYLE_REVERSE : FIELD_STYLE;
            return bracketStyle + "[" + RESET + content + RESET + bracketStyle + "]" + RESET;
        }
        case "textarea": {
            const focused = focus.textarea === node.name;
            const raw = String(state[node.name] ?? "");
            const lines = raw.split("\n");
            const flatCaret = Math.max(0, Math.min(focus.caretPos ?? raw.length, raw.length));
            const bracketStyle = focused ? FIELD_STYLE_REVERSE : FIELD_STYLE;

            let lineStart = 0;
            return lines
                .map(line => {
                    const caretPos = focused && flatCaret >= lineStart && flatCaret <= lineStart + line.length
                        ? flatCaret - lineStart
                        : undefined;
                    lineStart += line.length + 1; // +1 skips the '\n' separator (harmless past the last line)
                    const content = renderFieldChars(line, focused, focus.caretVisible, caretPos);
                    return bracketStyle + "[" + RESET + content + RESET + bracketStyle + "]" + RESET;
                })
                .join("\n");
        }
        case "action":
            return BOLD + ACCENT + (focus.action === node.id ? REVERSE : "") + "[" + node.label + "]" + RESET;
        case "expr":
            return String(evaluate(node.node, state));
        default:
            throw new Error(`Unknown node type: ${node.type}`);
    }
}

function padCell(text, width, align) {
    const space = Math.max(0, width - visibleLength(text));

    if (align === "right")
        return " ".repeat(space) + text;

    if (align === "center") {
        const left = Math.floor(space / 2);
        return " ".repeat(left) + text + " ".repeat(space - left);
    }

    return text + " ".repeat(space);
}

function renderTableBorder(widths, left, mid, right) {
    return left + widths.map(w => "─".repeat(w + 2)).join(mid) + right;
}

function renderTableRow(cells, widths, aligns) {
    return "│ " + cells.map((cell, i) => padCell(cell, widths[i], aligns[i])).join(" │ ") + " │";
}

// Raw (un-indented) row strings for a table/canvas — shared between this
// module's single-string renderer and layout.js's per-line layout, each of
// which applies its own indentation/line-wrapping strategy on top.
export function renderTableRows(node, state, focus = {}, palette) {
    const aligns = node.align.map(a => a || "left");
    const headerCells = node.header.map(cell => renderInlineAnsi(cell.children, state, focus, palette));
    const bodyCells = node.rows.map(row => row.map(cell => renderInlineAnsi(cell.children, state, focus, palette)));
    const widths = headerCells.map((cell, i) => Math.max(visibleLength(cell), ...bodyCells.map(row => visibleLength(row[i]))));

    return [
        renderTableBorder(widths, "┌", "┬", "┐"),
        renderTableRow(headerCells, widths, aligns),
        renderTableBorder(widths, "├", "┼", "┤"),
        ...bodyCells.map(row => renderTableRow(row, widths, aligns)),
        renderTableBorder(widths, "└", "┴", "┘")
    ];
}

// Merges every `@style` rectangle covering (x, y) into one cell style —
// later rectangles win on fg/bg (only where they actually set one), while
// style flags simply accumulate (once on from any covering rectangle, stays
// on for that cell).
function resolveLiteralCanvasStyle(styles, x, y) {
    const style = { fg: null, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false };

    for (const rect of styles) {
        if (x < rect.x || x >= rect.x + rect.w || y < rect.y || y >= rect.y + rect.h)
            continue;

        if (rect.fg !== null) style.fg = rect.fg;
        if (rect.bg !== null) style.bg = rect.bg;
        style.bold ||= rect.bold;
        style.italic ||= rect.italic;
        style.underline ||= rect.underline;
        style.strikethrough ||= rect.strikethrough;
        style.reverse ||= rect.reverse;
    }

    return style;
}

function renderLiteralCanvasRows(node, palette) {
    const rows = [];

    for (let y = 0; y < node.height; y++) {
        let row = "";
        for (let x = 0; x < node.width; x++) {
            const char = (node.rows[y] ?? "")[x] ?? " ";
            const { fg, bg, bold, italic, underline, strikethrough, reverse } = resolveLiteralCanvasStyle(node.styles, x, y);
            const prefix = (fg !== null ? fg256(resolvePaletteIndex(fg, palette)) : "") + (bg !== null ? bg256(resolvePaletteIndex(bg, palette)) : "")
                + (bold ? BOLD : "") + (italic ? ITALIC : "") + (underline ? UNDERLINE : "")
                + (strikethrough ? STRIKETHROUGH : "") + (reverse ? REVERSE : "");
            row += prefix + char + (prefix ? RESET : "");
        }
        rows.push(row);
    }

    return rows;
}

export function renderCanvasRows(node, state, palette) {
    if (node.mode === "literal")
        return renderLiteralCanvasRows(node, palette);

    const rows = [];

    for (let y = 0; y < node.height; y++) {
        let row = "";
        for (let x = 0; x < node.width; x++) {
            const cellState = { ...state, x, y };
            const char = String(evaluate(node.char, cellState));
            const fgValue = node.fg ? evaluate(node.fg, cellState) : null;
            const bgValue = node.bg ? evaluate(node.bg, cellState) : null;
            const needsReset = fgValue !== null || bgValue !== null;
            row += (fgValue !== null ? fg256(resolvePaletteIndex(fgValue, palette)) : "") + (bgValue !== null ? bg256(resolvePaletteIndex(bgValue, palette)) : "") + char + (needsReset ? RESET : "");
        }
        rows.push(row);
    }

    return rows;
}

// Renders a whole document to one ANSI string, meant to be printed as a
// single contiguous block (used by the CLI runtime's non-interactive
// fallback). For the scrollable, per-line-addressable version used by the
// interactive terminal, see layout.js.
export function renderAsAnsi(ast, options = {}) {
    const { indent = 0, width = 80, state = { ...(ast.model ?? {}), frame: 0, time: 0 } } = options;
    const palettes = collectPalettes(ast.children);
    // The palette active at the current point in document order — starts as
    // "default" and reassigned in place whenever a `usePalette` node is
    // reached, so every render call after it (regardless of nesting depth)
    // picks up the switch, same as a mode switch rather than a scoped value.
    let currentPalette = palettes.default;

    function wrapText(text, currentIndent) {
        return wrapToLines(text, width, currentIndent).join("\n");
    }

    // Handler nodes render nothing (they're runtime-only, like a <script>
    // tag), so siblings are joined with this instead of a plain `.join`,
    // dropping `null`/empty entries rather than leaving stray blank sections.
    function joinBlocks(rendered) {
        return rendered.filter(text => text !== null && text !== "").join("\n\n");
    }

    // `inQuote` tracks whether an enclosing quote already owns the
    // GRAY+ITALIC wrap for this line, so a nested quote contributes only its
    // own "> " marker instead of re-wrapping (which would emit a RESET that
    // prematurely clears the outer quote's styling for later siblings).
    function renderNode(node, currentIndent, inQuote = false, state) {
        switch (node.type) {
            case "document":
                return joinBlocks(node.children.map(child => renderNode(child, currentIndent, false, state)));
            case "heading":
                const wrappedHeading = wrapText(renderInlineAnsi(node.children, state, {}, currentPalette), currentIndent);
                return BOLD + "#".repeat(node.level) + " " + wrappedHeading + RESET;
            case "paragraph":
                return wrapText(renderInlineAnsi(node.children, state, {}, currentPalette), currentIndent);
            case "text":
            case "emphasis":
            case "strong":
            case "underline":
            case "strikethrough":
            case "inlineCode":
            case "lineBreak":
            case "colorFg":
            case "colorBg":
            case "link":
            case "input":
            case "textarea":
            case "action":
            case "expr":
                return renderInlineNodeAnsi(node, state, {}, currentPalette);
            case "codeBlock": {
                const fenceIndent = " ".repeat(currentIndent);
                const wrappedCodeBlock = wrapCodeLines(node.text, width, currentIndent).join("\n");
                return fenceIndent + ACCENT + "```\n" + wrappedCodeBlock + "\n" + fenceIndent + "```" + RESET;
            }
            case "quote": {
                const childIndent = currentIndent + 2;
                const childContent = joinBlocks(node.children.map(child => renderNode(child, childIndent, true, state)));
                const body = childContent.split("\n")
                    .map(line => line.slice(0, currentIndent) + "> " + line.slice(childIndent))
                    .join("\n");
                return inQuote ? body : GRAY + ITALIC + body + RESET;
            }
            case "hr":
                return " ".repeat(currentIndent) + GRAY + "---" + RESET;
            case "list": {
                const marker = "- ";
                const bodyIndent = currentIndent + marker.length;
                return node.items.map(item => {
                    const lines = wrapText(renderInlineAnsi(item.children, state, {}, currentPalette), bodyIndent).split("\n");
                    lines[0] = " ".repeat(currentIndent) + marker + lines[0].slice(bodyIndent);
                    return lines.join("\n");
                }).join("\n");
            }
            case "table": {
                const indentStr = " ".repeat(currentIndent);
                return renderTableRows(node, state, {}, currentPalette).map(row => indentStr + row).join("\n");
            }
            case "conditional": {
                const branch = evaluate(node.test, state) ? node.consequent : node.alternate;
                return joinBlocks((branch ?? []).map(child => renderNode(child, currentIndent, false, state)));
            }
            case "loop": {
                const items = evaluate(node.iterable, state) ?? [];
                return joinBlocks(items.flatMap(item => {
                    const childState = { ...state, [node.itemName]: item };
                    return node.children.map(child => renderNode(child, currentIndent, false, childState));
                }));
            }
            case "canvas": {
                const indentStr = " ".repeat(currentIndent);
                return renderCanvasRows(node, state, currentPalette).map(row => indentStr + row).join("\n");
            }
            case "handler":
                return null;
            case "palette":
                // Declarations are already collected upfront into `palettes`
                // above — nothing to do at the point they're encountered.
                return null;
            case "usePalette": {
                const target = palettes[node.name];
                if (!target)
                    throw new Error(`Unknown palette "${node.name}"`);
                currentPalette = target;
                return null;
            }
            default:
                throw new Error(`Unknown node type: ${node.type}`);
        }
    }

    return renderNode(ast, indent, false, state);
}
