// Draws the screen with the characters of the terminal, when it does not show images (T9). Only what changed is sent.

import { CHARS } from "../engine/characters.js";

/** @import { Screen } from "../shell/screen.js" */

const STEPS = [0, 95, 135, 175, 215, 255];

/** The closest of the 256 colours of a terminal: a cube of 6 by 6 by 6, then greys. @param {number} colour */
export function nearest256(colour) {
    const parts = [colour >> 16, (colour >> 8) & 255, colour & 255];
    /** @param {number[]} other */
    const distance = other => other.reduce((sum, part, i) => sum + (part - parts[i]) ** 2, 0);
    const cube = parts.map(part => STEPS.reduce((best, step, i) => (Math.abs(step - part) < Math.abs(STEPS[best] - part) ? i : best), 0));
    const grey = Math.max(0, Math.min(23, Math.round(((parts[0] + parts[1] + parts[2]) / 3 - 8) / 10)));
    const level = 8 + 10 * grey;
    if (distance([level, level, level]) < distance(cube.map(i => STEPS[i]))) return 232 + grey;
    return 16 + 36 * cube[0] + 6 * cube[1] + cube[2];
}

export class CharacterPainter {
    /** @param {boolean} allColours Whether the terminal has more than 256. */
    constructor(allColours) {
        /** @private */
        this.allColours = allColours;
        /** @private @type {Screen | null} */
        this.before = null;
    }

    /** Everything has to be sent again. */
    forget() {
        this.before = null;
    }

    /** @param {number} what 38 for the ink, 48 for the paper. @param {number} colour @private */
    colour(what, colour) {
        return this.allColours ? `${what};2;${colour >> 16};${(colour >> 8) & 255};${colour & 255}` : `${what};5;${nearest256(colour)}`;
    }

    /** @param {Screen} screen @returns {string} What to send to the terminal. */
    paint(screen) {
        const { columns, rows, chars, inks, papers } = screen;
        const before = this.before?.columns === columns && this.before.rows === rows ? this.before : null;
        this.before = screen;
        let out = before ? "" : "\x1b[0m\x1b[2J";
        let ink = -1;
        let paper = -1;
        /** Where the terminal is about to write, or -1 when it is not sure. */
        let at = -1;
        for (let cell = 0; cell < chars.length; cell++) {
            if (before && before.chars[cell] === chars[cell] && before.inks[cell] === inks[cell] && before.papers[cell] === papers[cell])
                continue;
            const x = cell % columns;
            if (at !== cell || x === 0) out += `\x1b[${Math.floor(cell / columns) + 1};${x + 1}H`;
            const changes = [];
            if (inks[cell] !== ink) changes.push(this.colour(38, inks[cell]));
            if (papers[cell] !== paper) changes.push(this.colour(48, papers[cell]));
            if (changes.length > 0) out += `\x1b[${changes.join(";")}m`;
            ink = inks[cell];
            paper = papers[cell];
            out += CHARS[chars[cell]];
            // Some terminals give two columns to some of the others.
            at = chars[cell] >= 32 && chars[cell] < 127 ? cell + 1 : -1;
        }
        return out;
    }
}
