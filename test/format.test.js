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

test("F2: a page is a drawing, code and maps", () => {
    const page = readPage(EXAMPLE);
    assert.deepEqual(page.drawing, [" ▄▄  fox", " ██  [ go ]"]);
    assert.equal(page.code, 'touch("[ go ]", "/night")\n\n');
    assert.deepEqual(page.maps, [
        { kind: "ink", lines: [" 66  eee", " cc"] },
        { kind: "paper", lines: ["     111"] },
    ]);
    assert.equal(page.script, EXAMPLE);
});

test("F3: a mistake has the line of the file", () => {
    const { mistake: told } = open("/* nfox\nab\ncd\n*/\n\nfoo()");
    assert.equal(told?.line, 6);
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
    for (const first of ["/* nfox 1", "/*nfox1", "  /*   nfox   1  ", "\n  \n/* nfox 1"])
        assert.deepEqual(readPage(`${first}\nab\n*/`).drawing, ["ab"], first);
    for (const first of ["/* NFOX 1", "/* nfox 1 x", "/* nfox 1 */", "x /* nfox 1"])
        assert.equal(readPage(`${first}\nab\n*/`).drawing[0], first);
});

test("F7: without a number, the version is 1, and nfox writes the number", () => {
    assert.equal(writePage(readPage("/* nfox\nab\n*/\n")), "/* nfox 1\nab\n*/\n");
});

test("F8: a version that nfox does not know is a mistake, with its line", () => {
    assert.equal(mistake("\n/* nfox 2\na\n*/").line, 2);
});

test("F9: the drawing goes up to */, with what is before it on its line", () => {
    const page = readPage("/* nfox 1\nab\ncd*/let a\nlet b");
    assert.deepEqual(page.drawing, ["ab", "cd"]);
    assert.equal(page.code, "let a\nlet b");
});

test("F10: a backslash is a backslash", () => {
    assert.deepEqual(readPage("/* nfox 1\n\\n\\\\\n*/").drawing, ["\\n\\\\"]);
});

test("F11: */ in the drawing is written with U+2215", () => {
    const page = readPage("/* nfox 1\n/*∕ ∕\n*/");
    assert.deepEqual(page.drawing, ["/*/ ∕"]);
    assert.equal(writePage(page), "/* nfox 1\n/*∕ ∕\n*/\n");
    assert.equal(lines(open("/* nfox 1\n a*∕b\n*/\nshow('*/', 12)"))[0], " a12b");
});

test("F12: a */ typed in the drawing, or none at all, is a mistake with its line", () => {
    assert.equal(mistake("/* nfox 1\na\nb */ c\nd\n*/\nlet a").line, 3);
    assert.equal(mistake("/* nfox 1\na\nb").line, 2);
    assert.equal(readPage("/* nfox 1\na\n*/\n/* a comment\n*/").code, "/* a comment\n*/");
});

test("F14: a character that nfox does not have takes one cell, shows as ?, and is named", () => {
    const text = "/* nfox 1\na\t🦊漢b\n*/\nshow('b', drawing[0].indexOf('b'))";
    assert.deepEqual(readPage(text).unknown, ["\t", "🦊", "漢"]);
    assert.equal(lines(open(text))[0], "a???4");
});

test("F15: a page has the width of its longest line, 40 columns and one line at least", () => {
    assert.deepEqual([readPage("").columns, readPage("").rows], [40, 1]);
    assert.equal(readPage(`/* nfox 1\n${"a".repeat(50)}\n*/`).columns, 50);
    assert.equal(readPage(`/* nfox 1\na\n*/\n/* ink\n${"1".repeat(60)}\n*/`).columns, 60);
});

test("F16: a drawing has 200 columns and 1000 lines at most", () => {
    const wide = "a".repeat(200);
    assert.equal(readPage(`/* nfox 1\n${wide}\n*/`).columns, 200);
    assert.equal(mistake(`/* nfox 1\n\n${wide}a\n*/`).line, 3);
    const high = "a\n".repeat(1000);
    assert.equal(readPage(`/* nfox 1\n${high}*/`).rows, 1000);
    assert.match(mistake(`/* nfox 1\n${high}a\n*/`).message, /1001 lines/);
});

