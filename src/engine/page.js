// The file of a page: how its text is read and written (spec/format.md).

import { cells, isKnown } from "./characters.js";
import { Mistake } from "./mistake.js";

/** The version of the rules of a page that this nfox knows (F6). */
export const VERSION = 1;
/** The largest and the smallest page (F15, F16). */
export const MAX_COLUMNS = 200;
export const MAX_LINES = 1000;
export const MIN_COLUMNS = 40;
/** Grey on black (F21). */
export const PLAIN = 7;

/**
 * @typedef {{ kind: "ink" | "paper", lines: string[] }} ColourMap
 *
 * @typedef {object} Page
 * @property {string[]} drawing The lines of the drawing, as they are in the file, but for `*∕`.
 * @property {string[]} lines The same, with one unit per cell.
 * @property {string} code What is neither the drawing nor a map.
 * @property {ColourMap[]} maps The maps, as they were written.
 * @property {string} script What the engine runs: the whole text, so that lines are those of the file (F3).
 * @property {number} columns
 * @property {number} rows
 * @property {Uint8Array} colours One byte per cell: the ink, plus 16 times the paper.
 * @property {string[]} unknown The characters of the drawing that show as `?` (F14).
 */

const HEADER = /^[ \t]*\/\*[ \t]*nfox[ \t]*(\d*)[ \t]*$/;
const MAP = /^\/\* (ink|paper)$/;

/** @param {string} text */
const clean = text => text.replace(/^\ufeff/, "").replaceAll("\r", "");

/** @param {string} text */
const countLines = text => text.split("\n").length;

/** @param {string} body What is between the opening of a comment and its end. An end alone on its line is not a line. */
const linesOf = body => {
    const lines = body.split("\n");
    if (lines.at(-1) === "") lines.pop();
    return lines;
};

/**
 * Reads the text of a page.
 * @param {string} source
 * @returns {Page}
 * @throws {Mistake}
 */
export function readPage(source) {
    const text = clean(source);
    const lines = text.split("\n");
    const top = lines.findIndex(line => line.trim() !== "");
    const header = HEADER.exec(lines[top] ?? "");
    if (!header) return measure(linesOf(text), "", [], "", 1);
    if (header[1] !== "" && Number(header[1]) !== VERSION)
        throw new Mistake(`this page is of version ${header[1]}, and this nfox knows version ${VERSION}`, top + 1);

    const start = lines.slice(0, top + 1).join("\n").length + 1;
    const end = text.indexOf("*/", start);
    if (end < 0) throw new Mistake("no */ closes the drawing", Math.min(top + 2, lines.length));
    const rest = text.slice(end + 2);
    const closing = /^[ \t]*\*\/[ \t]*$/m.exec(rest);
    const comment = rest.indexOf("/*");
    if (closing && (comment < 0 || closing.index < comment))
        throw new Mistake("a */ in the drawing closes it: write it *∕, with the character U+2215", countLines(text.slice(0, end)));

    const drawing = linesOf(text.slice(start, end)).map(line => line.replaceAll("*∕", "*/"));
    const { code, maps, places } = splitMaps(rest, countLines(text.slice(0, end)));
    return measure(drawing, code, maps, text, top + 2, places);
}

/**
 * Takes the maps out of what follows the drawing (F19, F25).
 * @param {string} rest
 * @param {number} firstLine The line of the file where `rest` starts.
 */
function splitMaps(rest, firstLine) {
    /** @type {ColourMap[]} */
    const maps = [];
    /** @type {number[]} */
    const places = [];
    let code = "";
    let at = rest.startsWith("\n") ? 1 : 0;
    let lineStart = at;
    // What directly follows the end of the drawing on its line is not the start of a line.
    let whole = at === 1;
    while (lineStart < rest.length) {
        const lineEnd = rest.indexOf("\n", lineStart);
        const line = rest.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
        const map = whole && lineEnd >= 0 ? MAP.exec(line) : null;
        whole = true;
        if (map) {
            const number = firstLine + countLines(rest.slice(0, lineStart)) - 1;
            const end = rest.indexOf("*/", lineEnd);
            if (end < 0) throw new Mistake(`no */ closes the map of ${map[1]}`, number);
            maps.push({ kind: map[1] === "ink" ? "ink" : "paper", lines: linesOf(rest.slice(lineEnd + 1, Math.max(end, lineEnd + 1))) });
            places.push(number + 1);
            code += rest.slice(at, lineStart);
            at = end + 2;
            if (rest[at] === "\n") at++;
            else whole = false;
            lineStart = at;
        } else {
            if (lineEnd < 0) break;
            lineStart = lineEnd + 1;
        }
    }
    return { code: code + rest.slice(at), maps, places };
}

