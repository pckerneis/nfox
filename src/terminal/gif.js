// Makes an animated GIF of a page, pixel for pixel (T22).

import { writeFileSync } from "node:fs";
import { CELL } from "../shell/fit.js";
import { openAlone, readMoment } from "./alone.js";
import { toPixels } from "./video.js";

/** Pictures in a second. The format counts in hundredths of a second: 30 would not fall right. */
export const PICTURES = 25;
/** How long one picture stays, in hundredths of a second. */
const DELAY = 100 / PICTURES;
/** The longest that the format can write. */
const LONGEST = 0xffff;
/** How long a GIF is when nobody says it, in seconds. */
const USUAL = 10;

/** Bits of a pixel: the 16 colours of a page, and one more for what stays as it was. */
const BITS = 5;
const SAME = 16;

/** What the command says, or what is usual. @param {{ from?: string, to?: string }} told */
export const readGifOptions = told => readMoment(told, PICTURES, USUAL);

/**
 * Compresses pixels as the format wants it: LZW, in blocks of at most 255 bytes.
 * @param {Uint8Array} pixels Numbers of `BITS` bits.
 */
export function compress(pixels) {
    const clear = 1 << BITS;
    const end = clear + 1;
    /** @type {number[]} */
    const bytes = [];
    let kept = 0;
    let count = 0;
    let size = BITS + 1;
    /** @param {number} code */
    const write = code => {
        kept |= code << count;
        count += size;
        for (; count >= 8; count -= 8, kept >>>= 8) bytes.push(kept & 255);
    };

    /** The code of a known run followed by a pixel, or 0. */
    const longer = new Uint16Array(4096 << BITS);
    let next = end + 1;
    write(clear);
    let run = pixels[0];
    for (let i = 1; i < pixels.length; i++) {
        const key = (run << BITS) | pixels[i];
        if (longer[key] !== 0) {
            run = longer[key];
            continue;
        }
        write(run);
        run = pixels[i];
        if (next < 4096) {
            // Who reads knows each code one step later: the size grows once the code is needed.
            if (next === 1 << size) size++;
            longer[key] = next++;
        } else {
            write(clear);
            longer.fill(0);
            next = end + 1;
            size = BITS + 1;
        }
    }
    write(run);
    // Who reads has just learnt one more code.
    if (next === 1 << size && size < 12) size++;
    write(end);
    if (count > 0) bytes.push(kept & 255);

    const blocks = [Buffer.from([BITS])];
    for (let at = 0; at < bytes.length; at += 255) {
        const block = bytes.slice(at, at + 255);
        blocks.push(Buffer.from([block.length, ...block]));
    }
    return Buffer.concat([...blocks, Buffer.from([0])]);
}

/** Writes a GIF that plays again and again. */
export class Gif {
    /** @param {number} width @param {number} height */
    constructor(width, height) {
        this.width = width;
        this.height = height;
        const head = Buffer.from("GIF89a\0\0\0\0\0\0\0", "latin1");
        head.writeUInt16LE(width, 6);
        head.writeUInt16LE(height, 8);
        this.parts = [head, Buffer.from("\x21\xff\x0bNETSCAPE2.0\x03\x01\0\0\0", "latin1")];
        /** The picture before, red, green and blue. @type {Buffer | null} */
        this.before = null;
        /** What says how long the last picture stays. */
        this.control = Buffer.alloc(0);
    }

    /**
     * Adds a picture, that has 16 colours at most.
     * @param {Buffer} pixels Red, green and blue.
     */
    add(pixels) {
        const { width, height, before } = this;
        let [left, top, right, bottom] = before ? [width, height, -1, -1] : [0, 0, width - 1, height - 1];
        if (before) {
            for (let y = 0; y < height; y++) {
                const line = y * width * 3;
                if (pixels.compare(before, line, line + width * 3, line, line + width * 3) === 0) continue;
                top = Math.min(top, y);
                bottom = y;
                for (let x = 0; x < width; x++) {
                    const at = line + x * 3;
                    if (pixels.readUIntBE(at, 3) === before.readUIntBE(at, 3)) continue;
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                }
            }
            if (bottom < 0) {
                const delay = this.control.readUInt16LE(4) + DELAY;
                if (delay <= LONGEST) {
                    this.control.writeUInt16LE(delay, 4);
                    return;
                }
                // One pixel, that stays as it was.
                [left, top, right, bottom] = [0, 0, 0, 0];
            }
        }

        const box = { width: right - left + 1, height: bottom - top + 1 };
        /** @type {Map<number, number>} */
        const colours = new Map();
        const numbers = new Uint8Array(box.width * box.height);
        for (let i = 0; i < numbers.length; i++) {
            const at = ((top + Math.floor(i / box.width)) * width + left + (i % box.width)) * 3;
            const colour = pixels.readUIntBE(at, 3);
            if (before && colour === before.readUIntBE(at, 3)) {
                numbers[i] = SAME;
                continue;
            }
            const number = colours.get(colour) ?? colours.size;
            colours.set(colour, number);
            numbers[i] = number;
        }
        const table = Buffer.alloc(3 << BITS);
        for (const [colour, number] of colours) table.writeUIntBE(colour, number * 3, 3);

        // What was there stays under each picture, and the colour `SAME` lets it be seen.
        this.control = Buffer.from([0x21, 0xf9, 4, 0b101, 0, 0, SAME, 0]);
        this.control.writeUInt16LE(DELAY, 4);
        const place = Buffer.alloc(10, 0x2c);
        for (const [i, value] of [left, top, box.width, box.height].entries()) place.writeUInt16LE(value, 1 + 2 * i);
        // Each picture has its own colours, as a page can change them at any time.
        place[9] = 0x80 | (BITS - 1);
        this.parts.push(this.control, place, table, compress(numbers));
        this.before = pixels;
    }

    /** The whole file. */
    end() {
        return Buffer.concat([...this.parts, Buffer.from([0x3b])]);
    }
}

/**
 * @param {string} text The page.
 * @param {string} file Where the GIF goes. Nothing can be there.
 * @param {object} options
 * @param {number} options.first The first picture, counted from `t` = 0.
 * @param {number} options.last The one that comes after the end.
 * @param {(picture: number) => void} [options.tell] Told where it is.
 */
export async function makeGif(text, file, { first, last, tell = () => {} }) {
    const { engine, play } = openAlone(text, PICTURES);
    const place = { width: engine.columns * CELL.width, height: engine.rows * CELL.height, x: 0, y: 0 };
    const gif = new Gif(place.width, place.height);
    for (const { i, t, picture } of play(last)) {
        if (i >= first) gif.add(toPixels(picture, t, place));
        tell(i);
    }
    writeFileSync(file, gif.end(), { flag: "wx" });
}
