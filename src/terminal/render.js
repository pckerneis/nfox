import { styles, wrapToLines, wrapCodeLines, visibleLength, fgColor, bgColor, fg256, bg256 } from "../ansi.js";
import { evaluate } from "../expr.js";

const { GRAY, ACCENT, RESET, BOLD, ITALIC, UNDERLINE, STRIKETHROUGH, REVERSE } = styles;

// Renders a run of inline nodes to a single ANSI string, evaluating
// `{expr}`/input/action content against `state`. `focus` (`{ input, action, link }`,
// each the name/id/url currently focused, or undefined) highlights the
// matching input/action/link widget in reverse video — the interactive CLI
// runtime is the only caller that ever passes a non-empty one. Each span
// carries its own opening code and RESET, so the result stays correct even
// when later split into independent lines (e.g. by layout.js, which
// scrolls/clips per line).
export function renderInlineAnsi(children, state = {}, focus = {}) {
    return children.map(child => renderInlineNodeAnsi(child, state, focus)).join("");
}

function renderInlineNodeAnsi(node, state, focus = {}) {
    switch (node.type) {
        case "text":
            return node.text;
        case "emphasis":
            return ITALIC + renderInlineAnsi(node.children, state, focus) + RESET;
        case "strong":
            return BOLD + renderInlineAnsi(node.children, state, focus) + RESET;
        case "underline":
            return UNDERLINE + renderInlineAnsi(node.children, state, focus) + RESET;
        case "strikethrough":
            return STRIKETHROUGH + renderInlineAnsi(node.children, state, focus) + RESET;
        case "inlineCode":
            return ACCENT + node.text + RESET;
        case "lineBreak":
            return "\n";
        case "colorFg":
            return fgColor(node.color) + renderInlineAnsi(node.children, state, focus) + RESET;
        case "colorBg":
            return bgColor(node.color) + renderInlineAnsi(node.children, state, focus) + RESET;
        case "link": {
            const url = node.urlExpr ? String(evaluate(node.urlExpr, state)) : node.url;
            return (node.external ? GRAY : ACCENT) + UNDERLINE + (focus.link === url ? REVERSE : "") + renderInlineAnsi(node.children, state, focus) + RESET;
        }
        case "input":
            return ACCENT + (focus.input === node.name ? REVERSE : "") + "[" + String(state[node.name] ?? "") + "]" + RESET;
        case "textarea": {
            const focused = focus.textarea === node.name;
            return String(state[node.name] ?? "").split("\n")
                .map(line => ACCENT + (focused ? REVERSE : "") + "[" + line + "]" + RESET)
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
export function renderTableRows(node, state, focus = {}) {
    const aligns = node.align.map(a => a || "left");
    const headerCells = node.header.map(cell => renderInlineAnsi(cell.children, state, focus));
    const bodyCells = node.rows.map(row => row.map(cell => renderInlineAnsi(cell.children, state, focus)));
    const widths = headerCells.map((cell, i) => Math.max(visibleLength(cell), ...bodyCells.map(row => visibleLength(row[i]))));

    return [
        renderTableBorder(widths, "┌", "┬", "┐"),
        renderTableRow(headerCells, widths, aligns),
        renderTableBorder(widths, "├", "┼", "┤"),
        ...bodyCells.map(row => renderTableRow(row, widths, aligns)),
        renderTableBorder(widths, "└", "┴", "┘")
    ];
}

export function renderCanvasRows(node, state) {
    const rows = [];

    for (let y = 0; y < node.height; y++) {
        let row = "";
        for (let x = 0; x < node.width; x++) {
            const cellState = { ...state, x, y };
            const char = String(evaluate(node.char, cellState));
            const fgValue = node.fg ? evaluate(node.fg, cellState) : null;
            const bgValue = node.bg ? evaluate(node.bg, cellState) : null;
            const needsReset = fgValue !== null || bgValue !== null;
            row += (fgValue !== null ? fg256(fgValue) : "") + (bgValue !== null ? bg256(bgValue) : "") + char + (needsReset ? RESET : "");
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
                const wrappedHeading = wrapText(renderInlineAnsi(node.children, state), currentIndent);
                return BOLD + "#".repeat(node.level) + " " + wrappedHeading + RESET;
            case "paragraph":
                return wrapText(renderInlineAnsi(node.children, state), currentIndent);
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
                return renderInlineNodeAnsi(node, state);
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
                    const lines = wrapText(renderInlineAnsi(item.children, state), bodyIndent).split("\n");
                    lines[0] = " ".repeat(currentIndent) + marker + lines[0].slice(bodyIndent);
                    return lines.join("\n");
                }).join("\n");
            }
            case "table": {
                const indentStr = " ".repeat(currentIndent);
                return renderTableRows(node, state).map(row => indentStr + row).join("\n");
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
                return renderCanvasRows(node, state).map(row => indentStr + row).join("\n");
            }
            case "handler":
                return null;
            default:
                throw new Error(`Unknown node type: ${node.type}`);
        }
    }

    return renderNode(ast, indent, false, state);
}
