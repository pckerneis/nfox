import { styles, wrapToLines, wrapCodeLines } from "../ansi.js";

const { GRAY, ACCENT, RESET, BOLD, ITALIC } = styles;

// Renders a run of inline nodes (text/emphasis/strong/inlineCode) to a single
// ANSI string. Each span carries its own opening code and RESET, so the
// result stays correct even when later split into independent lines (e.g.
// by layout.js, which scrolls/clips per line).
export function renderInlineAnsi(children) {
    return children.map(renderInlineNodeAnsi).join("");
}

function renderInlineNodeAnsi(node) {
    switch (node.type) {
        case "text":
            return node.text;
        case "emphasis":
            return ITALIC + renderInlineAnsi(node.children) + RESET;
        case "strong":
            return BOLD + renderInlineAnsi(node.children) + RESET;
        case "inlineCode":
            return ACCENT + node.text + RESET;
        default:
            throw new Error(`Unknown node type: ${node.type}`);
    }
}

// Renders a whole document to one ANSI string, meant to be printed as a
// single contiguous block (used by the CLI runtime's non-interactive
// fallback). For the scrollable, per-line-addressable version used by the
// interactive terminal, see layout.js.
export function renderAsAnsi(ast, options = {}) {
    const { indent = 0, width = 80 } = options;

    function wrapText(text, currentIndent) {
        return wrapToLines(text, width, currentIndent).join("\n");
    }

    // `inQuote` tracks whether an enclosing quote already owns the
    // GRAY+ITALIC wrap for this line, so a nested quote contributes only its
    // own "> " marker instead of re-wrapping (which would emit a RESET that
    // prematurely clears the outer quote's styling for later siblings).
    function renderNode(node, currentIndent, inQuote = false) {
        switch (node.type) {
            case "document":
                return node.children.map(child => renderNode(child, currentIndent)).join("\n\n");
            case "heading":
                const wrappedHeading = wrapText(renderInlineAnsi(node.children), currentIndent);
                return BOLD + "#".repeat(node.level) + " " + wrappedHeading + RESET;
            case "paragraph":
                return wrapText(renderInlineAnsi(node.children), currentIndent);
            case "text":
            case "emphasis":
            case "strong":
            case "inlineCode":
                return renderInlineNodeAnsi(node);
            case "codeBlock": {
                const fenceIndent = " ".repeat(currentIndent);
                const wrappedCodeBlock = wrapCodeLines(node.text, width, currentIndent).join("\n");
                return fenceIndent + ACCENT + "```\n" + wrappedCodeBlock + "\n" + fenceIndent + "```" + RESET;
            }
            case "quote": {
                const childIndent = currentIndent + 2;
                const childContent = node.children.map(child => renderNode(child, childIndent, true)).join("\n\n");
                const body = childContent.split("\n")
                    .map(line => line.slice(0, currentIndent) + "> " + line.slice(childIndent))
                    .join("\n");
                return inQuote ? body : GRAY + ITALIC + body + RESET;
            }
            case "hr":
                return " ".repeat(currentIndent) + GRAY + "---" + RESET;
            default:
                throw new Error(`Unknown node type: ${node.type}`);
        }
    }

    return renderNode(ast, indent);
}
