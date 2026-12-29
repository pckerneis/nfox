// Draws the screen as an image, to the pixel, with the graphics protocol of kitty (T9).

import { readFileSync } from "node:fs";
import { crc32, deflateSync } from "node:zlib";
import { CELL } from "../shell/fit.js";

/** @import { Screen } from "../shell/screen.js" */

/** 16 bytes per character, from the top row (C4). */
export const FONT = Uint8Array.from(
    readFileSync(new URL("../../spec/font.hex", import.meta.url), "utf8")
        .trim()
        .split("\n")
        .flatMap(line => line.replace(/^\w+:?\s*/, "").match(/[0-9a-f]{2}/gi) ?? [])
        .map(byte => Number.parseInt(byte, 16)),
);

/** @param {string} type @param {Uint8Array} data */
function chunk(type, data) {
    const result = Buffer.alloc(data.length + 12);
    result.writeUInt32BE(data.length);
    result.write(type, 4, "latin1");
    result.set(data, 8);
    result.writeUInt32BE(crc32(result.subarray(4, data.length + 8)), data.length + 8);
    return result;
}

/**
 * A PNG of the screen, with a palette: it has few colours.
 * @param {Screen} screen
 * @param {number} scale How many times it is enlarged, a whole number.
 */
export function toPng({ columns, rows, chars, inks, papers }, scale) {
    const width = columns * CELL.width * scale;
    const height = rows * CELL.height * scale;
    /** @type {Map<number, number>} */
    const palette = new Map();
    /** @param {number} colour */
    const indexOf = colour => {
        let index = palette.get(colour);
        if (index === undefined) {
            index = Math.min(palette.size, 255);
            if (palette.size < 256) palette.set(colour, index);
        }
        return index;
    };
    // Each row starts with a byte that says how it is written: 0, as it is.
    const pixels = Buffer.alloc((width + 1) * height);
    for (let y = 0; y < rows * CELL.height; y++) {
        const start = y * scale * (width + 1);
        let at = start + 1;
        const line = Math.floor(y / CELL.height) * columns;
        for (let cell = line; cell < line + columns; cell++) {
            const bits = FONT[chars[cell] * CELL.height + (y % CELL.height)];
            const ink = indexOf(inks[cell]);
            const paper = indexOf(papers[cell]);
            for (let bit = 128; bit > 0; bit >>= 1) for (let i = 0; i < scale; i++) pixels[at++] = bits & bit ? ink : paper;
        }
        for (let i = 1; i < scale; i++) pixels.copyWithin(start + i * (width + 1), start, start + width + 1);
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width);
    header.writeUInt32BE(height, 4);
    header.set([8, 3], 8);
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", header),
        chunk("PLTE", Uint8Array.from([...palette.keys()].flatMap(colour => [colour >> 16, (colour >> 8) & 255, colour & 255]))),
        chunk("IDAT", deflateSync(pixels, { level: 1 })),
        chunk("IEND", new Uint8Array(0)),
    ]);
}

/** The protocol cuts what is long. */
const CHUNK = 4096;

/** @param {Uint32Array | Uint8Array} a @param {Uint32Array | Uint8Array} b */
const same = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

export class ImagePainter {
    constructor() {
        /** @private @type {Screen | null} */
        this.before = null;
        /** @private Two images take turns, so that one is always there. */
        this.id = 1;
    }

    /** Everything has to be sent again. */
    forget() {
        this.before = null;
    }

    /**
     * @param {Screen} screen
     * @param {number} scale
     * @param {{ x: number, y: number }} place In cells of the terminal.
     * @returns {string} What to send to the terminal.
     */
    paint(screen, scale, place) {
        const { before } = this;
        if (before && same(before.chars, screen.chars) && same(before.inks, screen.inks) && same(before.papers, screen.papers)) return "";
        this.before = screen;
        const old = this.id;
        this.id = 3 - old;
        const data = toPng(screen, scale).toString("base64");
        let out = `${before ? "" : "\x1b[0m\x1b[2J"}\x1b[${place.y + 1};${place.x + 1}H`;
        for (let i = 0; i < data.length; i += CHUNK) {
            const more = `m=${i + CHUNK < data.length ? 1 : 0}`;
            out += `\x1b_G${i === 0 ? `a=T,f=100,q=2,C=1,i=${this.id},` : ""}${more};${data.slice(i, i + CHUNK)}\x1b\\`;
        }
        return `${out}\x1b_Ga=d,d=I,q=2,i=${old}\x1b\\`;
    }
}
