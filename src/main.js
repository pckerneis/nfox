import { parseDocument } from './parse.js';

const ast = parseDocument(`
# Hello

This is *simple*, **strong**, and \`code\`.

---

\`\`\`
console.log("Hello");
\`\`\`
`);

console.dir(ast, { depth: null });