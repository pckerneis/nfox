import { styles, styleToAnsi, wrapToLines, wrapCodeLines, visibleLength, clip, fgColor, bgColor, fg256, bg256 } from "../ansi.js";
import { evaluate } from "../expr.js";
import { collectPalettes, resolvePaletteIndex } from "../palette.js";
import { collectThemes, resolveThemeStyle, resolveBaseTextStyle } from "../theme.js";

const { RESET, BOLD, ITALIC, UNDERLINE, STRIKETHROUGH, REVERSE } = styles;

// Text inputs (`[input:name]`/`[textarea:name]`) render as at least this many
// columns (brackets excluded), so an empty field still reads as a field
// rather than a stray pair of brackets. There's always at least one blank
// column after the current value too (regardless of focus), reserving room
// for the caret so focusing a full field doesn't resize it.
export const MIN_FIELD_WIDTH = 4;

// `caretPos` (0..text.length, or undefined if the caret isn't on this line at
// all) is column-space, already resolved by the caller — the CLI runtime
// tracks where within the bound value the caret sits (Left/Right arrows, or a
// mouse click, move it) and, for a textarea, which line that flat position
// falls on. Only the brackets get the focused-field look (`fieldFocusStyle`);
// the field's own content keeps its normal `fieldStyle` throughout, except at
// the caret's column, which swaps to `fieldFocusStyle` while `caretVisible` is
// true, and blends back into the plain field style when it's false — the
// blinking is driven by the CLI runtime re-rendering on a timer, not by
// relying on a terminal's own (unreliable/often-disabled) blink attribute.
//
// `selection` (`{ start, end }`, column-space like `caretPos`, or undefined)
// is a mouse drag-select's range — when it's non-empty it's drawn instead of
// the caret entirely (a highlighted range already shows the user where they
// are; a second, separately-blinking single-column highlight inside it would
// only be noise), independent of `caretVisible`'s blink phase.
function renderFieldChars(text, focused, caretVisible, caretPos, selection, fieldStyle, fieldFocusStyle, fieldSelectionStyle) {
    const width = Math.max(MIN_FIELD_WIDTH, text.length + 1);
    const padded = text.padEnd(width, " ");

    if (!focused) return fieldStyle + padded;

    if (selection && selection.start < selection.end) {
        return fieldStyle + padded.slice(0, selection.start)
            + RESET + fieldSelectionStyle + padded.slice(selection.start, selection.end)
            + RESET + fieldStyle + padded.slice(selection.end);
    }

    if (caretPos === undefined || !caretVisible)
        return fieldStyle + padded;

    return fieldStyle + padded.slice(0, caretPos)
        + RESET + fieldFocusStyle + padded[caretPos]
        + RESET + fieldStyle + padded.slice(caretPos + 1);
}

// Intersects a flat (whole-value) selection range with one rendered line's
// own flat window [lineStart, lineStart + lineLength), returning it
// translated into that line's local column space, or null if the two don't
// overlap at all (the selection lies entirely on other lines). Shared by the
// input case (a single line, lineStart always 0) and the textarea case (one
// call per raw line).
function selectionForLine(selection, lineStart, lineLength) {
    if (!selection) return null;

    const start = Math.max(0, Math.min(lineLength, selection.start - lineStart));
    const end = Math.max(0, Math.min(lineLength, selection.end - lineStart));
    return start < end ? { start, end } : null;
}

// Renders a run of inline nodes to a single ANSI string, evaluating
// `{expr}`/input/action content against `state`. `focus` (`{ input, action, link }`,
// each the name/id/url currently focused, or undefined) highlights the
// matching input/action/link widget in reverse video — the interactive CLI
// runtime is the only caller that ever passes a non-empty one. Each span
// carries its own opening code and RESET, so the result stays correct even
// when later split into independent lines (e.g. by layout.js, which
// scrolls/clips per line). `blockIndex` (the enclosing block's index, from
// layout.js) is threaded through purely so a focused link can be matched by
// {blockIndex, node} rather than by node alone — a `@for` loop re-renders the
// same link node once per iteration, so node identity alone can't tell those
// iterations apart, but each does get its own blockIndex.
export function renderInlineAnsi(children, state = {}, focus = {}, palette, theme, blockIndex) {
    return children.map(child => renderInlineNodeAnsi(child, state, focus, palette, theme, blockIndex)).join("");
}

