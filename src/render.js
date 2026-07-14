export function renderAsHtml(ast, options = {}) {
    const { indent = 0 } = options;
    
    function renderNode(node, currentIndent) {
        const indentStr = ' '.repeat(currentIndent);
        switch (node.type) {
            case "document":
                return node.children.map(child => renderNode(child, currentIndent)).join("\n");
            case "heading":
                const level = node.level;
                const content = node.children.map(child => renderNode(child, currentIndent)).join("");
                return `${indentStr}<h${level}>${content}</h${level}>`;
            case "paragraph":
                const paragraphContent = node.children.map(child => renderNode(child, currentIndent)).join("");
                return `${indentStr}<p>${paragraphContent}</p>`;
            case "text":
                return node.text;
            case "emphasis":
                const emphasisContent = node.children.map(child => renderNode(child, currentIndent)).join("");
                return `<em>${emphasisContent}</em>`;
            case "strong":
                const strongContent = node.children.map(child => renderNode(child, currentIndent)).join("");
                return `<strong>${strongContent}</strong>`;
            case "underline":
                const underlineContent = node.children.map(child => renderNode(child, currentIndent)).join("");
                return `<u>${underlineContent}</u>`;
            case "strikethrough":
                const strikethroughContent = node.children.map(child => renderNode(child, currentIndent)).join("");
                return `<s>${strikethroughContent}</s>`;
            case "inlineCode":
                return `<code>${node.text}</code>`;
            case "lineBreak":
                return `<br />`;
            case "codeBlock":
                return `${indentStr}<pre><code>${node.text}</code></pre>`;
            case "quote":
                const quoteContent = node.children.map(child => renderNode(child, currentIndent + 2)).join("\n");
                return `${indentStr}<blockquote>\n${quoteContent}\n${indentStr}</blockquote>`;
            case "hr":
                return `${indentStr}<hr />`;
            default:
                throw new Error(`Unknown node type: ${node.type}`);
        }
    }

    return renderNode(ast, indent);
}
