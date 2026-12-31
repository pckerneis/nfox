// Makes a page of an XBIN file (T18): the text screen of a VGA, with its colours and its font.

import { CHARS, SPACE, UNKNOWN } from "../engine/characters.js";
import { VGA } from "../engine/colours.js";
import { MAX_COLUMNS, MAX_LINES, MIN_COLUMNS, mapsOf, PLAIN, writePage } from "../engine/page.js";
import { FONT } from "./images.js";

const HEADER = 11;
const PALETTE = 48;
/** The flags of the header. */
const HAS_PALETTE = 1;
const HAS_FONT = 2;
const IS_PACKED = 4;
const NO_BLINK = 8;
const HAS_512 = 16;

/** The codes that show nothing (C3). @param {number} code */
const isBlank = code => CHARS[code] === " ";

/** The record that says who made a file, at its very end: where its title and its author are, and how long. */
const SAUCE = 128;
const TITLE = [7, 35];
const AUTHOR = [42, 20];

/**
 * The lines of the header that a SAUCE record gives (F34).
 * @param {Uint8Array} record
 */
function readSauce(record) {
    /** @param {number[]} place */
    const text = ([start, length]) => {
        const field = record.subarray(start, start + length);
        const end = field.indexOf(0);
        const chars = Array.from(end < 0 ? field : field.subarray(0, end), code => CHARS[code]).join("");
        // It would close the header.
        return chars.trim().replaceAll("*/", "* /");
    };
    const author = text(AUTHOR);
    const title = text(TITLE);
    return [...(author ? [`author: ${author}`] : []), ...(title ? [`description: ${title}`] : [])];
}

/**
 * The cells of the picture: for each, its character then its attribute.
 * @param {Uint8Array} bytes What follows the header, the palette and the font.
 * @param {number} length
 * @param {boolean} packed
 */
function readCells(bytes, length, packed) {
    const cells = new Uint8Array(length);
    let at = 0;
    const next = () => {
        if (at >= bytes.length) throw new Error("the end of the file is missing");
        return bytes[at++];
    };
    if (!packed) {
        for (let i = 0; i < length; i++) cells[i] = next();
        return cells;
    }
    for (let i = 0; i < length; ) {
        const head = next();
        // What the whole run shares comes first: the character, the attribute, or both.
        const char = head & 64 ? next() : null;
        const attribute = head & 128 ? next() : null;
        for (let left = (head & 63) + 1; left > 0; left--) {
            if (i >= length) throw new Error("its compressed picture is damaged");
            cells[i++] = char ?? next();
            cells[i++] = attribute ?? next();
        }
    }
    return cells;
}

/**
 * @param {Uint8Array} file
 * @returns {{ text: string, notes: string[] }} The text of the page, and what the person should know.
 * It throws an error that says what is wrong.
 */
export function fromXbin(file) {
    const record = file.subarray(-SAUCE);
    const signed = record.length === SAUCE && String.fromCharCode(...record.subarray(0, 5)) === "SAUCE";
    const bytes = signed ? file.subarray(0, -SAUCE) : file;
    if (String.fromCharCode(...bytes.subarray(0, 5)) !== "XBIN\x1a") throw new Error("it is not an XBIN file");
    if (bytes.length < HEADER) throw new Error("the end of the file is missing");
    const columns = bytes[5] + 256 * bytes[6];
    const rows = bytes[7] + 256 * bytes[8];
    const height = bytes[9];
    const flags = bytes[10];
    if (columns === 0 || rows === 0) throw new Error("it has no picture");
    if (columns > MAX_COLUMNS || rows > MAX_LINES)
        throw new Error(`it is ${columns} by ${rows}, and a page has ${MAX_COLUMNS} columns and ${MAX_LINES} lines at most`);

    const fontAt = HEADER + (flags & HAS_PALETTE ? PALETTE : 0);
    const cellsAt = fontAt + (flags & HAS_FONT ? height * (flags & HAS_512 ? 512 : 256) : 0);
    const cells = readCells(bytes.subarray(cellsAt), 2 * columns * rows, (flags & IS_PACKED) !== 0);

    /** @type {string[]} */
    const drawing = [];
    /** @type {string[]} */
    const blinking = [];
    const colours = new Uint8Array(columns * rows).fill(PLAIN);
    let missing = false;
    for (let y = 0; y < rows; y++) {
        let line = "";
        let blinks = "";
        for (let x = 0; x < columns; x++) {
            const cell = y * columns + x;
            let code = cells[2 * cell];
            let colour = cells[2 * cell + 1];
            // The bit that chooses the half of the 512 characters is taken from the ink.
            if (flags & HAS_512) {
                if (colour & 8) {
                    code = UNKNOWN;
                    missing = true;
                }
                colour &= ~8;
            }
            const blank = isBlank(code);
            const blink = !(flags & NO_BLINK) && colour > 127;
            if (blink) colour &= 127;
            line += CHARS[blank ? SPACE : code];
            blinks += blink && !blank ? "x" : " ";
            // The ink of a space is not seen.
            colours[cell] = blank ? (colour & 0xf0) | PLAIN : colour;
        }
        drawing.push(line.trimEnd());
        blinking.push(blinks.trimEnd());
    }
    const maps = mapsOf(colours, columns);
    // The page is as wide as the picture, even when nothing is on its right.
    const width = Math.max(MIN_COLUMNS, ...[drawing, ...maps.map(({ lines }) => lines)].flat().map(({ length }) => length));
    if (width < columns) drawing[0] = drawing[0].padEnd(columns);

    let code = "";
    if (flags & HAS_PALETTE)
        VGA.forEach((usual, n) => {
            const levels = Array.from(bytes.subarray(HEADER + 3 * n, HEADER + 3 * n + 3), level => level & 63);
            if (levels.some((level, i) => level !== usual[i])) code += `palette[${n}] = [${levels.join(", ")}]\n`;
        });
    if (blinking.some(line => line !== "")) {
        while (blinking.at(-1) === "") blinking.pop();
        const lines = blinking.map(line => `    "${line}",\n`).join("");
        code += `${code && "\n"}// Each x is a cell that blinks.\nconst blinking = [\n${lines}]\n`;
        code += 'show("", (t, x, y) => t & 2048 && blinking[y]?.[x] === "x" ? false : null)\n';
    }

    const notes = [];
    if (missing) notes.push('the file has 512 characters, and nfox 256: the others are shown as "?"');
    const font = bytes.subarray(fontAt, cellsAt);
    if (flags & HAS_FONT && (font.length < FONT.length || FONT.some((row, i) => row !== font[i])))
        notes.push("the file has a font of its own, and nfox keeps its font: characters can look different");
    return { text: writePage({ header: signed ? readSauce(record) : [], before: "", drawing, code, maps }), notes };
}