function renderInlineNodeAnsi(node, state, focus = {}, palette, theme, blockIndex) {
    switch (node.type) {
        case "text":
            // The theme's "text"/"background" roles are applied once per
            // rendered line at the paragraph/list level (see layout.js's
            // layoutParagraph/layoutList and this file's renderAsAnsi), not
            // here — a bare text run has no colour of its own to contribute
            // beyond whatever its enclosing context already established.
            return node.text;
        case "emphasis":
            return ITALIC + renderInlineAnsi(node.children, state, focus, palette, theme, blockIndex) + RESET;
        case "strong":
            return BOLD + renderInlineAnsi(node.children, state, focus, palette, theme, blockIndex) + RESET;
        case "underline":
            return UNDERLINE + renderInlineAnsi(node.children, state, focus, palette, theme, blockIndex) + RESET;
        case "strikethrough":
            return STRIKETHROUGH + renderInlineAnsi(node.children, state, focus, palette, theme, blockIndex) + RESET;
        case "inlineCode":
            return styleToAnsi(resolveThemeStyle(theme, "code"), palette) + node.text + RESET;
        case "lineBreak":
            return "\n";
        case "colorFg":
            return fgColor(node.color, palette) + renderInlineAnsi(node.children, state, focus, palette, theme, blockIndex) + RESET;
        case "colorBg":
            return bgColor(node.color, palette) + renderInlineAnsi(node.children, state, focus, palette, theme, blockIndex) + RESET;
        case "link": {
            const url = node.urlExpr ? String(evaluate(node.urlExpr, state)) : node.url;
            const focused = !!focus.link && focus.link.node === node && focus.link.blockIndex === blockIndex;
            const role = node.external ? (focused ? "link-external-focus" : "link-external") : (focused ? "link-focus" : "link");
            return styleToAnsi(resolveThemeStyle(theme, role), palette) + renderInlineAnsi(node.children, state, focus, palette, theme, blockIndex) + RESET;
        }
        case "input": {
            const focused = focus.input === node.name;
            const raw = String(state[node.name] ?? "");
            const caretPos = focused ? Math.max(0, Math.min(focus.caretPos ?? raw.length, raw.length)) : undefined;
            const selection = focused ? selectionForLine(focus.selection, 0, raw.length) : null;
            const fieldStyle = styleToAnsi(resolveThemeStyle(theme, "field"), palette);
            const fieldFocusStyle = styleToAnsi(resolveThemeStyle(theme, "field-focus"), palette);
            const fieldSelectionStyle = styleToAnsi(resolveThemeStyle(theme, "field-selection"), palette);
            const content = renderFieldChars(raw, focused, focus.caretVisible, caretPos, selection, fieldStyle, fieldFocusStyle, fieldSelectionStyle);
            const bracketStyle = focused ? fieldFocusStyle : fieldStyle;
            return bracketStyle + "[" + RESET + content + RESET + bracketStyle + "]" + RESET;
        }
        case "textarea": {
            const focused = focus.textarea === node.name;
            const raw = String(state[node.name] ?? "");
            const lines = raw.split("\n");
            const flatCaret = Math.max(0, Math.min(focus.caretPos ?? raw.length, raw.length));
            const fieldStyle = styleToAnsi(resolveThemeStyle(theme, "field"), palette);
            const fieldFocusStyle = styleToAnsi(resolveThemeStyle(theme, "field-focus"), palette);
            const fieldSelectionStyle = styleToAnsi(resolveThemeStyle(theme, "field-selection"), palette);
            const bracketStyle = focused ? fieldFocusStyle : fieldStyle;

            let lineStart = 0;
            return lines
                .map(line => {
                    const caretPos = focused && flatCaret >= lineStart && flatCaret <= lineStart + line.length
                        ? flatCaret - lineStart
                        : undefined;
                    const selection = focused ? selectionForLine(focus.selection, lineStart, line.length) : null;
                    lineStart += line.length + 1; // +1 skips the '\n' separator (harmless past the last line)
                    const content = renderFieldChars(line, focused, focus.caretVisible, caretPos, selection, fieldStyle, fieldFocusStyle, fieldSelectionStyle);
                    return bracketStyle + "[" + RESET + content + RESET + bracketStyle + "]" + RESET;
                })
                .join("\n");
        }
        case "action": {
            const focused = focus.action === node.id;
            return styleToAnsi(resolveThemeStyle(theme, focused ? "button-focus" : "button"), palette) + "[" + node.label + "]" + RESET;
        }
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
export function renderTableRows(node, state, focus = {}, palette, theme, blockIndex) {
    const aligns = node.align.map(a => a || "left");
    const headerCells = node.header.map(cell => renderInlineAnsi(cell.children, state, focus, palette, theme, blockIndex));
    const bodyCells = node.rows.map(row => row.map(cell => renderInlineAnsi(cell.children, state, focus, palette, theme, blockIndex)));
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
    const themes = collectThemes(ast.children);
    // Same positional mode-switch behaviour as currentPalette, but for the
    // active `@theme` (builtin widget colours instead of numeric indices).
    let currentTheme = themes.default;

    function wrapText(text, currentIndent) {
        return wrapToLines(text, width, currentIndent).join("\n");
    }

    // Handler nodes render nothing (they're runtime-only, like a <script>
    // tag), so siblings are joined with this instead of a plain `.join`,
    // dropping `null`/empty entries rather than leaving stray blank sections.
    function joinBlocks(rendered) {
        return rendered.filter(text => text !== null && text !== "").join("\n\n");
    }

    // `inQuote` tracks whether an enclosing quote already owns the theme's
    // "quote" style wrap for this line, so a nested quote contributes only
    // its own "> " marker instead of re-wrapping (which would emit a RESET
    // that prematurely clears the outer quote's styling for later siblings).
    function renderNode(node, currentIndent, inQuote = false, state) {
        switch (node.type) {
            case "document":
                return joinBlocks(node.children.map(child => renderNode(child, currentIndent, false, state)));
            case "heading": {
                const prefix = styleToAnsi(resolveThemeStyle(currentTheme, "heading"), currentPalette);
                const wrappedHeading = wrapText(renderInlineAnsi(node.children, state, {}, currentPalette, currentTheme), currentIndent);
                return prefix + "#".repeat(node.level) + " " + wrappedHeading + RESET;
            }
            case "paragraph": {
                const prefix = styleToAnsi(resolveBaseTextStyle(currentTheme), currentPalette);
                const wrapped = wrapToLines(renderInlineAnsi(node.children, state, {}, currentPalette, currentTheme), width, currentIndent);
                return wrapped.map(line => prefix ? prefix + line + RESET : line).join("\n");
            }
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
                return renderInlineNodeAnsi(node, state, {}, currentPalette, currentTheme);
            case "codeBlock": {
                const fenceIndent = " ".repeat(currentIndent);
                const wrappedCodeBlock = wrapCodeLines(node.text, width, currentIndent).join("\n");
                const prefix = styleToAnsi(resolveThemeStyle(currentTheme, "code"), currentPalette);
                return fenceIndent + prefix + "```\n" + wrappedCodeBlock + "\n" + fenceIndent + "```" + RESET;
            }
            case "quote": {
                const childIndent = currentIndent + 2;
                const childContent = joinBlocks(node.children.map(child => renderNode(child, childIndent, true, state)));
                // Sliced by visible column (not raw character index) via
                // `clip` — a child line can now open with an ANSI prefix
                // (the "text" theme role, applied per line by the paragraph/
                // list cases above), which a plain character-index slice
                // would cut into instead of skipping over.
                const body = childContent.split("\n")
                    .map(line => clip(line, 0, currentIndent) + "> " + clip(line, childIndent, Math.max(0, visibleLength(line) - childIndent)))
                    .join("\n");
                const prefix = styleToAnsi(resolveThemeStyle(currentTheme, "quote"), currentPalette);
                return inQuote ? body : prefix + body + RESET;
            }
            case "hr":
                return " ".repeat(currentIndent) + styleToAnsi(resolveThemeStyle(currentTheme, "hr"), currentPalette) + "---" + RESET;
            case "list": {
                const marker = "- ";
                const bodyIndent = currentIndent + marker.length;
                const prefix = styleToAnsi(resolveBaseTextStyle(currentTheme), currentPalette);
                return node.items.map(item => {
                    const lines = wrapToLines(renderInlineAnsi(item.children, state, {}, currentPalette, currentTheme), width, bodyIndent);
                    lines[0] = " ".repeat(currentIndent) + marker + lines[0].slice(bodyIndent);
                    return lines.map(line => prefix ? prefix + line + RESET : line).join("\n");
                }).join("\n");
            }
            case "table": {
                const indentStr = " ".repeat(currentIndent);
                return renderTableRows(node, state, {}, currentPalette, currentTheme).map(row => indentStr + row).join("\n");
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
            case "theme":
                // Declarations are already collected upfront into `themes`
                // above — nothing to do at the point they're encountered.
                return null;
            case "useTheme": {
                const target = themes[node.name];
                if (!target)
                    throw new Error(`Unknown theme "${node.name}"`);
                currentTheme = target;
                return null;
            }
            default:
                throw new Error(`Unknown node type: ${node.type}`);
        }
    }

    return renderNode(ast, indent, false, state);
}
