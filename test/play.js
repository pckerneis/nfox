// What the tests of the engine share: a page to play, and what it shows.
import { CHARS } from "../src/engine/characters.js";
import { Engine } from "../src/engine/engine.js";
import { readPage } from "../src/engine/page.js";
import { quickjs } from "../src/node/quickjs.js";

/** The first of January 2026, at noon UTC. */
export const DATE = Date.UTC(2026, 0, 1, 12);

/**
 * @param {string} drawing
 * @param {string} code
 * @param {Partial<import("../src/engine/engine.js").Start>} [start]
 */
export const play = (drawing, code, start) => open(`/* nfox 1 */\n/* drawing\n${drawing}\n*/\n${code}`, start);

/**
 * @param {string} text
 * @param {Partial<import("../src/engine/engine.js").Start>} [start]
 */
export const open = (text, start) => new Engine(quickjs, readPage(text), { date: DATE, offset: () => 0, seed: 1, ...start });

/**
 * The lines of a picture, without the spaces at their end.
 * @param {Engine} engine
 * @param {number} [t]
 */
export function lines(engine, t = engine.t) {
    const { columns, rows, chars } = engine.picture(t);
    if (engine.mistake) throw engine.mistake;
    return Array.from({ length: rows }, (_, y) =>
        Array.from(chars.subarray(y * columns, (y + 1) * columns), code => CHARS[code])
            .join("")
            .trimEnd(),
    );
}

/**
 * The colours of the first cells of a line.
 * @param {Engine} engine
 * @param {number} length
 * @param {number} [y]
 */
export const colours = ({ last }, length, y = 0) => [...last.colours.subarray(y * last.columns, y * last.columns + length)];

/**
 * What a page finds in a variable of its own: `show("#", …)` would cut it.
 * @param {string} code Gives a text.
 * @param {Partial<import("../src/engine/engine.js").Start>} [start]
 */
export function value(code, start) {
    const engine = play("a", `memory.value = (() => { ${code} })()`, start);
    if (engine.mistake) throw engine.mistake;
    return kept(engine).value;
}

/** What a page keeps. @param {Engine} engine */
export function kept(engine) {
    const memory = engine.memory();
    if (engine.mistake) throw engine.mistake;
    if (!memory || !("text" in memory)) throw new Error(memory?.problem);
    return JSON.parse(memory.text);
}
