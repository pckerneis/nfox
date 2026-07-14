export function renderAsText(ast, options = {}) {
    const { indent = 0, width = 80 } = options;

    function wrapText(text, currentIndent) {
        const lines = [];
        const words = text.split(" ");
        let currentLine = " ".repeat(currentIndent);

        for (const word of words) {
            if ((currentLine + word).length > width) {
                lines.push(currentLine.trimEnd());
                currentLine = " ".repeat(currentIndent) + word + " ";
            } else {
                currentLine += word + " ";
            }
        }

        if (currentLine.trim() !== "") {
            lines.push(currentLine.trimEnd());
        }

        return lines.join("\n");
    }

    function renderNode(node, currentIndent) {
        switch (node.type) {
            case "document":
                return node.children.map(child => renderNode(child, currentIndent)).join("\n\n");
            case "heading":
                const wrappedHeading = wrapText(node.children.map(child => renderNode(child, currentIndent)).join(""), currentIndent);
                return "#".repeat(node.level) + " " + wrappedHeading;
            case "paragraph":
                return wrapText(node.children.map(child => renderNode(child, currentIndent)).join(""), currentIndent);
            case "text":
                return node.text;
            case "emphasis":
                return "*" + node.children.map(child => renderNode(child, currentIndent)).join("") + "*";
            case "strong":
                return "**" + node.children.map(child => renderNode(child, currentIndent)).join("") + "**";
            case "inlineCode":
                return "`" + node.text + "`";
            case "codeBlock":
                return "```\n" + wrapText(node.text, currentIndent) + "\n```";
            case "hr":
                return "---";
            default:
                throw new Error(`Unknown node type: ${node.type}`);
        }
    }

    return renderNode(ast, indent);
}

const GRAY = "\x1b[90m";
const ACCENT = "\x1b[36m";
const RESET = "\x1b[0m";
const BOLD = "\x1b[1m";
const ITALIC = "\x1b[3m";

const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;

function visibleLength(text) {
    return text.replace(ANSI_PATTERN, "").length;
}

export function renderAsAnsi(ast, options = {}) {
    const { indent = 0, width = 80 } = options;

    function wrapText(text, currentIndent) {
        const lines = [];
        const words = text.split(" ");
        let currentLine = " ".repeat(currentIndent);

        for (const word of words) {
            if (visibleLength(currentLine + word) > width) {
                lines.push(currentLine.trimEnd());
                currentLine = " ".repeat(currentIndent) + word + " ";
            } else {
                currentLine += word + " ";
            }
        }

        if (currentLine.trim() !== "") {
            lines.push(currentLine.trimEnd());
        }

        return lines.join("\n");
    }

    function renderNode(node, currentIndent) {
        switch (node.type) {
            case "document":
                return node.children.map(child => renderNode(child, currentIndent)).join("\n\n");
            case "heading":
                const wrappedHeading = wrapText(node.children.map(child => renderNode(child, currentIndent)).join(""), currentIndent);
                return BOLD + "#".repeat(node.level) + " " + wrappedHeading + RESET;
            case "paragraph":
                return wrapText(node.children.map(child => renderNode(child, currentIndent)).join(""), currentIndent);
            case "text":
                return node.text;
            case "emphasis":
                return ITALIC + node.children.map(child => renderNode(child, currentIndent)).join("") + RESET;
            case "strong":
                return BOLD + node.children.map(child => renderNode(child, currentIndent)).join("") + RESET;
            case "inlineCode":
                return ACCENT + node.text + RESET;
            case "codeBlock":
                const wrappedCodeBlock = wrapText(node.text, currentIndent);
                return ACCENT + "```\n" + wrappedCodeBlock + "\n```" + RESET;
            case "hr":
                return GRAY + "---" + RESET;
            default:
                throw new Error(`Unknown node type: ${node.type}`);
        }
    }

    return renderNode(ast, indent);
}