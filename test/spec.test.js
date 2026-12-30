// The files of spec/ hold together: numbers, links, examples and tables.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { Script } from "node:vm";

const folder = new URL("../spec/", import.meta.url);
/** @param {string} name */
const read = name => readFileSync(new URL(name, folder), "utf8");
const names = readdirSync(folder, { recursive: true, encoding: "utf8" })
    .map(name => name.replaceAll("\\", "/"))
    .filter(name => name.endsWith(".md"));
const rules = names.flatMap(name => [...read(name).matchAll(/^- \*\*([A-Z]\d+)\*\* /gm)].map(([, rule]) => ({ name, rule })));

test("a rule has a number of its own, in the file that its letter says", () => {
    /** @type {Map<string, string>} */
    const files = new Map();
    for (const [, name, letters] of read("platform.md").matchAll(/^\| \[?`([\w/]+\.md)`.*? \| ([A-Z, ]+) \|/gm))
        for (const letter of letters.split(", ")) files.set(letter, name);
    // A draft has no rules yet, and is not in the table.
    const listed = names.filter(name => !name.startsWith("proposal/") || rules.some(rule => rule.name === name));
    assert.deepEqual([...new Set(files.values())].sort(), listed.sort());
    assert.equal(new Set(rules.map(({ rule }) => rule)).size, rules.length);
    for (const { name, rule } of rules) assert.equal(name, files.get(rule[0]), rule);
});

test("a rule that is named exists", () => {
    const known = new Set(rules.map(({ rule }) => rule));
    for (const name of names) {
        // Examples and tables of characters are not text that names rules.
        const text = read(name)
            .replace(/```[\s\S]*?```/g, "")
            .replace(/`[^`\n]*`/g, "");
        for (const [rule] of text.matchAll(/\b[A-Z]\d+\b/g)) assert.ok(known.has(rule), `${rule}, in ${name}`);
    }
});

test("a link leads to a file", () => {
    for (const name of names)
        for (const [, to] of read(name).matchAll(/\]\(([^)#:]+)\)/g))
            assert.ok(existsSync(new URL(to, new URL(name, folder))), `${to}, in ${name}`);
});

test("F3: the examples are valid scripts", () => {
    const examples = names.flatMap(name => [...read(name).matchAll(/```js\n([\s\S]*?)```/g)].map(([, code]) => ({ name, code })));
    assert.ok(examples.length > 0);
    for (const { name, code } of examples) assert.doesNotThrow(() => new Script(code), `${name}: ${code}`);
});

test("C2: the table has 256 characters, that differ except the three spaces", () => {
    const lines = read("screen.md")
        .split("\n")
        .filter(line => /^[0-9a-f]0    /.test(line));
    const all = lines.flatMap(line => Array.from({ length: 16 }, (_, i) => [...line][6 + 2 * i] ?? " "));
    assert.equal(all.length, 256);
    assert.deepEqual(
        all.flatMap((c, i) => (c === " " ? [i] : [])),
        [0, 32, 255],
    );
    assert.equal(new Set(all).size, 254);
});

test("C4: the font has 16 bytes for each of the 256 characters, in order", () => {
    const lines = read("font.hex").trimEnd().split("\n");
    assert.equal(lines.length, 256);
    lines.forEach((line, i) => {
        assert.match(line, /^[0-9a-f]{2}:?( ?[0-9a-f]{2}){16}$/i);
        assert.equal(parseInt(line, 16), i);
    });
});

test("QuickJS is the one that was chosen, byte for byte", () => {
    const bytes = readFileSync(new URL("../vendor/quickjs/quickjs.wasm", import.meta.url));
    assert.equal(createHash("sha256").update(bytes).digest("hex"), "105c3bed22d457e43e3d1c3c1c6959fda62a8fe06f0fc8a985303c3a2be72232");
});

test("T1, E1: the engine and the shell use nothing of Node nor of the browser", () => {
    const source = new URL("../src/", import.meta.url);
    for (const name of ["engine", "shell"].flatMap(part => readdirSync(new URL(part, source)).map(file => `${part}/${file}`))) {
        const text = readFileSync(new URL(name, source), "utf8");
        for (const [, from] of text.matchAll(/^import .* from "(.*)";$/gm))
            assert.match(from, name.startsWith("shell") ? /^\.\/\w+\.js$|^\.\.\/engine\/\w+\.js$/ : /^\.\/\w+\.js$/, name);
        assert.doesNotMatch(text.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ""), /\b(?:process|Buffer|document|window)\b[.[]/, name);
    }
});
