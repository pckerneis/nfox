import { parseDocument } from './parse.js';
import { renderAsText, renderAsAnsi, renderAsHtml } from './render.js';

const ast = parseDocument(`
# Hello

This is *simple*, **strong**, and \`code\`.

Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.

> Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.

---

\`\`\`
console.log("Hello");
\`\`\`
`);

const textOutput = renderAsText(ast);

console.log(textOutput);

const ansiOutput = renderAsAnsi(ast);

console.log(ansiOutput);

const htmlOutput = renderAsHtml(ast);

console.log(htmlOutput);

// Wrap in a document structure for HTML output

const htmlDocument = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Document</title>
</head>
<body>
${htmlOutput}
</body>
</html>
`;

// Write the HTML document to a file
import fs from 'fs';
fs.writeFileSync('output.html', htmlDocument);

console.log("HTML output written to output.html");