test("F17: the code is what follows the drawing, without the maps", () => {
    const page = readPage("/* nfox 1\na\n*/\nlet a\n/* ink\n1\n*/\nlet b\n");
    assert.equal(page.code, "let a\nlet b\n");
});

test("F18: the code is strict only when it says so", () => {
    assert.equal(open("/* nfox 1\na\n*/\nx = 1").mistake, null);
    assert.equal(open('/* nfox 1\na\n*/\n"use strict"\nx = 1').mistake?.line, 5);
});

test("F19: a map starts with a line that is exactly /* ink or /* paper", () => {
    for (const line of [" /* ink", "/* ink ", "/* Ink", "/*ink", "let a /* ink"])
        assert.deepEqual(readPage(`/* nfox 1\na\n*/\n${line}\n1\n*/`).maps, [], line);
    assert.deepEqual(readPage("/* nfox 1\na\n*/\n/* ink\n1*/ let a").maps, [{ kind: "ink", lines: ["1"] }]);
    assert.equal(mistake("/* nfox 1\na\n*/\nlet a\n/* ink\n1").line, 5);
});

test("F20: a map has one digit per cell, in either case", () => {
    const { colours, columns } = readPage("/* nfox 1\nab\ncd\n*/\n/* ink\n0F\na\n*/\n/* paper\n 1\n*/");
    assert.deepEqual([...colours.subarray(0, 2)], [0, 15 + 16]);
    assert.equal(colours[columns], 10);
});

test("F21: a blank is grey on black", () => {
    assert.deepEqual([...readPage("/* nfox 1\nabc\n*/\n/* ink\n 1\n*/").colours.subarray(0, 3)], [7, 1, 7]);
});

test("F22: another character in a map is a mistake, with its line", () => {
    assert.equal(mistake("/* nfox 1\na\nb\n*/\nlet a\n/* paper\n1\ng\n*/").line, 8);
});

test("F23: when a map comes twice, the last digit given to a cell wins", () => {
    const { colours } = readPage("/* nfox 1\nabc\n*/\n/* ink\n12\n*/\n/* ink\n 34\n*/");
    assert.deepEqual([...colours.subarray(0, 3)], [1, 3, 4]);
});

test("F24: lines of a map below the drawing are ignored", () => {
    assert.equal(readPage("/* nfox 1\na\n*/\n/* ink\n1\nzz\n*/").colours[0], 1);
});

test("F25: a map is found inside a string, and code that has its first line gets a space", () => {
    assert.equal(readPage("/* nfox 1\na\n*/\nlet a = `\n/* ink\n1\n*/\n`").maps.length, 1);
    const text = writePage({ drawing: ["a"], code: "let a = `\n/* ink\n1\n`", maps: [] });
    assert.match(text, /^\/\* ink $/m);
    assert.deepEqual(readPage(text).maps, []);
});

test("F26: nfox writes the drawing, the code, then the maps as they were", () => {
    const page = readPage("\n/*nfox\r\na*/let a\n/* paper\n  \n*/\nlet b\n/* ink\n1\n*/");
    assert.equal(writePage(page), "/* nfox 1\na\n*/\nlet a\nlet b\n/* paper\n  \n*/\n/* ink\n1\n*/\n");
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
        "/* nfox 1\n*/",
        "/* nfox 1\n\n*/",
        "/* nfox\n*∕*∕ \n  */ let a\n\n\n/* ink\n*/x\n/* paper\n1*/\n\n",
        "/* nfox 1\na\n*/\n/* ink\n1\n*//* ink\n2\n*/\nlet a",
        "x /* ink\n/* ink\n1\n*/",
    ];
    for (const text of texts) {
        const once = writePage(readPage(text));
        assert.equal(writePage(readPage(once)), once, text);
        assert.deepEqual(readPage(once).drawing, readPage(text).drawing);
    }
});
