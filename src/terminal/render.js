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

    function renderNode(node, currentIndent) {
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
            case "codeBlock":
                const wrappedCodeBlock = wrapCodeLines(node.text, width, currentIndent).join("\n");
                return ACCENT + "```\n" + wrappedCodeBlock + "\n```" + RESET;
            case "quote":
                const quoteLines = wrapText(renderInlineAnsi(node.children), currentIndent + 2).split("\n");
                const quoteContent = quoteLines.map(line => line.slice(0, currentIndent) + "> " + line.slice(currentIndent + 2)).join("\n");
                return GRAY + ITALIC + quoteContent + RESET;
            case "hr":
                return GRAY + "---" + RESET;
            default:
                throw new Error(`Unknown node type: ${node.type}`);
        }
    }

    return renderNode(ast, indent);
}
