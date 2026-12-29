// Characters and colours (spec/screen.md).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CHARS, codeOf, toCharacters } from "../src/engine/characters.js";
import { toByte, VGA } from "../src/engine/colours.js";

const screen = readFileSync(new URL("../spec/screen.md", import.meta.url), "utf8");

test("C2: the characters are those of the table", () => {
    const rows = screen.split("\n").filter(line => /^[0-9a-f]0    /.test(line));
    assert.equal(CHARS.length, 256);
    rows.forEach((row, y) => {
        for (let x = 0; x < 16; x++) assert.equal(CHARS[16 * y + x], [...row][6 + 2 * x] ?? " ");
    });
});

test("C3: codes 0, 32 and 255 are the space, and what is not in the table is ?", () => {
    assert.deepEqual([CHARS[0], CHARS[32], CHARS[255], codeOf(" ")], [" ", " ", " ", 32]);
    assert.equal(codeOf("漢"), 63);
    for (const [char, code] of Object.entries({ µ: 0xe6, ß: 0xe1, Ω: 0xea, "∙": 0xf9, "·": 0xfa, "•": 7, "■": 0xfe }))
        assert.equal(codeOf(char), code);
});

test("C5: what is typed or pasted becomes characters of nfox", () => {
    for (const [from, to] of [
        ["“a” ‘b’", "\"a\" 'b'"],
        ["1–2−3", "1-2-3"],
        ["×œŒ", "xoeOE"],
        ["\u03bcβ", "µß"],
        ["●▪▶◀", "•■►◄"],
        ["╭╮╰╯━┃┏┓┗┛┣┫┳┻╋", "┌┐└┘─│┌┐└┘├┤┬┴┼"],
        ["À…", "A..."],
        ["e\u0301", "é"],
        ["a\u0000\u200b\u0007b\u00ad", "ab"],
        ["a\u00a0b", "a b"],
        ["漢🦊", "??"],
        ["░é♥\n\t", "░é♥\n\t"],
    ])
        assert.equal(toCharacters(from), to);
    assert.deepEqual([toCharacters("—"), toCharacters("—", true)], ["-", "--"]);
});

test("C7: the sixteen colours are those of the table", () => {
    const rows = [...screen.matchAll(/^\| (\d+) \| [a-z ]+ \| (\d+), (\d+), (\d+) \|$/gm)].map(([, ...parts]) => parts.map(Number));
    assert.deepEqual(
        VGA,
        rows.map(([, ...colour]) => colour),
    );
});

test("C8: a colour goes from 0 to 255 on a screen of 8 bits", () => {
    assert.deepEqual([0, 21, 42, 63].map(toByte), [0, 85, 170, 255]);
});
