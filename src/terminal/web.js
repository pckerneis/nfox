// A page whose file is on the web (T17).

import { readWeb } from "../engine/address.js";
import { MAX_TEXT } from "../shell/link.js";
import { fromFileName, wrongName } from "../shell/names.js";

const PATIENCE = 20_000;

/** @param {string} text */
export const isWeb = text => /^https?:\/\//i.test(text);

/** Where the file itself is: GitHub shows a file inside a page of its own. @param {string} address */
const fileAt = address => address.replace(/^(https:\/\/github\.com\/[^/]+\/[^/]+)\/blob\//, "$1/raw/");

/** The name of a page, from its address. @param {string} address */
function nameAt(address) {
    const { pathname, hostname } = new URL(address);
    let last = pathname.split("/").findLast(part => part !== "") ?? "";
    try {
        last = decodeURIComponent(last);
    } catch {
        // It is kept as it is written.
    }
    const name = (fromFileName(last) ?? last).replace(/[/#?%\\:]/g, "-");
    const short = [...name].slice(0, 40).join("");
    return wrongName(short) === null ? short : [...hostname].slice(0, 40).join("");
}

/** @param {Response} response */
async function readBody(response) {
    /** @type {Uint8Array[]} */
    const parts = [];
    let length = 0;
    for await (const part of response.body ?? []) {
        length += part.length;
        if (length > MAX_TEXT) throw new Error("it is too large for a page");
        parts.push(part);
    }
    try {
        return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts));
    } catch {
        throw new Error("it is not a text");
    }
}

/**
 * @param {string} text The address that someone gives.
 * @param {typeof fetch} [get]
 * @returns {Promise<{ name: string, address: string, text: string }>} It throws an error that says what is wrong.
 */
export async function fetchPage(text, get = fetch) {
    const address = readWeb(text);
    if (address === null) throw new Error("an address starts with https://, has 500 characters at most, and no username nor password");
    /** @type {Response} */
    let response;
    try {
        response = await get(fileAt(address), { signal: AbortSignal.timeout(PATIENCE) });
    } catch (error) {
        const late = error instanceof Error && error.name === "TimeoutError";
        throw new Error(late ? "it takes too long to answer" : "it cannot be reached");
    }
    if (!response.ok)
        throw new Error(response.status === 404 ? "there is nothing there, or it is private" : `it answers ${response.status}`);
    // What has no header is a drawing (F4): a web page would be shown as its source.
    if (/^text\/html\b/i.test(response.headers.get("content-type") ?? ""))
        throw new Error("it is a web page, not the file of a page of nfox");
    return { name: nameAt(address), address, text: await readBody(response) };
}
