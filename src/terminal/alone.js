// Plays a page that nobody touches, picture by picture, for what makes a file of it (T21, T22).

import { Engine, RATE } from "../engine/engine.js";
import { readPage } from "../engine/page.js";
import { quickjs } from "../node/quickjs.js";

/**
 * @param {string} text Seconds, `1:04` or `1:02:03`, with a fraction or not.
 * @returns {number} In seconds.
 */
export function readTime(text) {
    if (!/^(\d+:){0,2}\d+(\.\d+)?$/.test(text)) throw new Error(`"${text}" is not a time: write 64, or 1:04`);
    return text.split(":").reduce((sum, part) => 60 * sum + Number(part), 0);
}

/**
 * The first picture, counted from `t` = 0, and the one that comes after the end.
 * @param {{ from?: string, to?: string }} told
 * @param {number} pictures How many there are in a second.
 * @param {number} usual How long it is when nobody says it, in seconds.
 */
export function readMoment({ from, to }, pictures, usual) {
    const start = from === undefined ? 0 : readTime(from);
    const end = to === undefined ? start + usual : readTime(to);
    const first = Math.round(start * pictures);
    const last = Math.round(end * pictures);
    if (last <= first) throw new Error("the end comes after the start: --to is later than --from");
    return { first, last };
}

/**
 * Opens a page as for someone who sees it for the first time.
 * @param {string} text
 * @param {number} pictures How many there are in a second.
 */
export function openAlone(text, pictures) {
    const engine = new Engine(quickjs, readPage(text), {
        date: Date.now(),
        offset: date => -new Date(date).getTimezoneOffset(),
        // Always the same, so that a file can be made again.
        seed: 1,
    });
    const check = () => {
        const { mistake } = engine;
        if (mistake) throw new Error(mistake.line ? `line ${mistake.line}: ${mistake.message}` : mistake.message);
    };
    check();
    /** The tick of a picture. @param {number} picture */
    const tickOf = picture => Math.round((picture * RATE) / pictures);
    return {
        engine,
        tickOf,
        /**
         * A page can keep what it drew and played: all is made from the start, as when it is played.
         * @param {number} last The picture that comes after the end.
         */
        *play(last) {
            for (let i = 0; i < last; i++) {
                const t = tickOf(i);
                const picture = engine.picture(t);
                check();
                const sound = engine.hasSound ? engine.sound(t, tickOf(i + 1) - t) : null;
                check();
                yield { i, t, picture, sound };
            }
        },
    };
}
