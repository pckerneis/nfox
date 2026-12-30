// The file of a page (spec/format.md).
import assert from "node:assert/strict";
import test from "node:test";
import { mapsOf, readPage, writePage } from "../src/engine/page.js";
import { lines, open } from "./play.js";

/** @param {string} text */
const mistake = text => {
    try {
        readPage(text);
    } catch (error) {
        return /** @type {import("../src/engine/mistake.js").Mistake} */ (error);
    }
    throw new Error("no mistake");
};

const EXAMPLE = `/* nfox 1
author: fox
description: a door to the night.
  Touch it, and it opens.
*/
/* drawing
 ▄▄  fox
 ██  [ go ]
*/
touch("[ go ]", "/night")

/* ink
 66  eee
 cc
*/
/* paper
     111
*/
`;

test("F1: a byte order mark and carriage returns are ignored", () => {
    const page = readPage(`\ufeff${EXAMPLE.replaceAll("\n", "\r\n")}`);
    assert.deepEqual(page, readPage(EXAMPLE));
});

test("F2: a page is a header, a drawing, code and maps", () => {
    const page = readPage(EXAMPLE);
    assert.deepEqual(page.header, ["author: fox", "description: a door to the night.", "  Touch it, and it opens."]);
    assert.deepEqual(page.drawing, [" ▄▄  fox", " ██  [ go ]"]);
    assert.equal(page.code, 'touch("[ go ]", "/night")\n\n');
    assert.deepEqual(page.maps, [
        { kind: "ink", lines: [" 66  eee", " cc"] },
        { kind: "paper", lines: ["     111"] },
    ]);
    assert.equal(page.script, EXAMPLE);
});

test("F3: a mistake has the line of the file", () => {
    const { mistake: told } = open("/* nfox */\n/* drawing\nab\ncd\n*/\n\nfoo()");
    assert.equal(told?.line, 7);
});

test("F4: a text without a first line of nfox is all drawing, and does not run", () => {
    const text = "hello */ /* ink\n\nthrow 1\n";
    const page = readPage(text);
    assert.deepEqual(page.drawing, ["hello */ /* ink", "", "throw 1"]);
    assert.deepEqual([page.code, page.maps, page.script], ["", [], ""]);
    assert.deepEqual(readPage("").drawing, []);
    assert.deepEqual(readPage(writePage(page)).drawing, page.drawing);
});

test("F5: the first line is /* nfox 1, with more or fewer spaces, after blank lines", () => {
    for (const first of ["/* nfox 1 */", "/*nfox1*/", "  /*   nfox   1  \n*/", "\n  \n/* nfox 1\n*/", "/* nfox 1 */ let a"])
        assert.deepEqual(readPage(`${first}\n/* drawing\nab\n*/`).drawing, ["ab"], first);
    for (const first of ["/* NFOX 1 */", "/* nfox 1 x", "x /* nfox 1 */"]) assert.equal(readPage(`${first}\nab\n*/`).drawing[0], first);
});

test("F7: without a number, the version is 1, and nfox writes the number", () => {
    assert.equal(writePage(readPage("/* nfox\n*/\n/* drawing\nab\n*/\n")), "/* nfox 1 */\n/* drawing\nab\n*/\n");
});

test("F8: a version that nfox does not know is a mistake, with its line", () => {
    assert.equal(mistake("\n/* nfox 2\nanything\n*/").line, 2);
});

test("F32: a line of the header is a field, or goes on with the one above", () => {
    const text = "/* nfox 1\nAuthor : fox\ndescription: a door:\n  to the night\n\nyear: 2025\nyear: 2026 */ let a";
    const page = readPage(text);
    assert.deepEqual(page.about, { author: "fox", description: "a door:\nto the night", year: "2026" });
    assert.equal(page.code, " let a");
    const long = "/* nfox 1\ndescription:\n  one: 1\n\n\ttwo\n\nauthor: fox\n*/\n/* drawing\n*/\n";
    assert.deepEqual(readPage(long).about, { description: "one: 1\n\ntwo", author: "fox" });
    assert.equal(writePage(readPage(long)), long);
    assert.deepEqual(readPage("/* nfox 1\n\n*/").about, {});
});

test("F33: another line in the header is a mistake, with its line", () => {
    assert.equal(mistake("/* nfox 1\nauthor: fox\nhello\n*/").line, 3);
    assert.equal(mistake("/* nfox 1\n  hello\n*/").line, 2);
    assert.equal(mistake("/* nfox 1\nauthor: fox\n/* drawing\na\n*/").line, 3);
    assert.equal(mistake("\n/* nfox 1\nauthor: fox").line, 2);
});

test("F34, F35: nfox keeps the header as it is, with the names that it does not know", () => {
    const text = "/* nfox 1\nGroup: night\n\nauthor:   fox\n  and co\n*/\n/* drawing\na\n*/\n";
    assert.equal(writePage(readPage(text)), text);
});

