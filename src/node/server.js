// Serves files to the browsers of this computer, and to nobody else.

import { createServer } from "node:http";
import { extname } from "node:path";

/** @import { Server, ServerResponse } from "node:http" */

/** @type {Record<string, string>} */
const TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json",
    ".hex": "text/plain; charset=utf-8",
    ".png": "image/png",
    ".wasm": "application/wasm",
};

/**
 * @param {number} port
 * @param {(path: string) => Promise<string | Uint8Array>} read Gives a file, from its path as it is in the address, without
 *     the first `/`. It throws when there is none.
 * @param {Record<string, (response: ServerResponse) => void>} [others] What answers in its own way, by path.
 * @returns {Promise<Server>} Once it answers.
 */
export function serve(port, read, others = {}) {
    const server = createServer(async (request, response) => {
        try {
            // An URL never goes above its root.
            const path = new URL(request.url ?? "/", "http://localhost").pathname.slice(1) || "index.html";
            if (Object.hasOwn(others, path)) return others[path](response);
            const type = TYPES[extname(path)];
            if (!type) throw new Error("not a file of the site");
            const body = await read(path);
            response.writeHead(200, { "content-type": type, "cache-control": "no-cache" }).end(body);
        } catch {
            response.writeHead(404).end("not found\n");
        }
    });
    return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "localhost", () => resolve(server));
    });
}
