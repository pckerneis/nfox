// Shows a site on this computer while its author writes it (T20). Nothing is written: the site is made in memory.

import { createHash } from "node:crypto";
import { readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { serve } from "../node/server.js";
import { stampOf } from "./folder.js";
import { isOfSite, readSite, siteFiles } from "./site.js";

/** @import { ServerResponse } from "node:http" */
/** @import { Settings, Site } from "./site.js" */

/**
 * @typedef {object} State What browsers are told.
 * @property {string} key It changes with the names of the pages and with the settings.
 * @property {{ name: string, text: string }[]} pages
 */

const ROOT = new URL("../../", import.meta.url);
/** How often the folder is looked at, in milliseconds. */
const LOOK_EVERY = 100;
/** What only a preview has. */
const FOLLOW = "src/site/preview.js";

/** @param {Site} site @returns {State} */
const stateOf = ({ pages, ...settings }) => ({
    key: createHash("sha256")
        .update(JSON.stringify([settings, pages.map(({ name }) => name)]))
        .digest("hex"),
    pages,
});

/** It changes when a file of the site does. @param {string} folder */
const look = folder => {
    try {
        return JSON.stringify(
            readdirSync(folder)
                .filter(isOfSite)
                .sort()
                .map(file => [file, stampOf(join(folder, file))]),
        );
    } catch {
        return "nothing";
    }
};

/**
 * @param {string} folder The pages.
 * @param {object} options
 * @param {number} options.port 0 for any that is free.
 * @param {Settings} [options.told] What the command says, that wins over the file.
 * @param {(problem: string | null) => void} [options.tell] Why the last change is not shown, then nothing once it is.
 * @returns {Promise<{ address: string, close: () => void }>}
 */
export async function preview(folder, { port, told, tell = () => {} }) {
    let seen = look(folder);
    let site = readSite(folder, told);
    let state = stateOf(site);
    /** @type {Set<ServerResponse>} */
    const browsers = new Set();
    /** @param {ServerResponse} response */
    const send = response => response.write(`data: ${JSON.stringify(state)}\n\n`);

    const server = await serve(
        port,
        async path => {
            const { texts, copied } = siteFiles(site, [["nfox-preview", state.key]]);
            const file = decodeURIComponent(path);
            const text = texts.get(file);
            // Without this file, a browser forgets what it kept of another site at this address.
            if (text !== undefined && file !== "offline.js") return text;
            if (file !== FOLLOW && !copied.includes(file)) throw new Error("not a file of the site");
            return readFile(new URL(file, ROOT));
        },
        {
            changes(response) {
                response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
                browsers.add(response);
                response.on("close", () => browsers.delete(response));
                send(response);
            },
        },
    );

    let before = seen;
    const timer = setInterval(() => {
        const now = look(folder);
        // An editor may take a file away for a moment, or write it in two times: what is there has to stay a little.
        const isStill = now === before;
        before = now;
        if (!isStill || now === seen) return;
        seen = now;
        try {
            site = readSite(folder, told);
            state = stateOf(site);
            tell(null);
            browsers.forEach(send);
        } catch (error) {
            tell(/** @type {Error} */ (error).message);
        }
    }, LOOK_EVERY);

    const at = server.address();
    return {
        address: `http://localhost:${typeof at === "object" && at ? at.port : port}/`,
        close() {
            clearInterval(timer);
            server.close();
            server.closeAllConnections();
        },
    };
}