test("F9: the drawing starts with a line that is exactly /* drawing", () => {
    for (const line of [" /* drawing", "/* drawing ", "/* Drawing", "/*drawing", "let a /* drawing"])
        assert.deepEqual(readPage(`/* nfox 1 */\n${line}\na\n*/`).drawing, [], line);
});

test("F37: the drawing is anywhere after the header, and stays there", () => {
    const text = "/* nfox 1 */\nlet a = 1\n/* drawing\n#\n*/\nshow('#', a)\n/* ink\n4\n*/\n";
    const page = readPage(text);
    assert.deepEqual([page.before, page.drawing, page.code], ["let a = 1\n", ["#"], "show('#', a)\n"]);
    assert.equal(writePage(page), text);
    assert.equal(lines(open(text))[0], "1");
    const last = "/* nfox 1 */\nshow('#', 2)\n/* ink\n4\n*/\n/* drawing\n#\n*/";
    assert.equal(lines(open(last))[0], "2");
    assert.equal(readPage(last).colours[0], 4);
    assert.equal(mistake("/* nfox 1 */\nlet a\n/* drawing\na\nb */ c\n*/").line, 5);
    assert.equal(mistake(`/* nfox 1 */\nlet a\n/* drawing\n${"a".repeat(201)}\n*/`).line, 4);
});

test("F38: a page has one drawing, or an empty one", () => {
    const page = readPage("/* nfox 1 */\nlet a\n");
    assert.deepEqual([page.drawing, page.columns, page.rows], [[], 40, 1]);
    assert.equal(writePage(page), "/* nfox 1 */\n/* drawing\n*/\nlet a\n");
    assert.equal(mistake("/* nfox 1 */\n/* drawing\n*/\n/* drawing\na\n*/").line, 4);
});

test("F9: the drawing goes up to */, with what is before it on its line", () => {
    const page = readPage("/* nfox 1 */\n/* drawing\nab\ncd*/let a\nlet b");
    assert.deepEqual(page.drawing, ["ab", "cd"]);
    assert.equal(page.code, "let a\nlet b");
});

test("F10: a backslash is a backslash", () => {
    assert.deepEqual(readPage("/* nfox 1 */\n/* drawing\n\\n\\\\\n*/").drawing, ["\\n\\\\"]);
});

test("F11: */ in the drawing is written with U+2215", () => {
    const page = readPage("/* nfox 1 */\n/* drawing\n/*∕ ∕\n*/");
    assert.deepEqual(page.drawing, ["/*/ ∕"]);
    assert.equal(writePage(page), "/* nfox 1 */\n/* drawing\n/*∕ ∕\n*/\n");
    assert.equal(lines(open("/* nfox 1 */\n/* drawing\n a*∕b\n*/\nshow('*/', 12)"))[0], " a12b");
});

test("F12: a */ typed in the drawing, or none at all, is a mistake with its line", () => {
    assert.equal(mistake("/* nfox 1 */\n/* drawing\na\nb */ c\nd\n*/\nlet a").line, 4);
    assert.equal(mistake("/* nfox 1 */\n/* drawing\na\nb").line, 2);
    assert.equal(readPage("/* nfox 1 */\n/* drawing\na\n*/\n/* a comment\n*/").code, "/* a comment\n*/");
});

test("F14: a character that nfox does not have takes one cell, shows as ?, and is named", () => {
    const text = "/* nfox 1 */\n/* drawing\na\t🦊漢b\n*/\nshow('b', drawing[0].indexOf('b'))";
    assert.deepEqual(readPage(text).unknown, ["\t", "🦊", "漢"]);
    assert.equal(lines(open(text))[0], "a???4");
});

test("F15: a page has the width of its longest line, 40 columns and one line at least", () => {
    assert.deepEqual([readPage("").columns, readPage("").rows], [40, 1]);
    assert.equal(readPage(`/* nfox 1 */\n/* drawing\n${"a".repeat(50)}\n*/`).columns, 50);
    assert.equal(readPage(`/* nfox 1 */\n/* drawing\na\n*/\n/* ink\n${"1".repeat(60)}\n*/`).columns, 60);
});

test("F16: a drawing has 200 columns and 1000 lines at most", () => {
    const wide = "a".repeat(200);
    assert.equal(readPage(`/* nfox 1 */\n/* drawing\n${wide}\n*/`).columns, 200);
    assert.equal(mistake(`/* nfox 1 */\n/* drawing\n\n${wide}a\n*/`).line, 4);
    const high = "a\n".repeat(1000);
    assert.equal(readPage(`/* nfox 1 */\n/* drawing\n${high}*/`).rows, 1000);
    assert.match(mistake(`/* nfox 1 */\n/* drawing\n${high}a\n*/`).message, /1001 lines/);
});