/**
 * Sizes a page and reads its maps.
 * @param {string[]} drawing
 * @param {string} code
 * @param {ColourMap[]} maps
 * @param {string} script
 * @param {number} firstLine The line of the file where the drawing starts.
 * @param {number[]} [places] Those where the maps start.
 * @returns {Page}
 */
function measure(drawing, code, maps, script, firstLine, places = []) {
    const rows = Math.max(1, drawing.length);
    if (rows > MAX_LINES) throw new Mistake(`the drawing has ${rows} lines, and ${MAX_LINES} at most are possible`, firstLine + MAX_LINES);
    let columns = MIN_COLUMNS;
    /** @param {number} width @param {number} line */
    const widen = (width, line) => {
        if (width > MAX_COLUMNS) throw new Mistake(`this line has ${width} columns, and ${MAX_COLUMNS} at most are possible`, line);
        columns = Math.max(columns, width);
    };
    const cut = drawing.map(cells);
    cut.forEach((line, y) => {
        widen(line.length, firstLine + y);
    });
    const used = maps.map(({ kind, lines }) => ({ kind, lines: lines.slice(0, rows).map(cells) }));
    used.forEach(({ lines }, i) => {
        lines.forEach((line, y) => {
            widen(line.length, places[i] + y);
        });
    });

    const colours = new Uint8Array(columns * rows).fill(PLAIN);
    used.forEach(({ kind, lines }, i) => {
        lines.forEach((line, y) => {
            for (let x = 0; x < line.length; x++) {
                if (line[x] === " ") continue;
                if (!/[0-9a-f]/i.test(line[x])) throw new Mistake(`"${line[x]}" is not a colour, from 0 to f`, places[i] + y);
                const value = Number.parseInt(line[x], 16);
                const cell = y * columns + x;
                colours[cell] = kind === "ink" ? (colours[cell] & 0xf0) | value : (colours[cell] & 0x0f) | (value << 4);
            }
        });
    });
    const unknown = [...new Set(drawing.join(""))].filter(char => !isKnown(char));
    return { drawing, lines: cut, code, maps, script, columns, rows, colours, unknown };
}

/**
 * The maps of a drawing that was painted (F26): ink then paper, without what is grey on black, nor the empty ones.
 * @param {Uint8Array} colours
 * @param {number} columns
 * @returns {ColourMap[]}
 */
export function mapsOf(colours, columns) {
    /** @param {"ink" | "paper"} kind @returns {ColourMap} */
    const map = kind => {
        const lines = [];
        for (let start = 0; start < colours.length; start += columns) {
            const values = Array.from(colours.subarray(start, start + columns), colour => (kind === "ink" ? colour & 15 : colour >> 4));
            const blank = kind === "ink" ? PLAIN : 0;
            lines.push(
                values
                    .map(value => (value === blank ? " " : value.toString(16)))
                    .join("")
                    .trimEnd(),
            );
        }
        while (lines.at(-1) === "") lines.pop();
        return { kind, lines };
    };
    return [map("ink"), map("paper")].filter(({ lines }) => lines.length > 0);
}

/**
 * Writes a page (F26).
 * @param {Pick<Page, "drawing" | "code" | "maps">} page
 */
export function writePage({ drawing, code, maps }) {
    const lines = [`/* nfox ${VERSION}`, ...drawing.map(line => line.replaceAll("*/", "*∕")), "*/", ""];
    // A line of the code that would open a map gets a space, and stays code (F25).
    let text = lines.join("\n") + code.replace(/^\/\* (?:ink|paper)$/gm, "$& ");
    if (!text.endsWith("\n")) text += "\n";
    for (const map of maps) text += [`/* ${map.kind}`, ...map.lines, "*/", ""].join("\n");
    return text;
}
