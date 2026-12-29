// Shows the site on this computer, to work on it: `npm start`.

import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";

const ROOT = new URL("../../", import.meta.url);
/** @type {Record<string, string>} */
const TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json",
    ".hex": "text/plain; charset=utf-8",
    ".png": "image/png",
    ".wasm": "application/wasm",
};
const port = Number(process.env.PORT || 8000);

createServer(async (request, response) => {
    // An URL never goes above its root.
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const type = TYPES[extname(pathname)] ?? (pathname === "/" ? TYPES[".html"] : null);
    try {
        if (type === null) throw new Error("not a file of the site");
        const body = await readFile(new URL(pathname === "/" ? "index.html" : pathname.slice(1), ROOT));
        response.writeHead(200, { "content-type": type, "cache-control": "no-cache" }).end(body);
    } catch {
        response.writeHead(404).end("not found\n");
    }
}).listen(port, "localhost", () => process.stdout.write(`nfox is at http://localhost:${port}/\n`));