test("F17: the code is what follows the drawing, without the maps", () => {
    const page = readPage("/* nfox 1 */\n/* drawing\na\n*/\nlet a\n/* ink\n1\n*/\nlet b\n");
    assert.equal(page.code, "let a\nlet b\n");
});

test("F18: the code is strict only when it says so", () => {
    assert.equal(open("/* nfox 1 */\n/* drawing\na\n*/\nx = 1").mistake, null);
    assert.equal(open('/* nfox 1 */\n/* drawing\na\n*/\n"use strict"\nx = 1').mistake?.line, 6);
});

test("F19: a map starts with a line that is exactly /* ink or /* paper", () => {
    for (const line of [" /* ink", "/* ink ", "/* Ink", "/*ink", "let a /* ink"])
        assert.deepEqual(readPage(`/* nfox 1 */\n/* drawing\na\n*/\n${line}\n1\n*/`).maps, [], line);
    assert.deepEqual(readPage("/* nfox 1 */\n/* drawing\na\n*/\n/* ink\n1*/ let a").maps, [{ kind: "ink", lines: ["1"] }]);
    assert.equal(mistake("/* nfox 1 */\n/* drawing\na\n*/\nlet a\n/* ink\n1").line, 6);
});

test("F20: a map has one digit per cell, in either case", () => {
    const { colours, columns } = readPage("/* nfox 1 */\n/* drawing\nab\ncd\n*/\n/* ink\n0F\na\n*/\n/* paper\n 1\n*/");
    assert.deepEqual([...colours.subarray(0, 2)], [0, 15 + 16]);
    assert.equal(colours[columns], 10);
});

test("F21: a blank is grey on black", () => {
    assert.deepEqual([...readPage("/* nfox 1 */\n/* drawing\nabc\n*/\n/* ink\n 1\n*/").colours.subarray(0, 3)], [7, 1, 7]);
});

test("F22: another character in a map is a mistake, with its line", () => {
    assert.equal(mistake("/* nfox 1 */\n/* drawing\na\nb\n*/\nlet a\n/* paper\n1\ng\n*/").line, 9);
});

test("F23: when a map comes twice, the last digit given to a cell wins", () => {
    const { colours } = readPage("/* nfox 1 */\n/* drawing\nabc\n*/\n/* ink\n12\n*/\n/* ink\n 34\n*/");
    assert.deepEqual([...colours.subarray(0, 3)], [1, 3, 4]);
});

test("F24: lines of a map below the drawing are ignored", () => {
    assert.equal(readPage("/* nfox 1 */\n/* drawing\na\n*/\n/* ink\n1\nzz\n*/").colours[0], 1);
});

test("F25: a map is found inside a string, and code that has its first line gets a space", () => {
    assert.equal(readPage("/* nfox 1 */\n/* drawing\na\n*/\nlet a = `\n/* ink\n1\n*/\n`").maps.length, 1);
    const text = writePage({ header: [], before: "`\n/* drawing\n`", drawing: ["a"], code: "let a = `\n/* ink\n1\n`", maps: [] });
    assert.match(text, /^\/\* ink $/m);
    assert.deepEqual([readPage(text).drawing, readPage(text).maps], [["a"], []]);
});

test("F26: nfox writes the header, the drawing, the code, then the maps as they were", () => {
    const page = readPage("\n/*nfox*/\r\n/* drawing\na*/let a\n/* paper\n  \n*/\nlet b\n/* ink\n1\n*/");
    assert.equal(writePage(page), "/* nfox 1 */\n/* drawing\na\n*/\nlet a\nlet b\n/* paper\n  \n*/\n/* ink\n1\n*/\n");
    const colours = Uint8Array.from([7, 1, 7, 7, 7, 0x2e]);
    assert.deepEqual(mapsOf(colours, 3), [
        { kind: "ink", lines: [" 1", "  e"] },
        { kind: "paper", lines: ["", "  2"] },
    ]);
    assert.deepEqual(mapsOf(Uint8Array.from([7, 7]), 2), []);
});

test("F27: what nfox wrote is written again the same", () => {
    const texts = [
        EXAMPLE,
        "",
        "just a drawing\n\n",
        "/* nfox 1 */\n/* drawing\n*/",
        "/* nfox 1 */\n/* drawing\n\n*/",
        "/* nfox\n\n */let a\n/* drawing\n*∕*∕ \n  */ let a\n\n\n/* ink\n*/x\n/* paper\n1*/\n\n",
        "/* nfox 1 */\n/* drawing\na\n*/\n/* ink\n1\n*//* ink\n2\n*/\nlet a",
        "/* nfox 1\na: b  */x\n/* ink\n1\n*/y\n/* drawing\na*/z",
        "/* nfox 1 *//* drawing\na\n*/",
        "x /* ink\n/* ink\n1\n*/",
    ];
    for (const text of texts) {
        const once = writePage(readPage(text));
        assert.equal(writePage(readPage(once)), once, text);
        assert.deepEqual(readPage(once).drawing, readPage(text).drawing);
    }
});
