// Links made once open for ever (spec/format.md, F39 and F40).
//
// Each file of links/ has a link as it was sent, what is done to its page, and how the page played then (`played`).
// To add one, write all but `played`: the test fails, and says what to put there.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { kindOfLink, readLink } from "../src/shell/link.js";
import { lines, open } from "./play.js";

/**
 * @typedef {["touch" | "down" | "move", number, number]
 *     | ["up" | "enter" | "leave"]
 *     | ["type", string]
 *     | ["press", import("../src/engine/engine.js").Button, boolean]
 *     | ["give", string, string, boolean]} Gesture
 *
 * @typedef {object} Played
 * @property {string} name
 * @property {string} text A digest of the text of the page.
 * @property {{ lines: string[], colours: string }[]} pictures The colours are a digest, with what blinks and the palette.
 * @property {number[]} sound
 * @property {import("../src/engine/engine.js").Request[]} requests
 * @property {string | null} memory
 *
 * @typedef {object} Sent
 * @property {string} link
 * @property {string} [password]
 * @property {string} [query]
 * @property {{ t: number, before?: Gesture[] }[]} pictures When the page is looked at, and what is done just before.
 * @property {{ from: number, length: number, margin: number }} [sound] One byte in 50 is compared. Above 0, `margin` is for
 *     a page that draws numbers by chance: they are not promised (J6).
 * @property {Played} [played]
 */

const folder = new URL("links/", import.meta.url);

/** @param {(string | Uint8Array)[]} parts */
const digest = (...parts) => {
    const hash = createHash("sha256");
    for (const part of parts) hash.update(part);
    return hash.digest("hex").slice(0, 16);
};

/** @param {import("../src/engine/engine.js").Engine} engine @param {Gesture} gesture */
const act = (engine, [name, ...args]) => /** @type {(...args: unknown[]) => void} */ (engine[name]).apply(engine, args);

/** @param {Sent} sent @returns {Promise<Played>} */
async function play({ link, password, query, pictures, sound }) {
    const page = await readLink(link, password);
    assert.ok(page, "the link cannot be read");
    // The clock stands still, so that a slow computer does not stop the page (J15).
    const engine = open(page.text, { query, clock: () => 0 });
    const seen = pictures.map(({ t, before = [] }) => {
        for (const gesture of before) act(engine, gesture);
        const shown = lines(engine, t);
        return { lines: shown, colours: digest(engine.last.colours, engine.last.blinks, engine.last.palette) };
    });
    const heard = sound ? [...engine.sound(sound.from, sound.length)].filter((_, i) => i % 50 === 0) : [];
    const memory = engine.memory();
    assert.equal(engine.mistake, null);
    return {
        name: page.name,
        text: digest(page.text),
        pictures: seen,
        sound: heard,
        requests: engine.requests,
        memory: memory && "text" in memory ? memory.text : null,
    };
}

for (const file of readdirSync(folder)) {
    /** @type {Sent} */
    const sent = JSON.parse(readFileSync(new URL(file, folder), "utf8"));

    test(`F39, F40: the link of ${file} opens, and its page plays as it did`, async () => {
        const now = await play(sent);
        const { played } = sent;
        if (!played) assert.fail(`add this to ${file}: "played": ${JSON.stringify(now)}`);
        const margin = sent.sound?.margin ?? 0;
        assert.equal(now.sound.length, played.sound.length);
        const far = now.sound.findIndex((byte, i) => Math.abs(byte - played.sound[i]) > margin);
        assert.equal(far, -1, `the sound differs: ${now.sound[far]} in place of ${played.sound[far]}, at t = ${far * 50}`);
        assert.deepEqual({ ...now, sound: [] }, { ...played, sound: [] });
    });

    test(`F40: the link of ${file} opens at another address`, async () => {
        const moved = `https://nfox.example/${sent.link.slice(sent.link.indexOf("#"))}`;
        assert.equal(kindOfLink(moved), sent.password === undefined ? "open" : "locked");
        assert.equal((await readLink(moved, sent.password))?.name, sent.played?.name);
    });
}
