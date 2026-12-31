// What the code of a page can do (spec/api.md).
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { CHARS } from "../src/engine/characters.js";
import { colours, DATE, kept, lines, open, play, value } from "./play.js";

const api = readFileSync(new URL("../spec/api.md", import.meta.url), "utf8");

/** The mistake of a page, once it has made a picture. @param {string} code @param {string} [drawing] */
const mistake = (code, drawing = "###") => {
    const engine = play(drawing, code);
    engine.picture(0);
    return engine.mistake;
};
/** @param {string} code @param {string} [drawing] */
const isRefused = (code, drawing) => assert.ok(mistake(code, drawing), code);
/** @param {string} code @param {string} [drawing] */
const isAccepted = (code, drawing) => assert.equal(mistake(code, drawing)?.message, undefined, code);

test("the idea: the first example counts", () => {
    const engine = open(/```js\n([\s\S]*?)```/.exec(api)?.[1] ?? "");
    assert.equal(lines(engine)[0], " score:  41   [ +1 ]");
    assert.deepEqual(colours(engine, 12).slice(8), [14, 14, 14, 7]);
    engine.touch(14, 0);
    assert.equal(lines(engine)[0], " score:  42   [ +1 ]");
});

test("the examples of the specs that are whole pages run", () => {
    const folder = new URL("../spec/", import.meta.url);
    const pages = readdirSync(folder, { recursive: true, encoding: "utf8" })
        .filter(name => name.endsWith(".md"))
        .flatMap(name => [...readFileSync(new URL(name, folder), "utf8").matchAll(/```js\n(\/\* nfox[\s\S]*?)```/g)]);
    assert.ok(pages.length >= 3);
    for (const [, text] of pages) {
        const engine = open(text);
        for (const t of [0, 100, 9000]) engine.picture(t);
        assert.equal(engine.mistake, null);
    }
});

test("N66: the names have the form that the table says", () => {
    const code = "[show, ink, touch, drag, every, cursor.type, file.open, file.save, keyboard.open].every(f => typeof f === 'function')";
    assert.equal(value(`return ${code}`), true);
    assert.equal(value("return [file.onOpen, file.text, keyboard.field, cursor.speed]").join(), ",,,14400");
});

test("N1: a page finds the names of the table, those of JavaScript, and no other", () => {
    const table = api.slice(api.indexOf("## All the names"), api.indexOf("- **N1**"));
    const names = [...table.matchAll(/^\| (`.*?) \|/gm)].flatMap(([, cell]) => [...cell.matchAll(/`(\w+)`/g)].map(([, name]) => name));
    assert.equal(names.length, 16);
    const all = `[${names.map(name => `typeof ${name}`)}]`;
    assert.deepEqual(value(`return ${all}.filter(type => type === "undefined")`), ["undefined"], "only audio waits for the page");
    assert.deepEqual(value("return Object.getOwnPropertyNames(Object.getPrototypeOf(globalThis)).sort()"), names.sort());
});

test("N2: a page can declare a name for itself, but not replace it", () => {
    for (const word of ["const", "let", "var"]) assert.equal(lines(play("###", `${word} chars = "me"; show("###", chars)`))[0], "me");
    assert.equal(lines(play("###", 'function ink() { return "me" }; show("###", ink())'))[0], "me");
    for (const code of [
        "ink = 3",
        'ink["###"] = 14',
        "query.key = 1",
        'drawing[0] = "x"',
        "chars = 1",
        "button.a = true",
        "file.text = 'a'",
        "keyboard.field = {}",
        "cursor.x = 1",
        "palette = []",
        "delete drawing[0]",
        "Object.defineProperty(query, 'a', { value: 1 })",
    ])
        isRefused(`\n${code}`);
    assert.match(mistake("ink = 3")?.message ?? "", /write ink\(/);
    assert.equal(mistake("\nink = 3")?.line, 6);
    isAccepted('drawing[0][1] = "x"');
    isAccepted("audio = t => t; memory = {}; memory.a = 1; palette[1] = [1, 2, 3]; cursor.speed = 300; file.onOpen = () => {}");
});

test("N3: t counts 8000 a second, and never goes back", () => {
    const engine = play("#####", 'show("#####", t => t)');
    assert.equal(lines(engine, 8000)[0], " 8000");
    assert.equal(lines(engine, 10)[0], " 8000");
});

test("N4: the code runs once, and again at the same t when it is edited", () => {
    const engine = play("####", 'let n = 0; n++; show("####", t => t + "/" + n)');
    lines(engine, 5);
    assert.equal(lines(engine, 6)[0], "6/1");
    assert.equal(lines(play("#####", 'show("#####", t => t)', { t: 900 }))[0], "  900");
});

test("N5: a picture runs every, show, ink, palette, in the order of the drawing", () => {
    const engine = play(
        "a b\nb",
        `memory.log = []
        const log = text => { memory.log.push(text) }
        palette[3] = t => { log("p3") }
        palette[1] = t => { log("p1") }
        ink("", (t, x, y) => { if (y === 1 && x < 2) log("i" + x) })
        ink("a", () => { log("ia") })
        show("", (t, x, y) => { if (y === 0 && x < 4) log("s" + x) })
        show("b", (t, x, y) => { log("sb" + y) })
        every(8000, () => { log("e") })`,
    );
    engine.picture(0);
    assert.deepEqual(kept(engine).log, ["e", "sb0", "sb1", "s0", "s1", "s3", "ia", "i0", "i1", "p1", "p3"]);
});

test("N7: a function receives the time and the place of its key", () => {
    const engine = play(" ### ###\n ###", 'show("###", (t, x, y) => "" + t + x + y); palette[1] = (...all) => { memory.n = all.length }');
    assert.deepEqual(lines(engine, 7), [" 710 750", " 711"]);
    assert.equal(kept(engine).n, 1);
});

test("N67: the last call counts, and null forgets a key", () => {
    assert.equal(lines(play("###", 'show("###", 1); show("###", 2)'))[0], "  2");
    assert.equal(lines(play("###", 'show("###", 1); show("###", null); show("", "x")'))[0].slice(0, 4), "xxxx");
    assert.equal(lines(play("###", 'show("###", () => null); show("", "x")'))[0].slice(0, 4), "###x");
});

test("N68: what is asked while a picture is made shows in the next one", () => {
    const engine = play("a b", 'show("a", () => { show("b", 5); return 1 })');
    assert.equal(lines(engine)[0], "1 b");
    assert.equal(lines(engine)[0], "1 5");
});

test("N69: a key that is not a text or a wrong value is a mistake, with its line", () => {
    for (const code of [
        "show(3, 1)",
        "show('###')",
        "ink('###', 'red')",
        "touch('###', 3)",
        "touch('###', 'night')",
        "drag('###', '/a')",
        "every('a', () => {})",
        "every(256)",
        "every(256, 3)",
    ]) {
        const told = mistake(`\n${code}`);
        assert.equal(told?.line, 6, code);
    }
});

test("N8: a key is looked for in the drawing of the file, everywhere", () => {
    const engine = play("## ab ##", 'show("##", "ab"); show("ab", "no")');
    assert.equal(lines(engine)[0], "ab no ab");
});

test("N9: from left to right, the longest key wins, for each function", () => {
    const engine = play("aaab", 'show("a", 1); show("aa", 22); show("aab", 333); ink("aaa", 3)');
    assert.equal(lines(engine)[0], "221b");
    assert.deepEqual(colours(engine, 4), [3, 3, 3, 7]);
});

test('N10: "" stands for the cells that no other key covers, one by one', () => {
    const engine = play("ab", 'show("", (t, x, y) => x === 0 ? "x" : null); show("b", ["c", 2]); ink("", (t, x) => x + 1)');
    assert.equal(lines(engine)[0], "xc");
    assert.deepEqual(colours(engine, 3), [1, 2, 3]);
});

test("N11: a key that is not in the drawing does nothing, and is told", () => {
    const engine = play("ab", 'show("zz", 1); touch("ab", "/a"); ink("y", 1)');
    assert.equal(lines(engine)[0], "ab");
    assert.deepEqual(engine.missing(), ["zz", "y"]);
});

test("N12: the examples of show give what they say", () => {
    const examples = [...api.matchAll(/^(show\("###", .*\)) +\/\/ (score: .*)$/gm)];
    assert.equal(examples.length, 6);
    for (const [, code, shown] of examples) assert.equal(lines(play("score: ###", code))[0], shown);
    assert.equal(lines(play("ab", 'show("ab", () => undefined)'))[0], "ab");
});

test("N13: a text goes left, is cut or filled, and false empties", () => {
    assert.equal(lines(play("[####]", 'show("####", "ab")'))[0], "[ab  ]");
    assert.equal(lines(play("[####]", 'show("####", "abcdef")'))[0], "[abcd]");
    assert.equal(lines(play("[####]", 'show("####", false)'))[0], "[    ]");
    assert.equal(lines(play("[####]", 'show("####", true)'))[0], "[true]");
});

test("N14: a number goes right, and leaves the drawing when it is too wide", () => {
    assert.equal(lines(play("[####]", 'show("####", -1.5)'))[0], "[-1.5]");
    assert.equal(lines(play("[####]", 'show("####", 7)'))[0], "[   7]");
    assert.equal(lines(play("[####]", 'show("####", 12345)'))[0], "[####]");
});

test("N15: a list of two gives what is shown and its colour", () => {
    const engine = play("ab c", 'show("ab", ["x", 12]); show("c", [null, 3])');
    assert.equal(lines(engine)[0], "x  c");
    assert.deepEqual(colours(engine, 4), [12, 12, 7, 3]);
    assert.deepEqual(colours(play("a", 'show("a", ["x"])'), 1), [7]);
    isRefused('show("###", ["a", 1, 2])');
});

test("N16: a character that nfox does not have shows as ?", () => {
    assert.equal(lines(play("####", 'show("####", "a漢🦊b")'))[0], "a??b");
});

test("N17: a colour is the ink plus 16 times the paper", () => {
    const engine = play("a", 'ink("a", 14 + 16 * 1)');
    lines(engine);
    assert.deepEqual(colours(engine, 1), [30]);
});

test("N18: a pair, then the ink of a key, then that of the rest, then the maps, then 7", () => {
    const code = `show("a", ["a", 1]); ink("a", 2); ink("b", 3); ink("c", () => null); ink("", (t, x) => x === 3 ? 5 : null)
/* ink
999999
*/`;
    const engine = play("abcdef", code);
    lines(engine);
    assert.deepEqual(colours(engine, 7), [1, 3, 9, 5, 9, 9, 7]);
});

test("N19: a colour out of range is a mistake, and fractions are cut", () => {
    for (const colour of ["256", "-1", "NaN", "'a'", "() => 300", "() => 'a'"]) isRefused(`ink("###", ${colour})`);
    isRefused('show("###", ["a", 256])');
    isRefused('show("###", () => ["a", "b"])');
    const engine = play("a", 'ink("a", 3.9)');
    lines(engine);
    assert.deepEqual(colours(engine, 1), [3]);
});

test("N20: palette changes a colour, and null gives it back", () => {
    const engine = play("a", "palette[6] = [63, 33, 0]; palette[1] = t => [t, 0, 0.9]; palette[2] = [1, 1, 1]; palette[2] = null");
    const { palette } = engine.picture(9);
    assert.deepEqual([...palette.subarray(18, 21)], [63, 33, 0]);
    assert.deepEqual([...palette.subarray(3, 9)], [9, 0, 0, 0, 42, 0]);
});

test("N21: another key or value of palette is a mistake", () => {
    for (const code of [
        "palette[16] = [1, 1, 1]",
        "palette.red = [1, 1, 1]",
        "palette[1] = 3",
        "palette[1] = [1, 2]",
        "palette[1] = [1, 2, 64]",
    ])
        isRefused(code);
    isRefused("palette[1] = () => [0, 0, -1]");
});

test("N22: touch calls its function with the cell touched", () => {
    const engine = play(" [ go ]", 'touch("[ go ]", (t, x, y) => { memory.at = [t, x, y] })');
    engine.picture(50);
    engine.touch(4, 0);
    assert.deepEqual(kept(engine).at, [50, 4, 0]);
});

test("N23: beside, the closest key answers, with the cell where it starts", () => {
    const code = 'for (const key of ["aa", "bb"]) touch(key, (t, x, y) => { memory.at = key + x + y })';
    /** @param {number} x @param {number} y @param {string} [more] */
    const touch = (x, y, more = "") => {
        const engine = play("    aa   bb\n\n  aa", code + more);
        engine.touch(x, y);
        return kept(engine).at;
    };
    assert.equal(touch(1, 0), "aa40");
    assert.equal(touch(0, 0), undefined);
    assert.equal(touch(6, 0), "aa40");
    assert.equal(touch(8, 0), "bb90");
    assert.equal(touch(7, 0), "aa40", "as close: the first of the drawing");
    assert.equal(touch(4, 1), "aa40");
    assert.equal(touch(20, 0), undefined);
    assert.equal(touch(20, 0, '; touch("", (t, x, y) => { memory.at = [x, y] })').join(), "20,0");
});

test("N24: an address opens a page, given or returned", () => {
    const engine = play("a  b      c", 'touch("a", "/night"); touch("b", () => "/me/day?a=1"); touch("c", () => "night")');
    for (const x of [0, 3, 10]) engine.touch(x, 0);
    assert.deepEqual(engine.requests, [
        { kind: "go", address: "/night" },
        { kind: "go", address: "/me/day?a=1" },
    ]);
});

test("N24, P16, Q11: an address that starts with https:// leads out, once it is one", () => {
    const long = `https://fox.example/${"a".repeat(480)}`;
    const engine = play(
        "a  b      c      d      e      f",
        `touch("a", "https://Fox.example/a b"); touch("b", () => "https://fоx.example"); touch("c", () => "http://fox.example")
        touch("d", "https://"); touch("e", "https://bank.example@fox.example/"); touch("f", "${long}x")`,
    );
    for (const x of [0, 3, 10]) engine.touch(x, 0);
    assert.deepEqual(engine.requests.splice(0), [
        { kind: "web", address: "https://fox.example/a%20b" },
        { kind: "web", address: "https://xn--fx-fmc.example/" },
    ]);
    for (const x of [17, 24, 31]) engine.touch(x, 0);
    assert.deepEqual(
        engine.requests.map(({ kind }) => kind),
        ["notice", "notice", "notice"],
    );
    assert.match(play("a", 'touch("a", "http://fox.example")').mistake?.message ?? "", /starts with \/ or https:\/\//);
});

test("N25: drag is called where the finger lands, then in each cell that it goes over", () => {
    const engine = play("a", 'memory.log = []; drag("a", (t, x, y, first) => { memory.log.push([x, y, first]) })\ncursor.screen(40, 9)');
    assert.equal(engine.down(0, 0), true);
    engine.move(3, 1);
    engine.move(3, 1);
    engine.up();
    engine.move(9, 1);
    assert.deepEqual(kept(engine).log, [
        [0, 0, true],
        [1, 0, false],
        [2, 1, false],
        [3, 1, false],
    ]);
});

test("N26: a finger that drag does not take is left to the shell", () => {
    const engine = play("a b", 'drag("a", () => {}); touch("a", "/night")');
    assert.equal(engine.down(2, 0), false);
    assert.equal(engine.down(0, 0), true);
    assert.deepEqual(engine.requests, []);
});

test("N27: every is called at once, then at each multiple of its step", () => {
    const code = "memory.log = []; every(1000.7, t => { memory.log.push(t) }); every(3, null)";
    const engine = play("a", code, { t: 2500 });
    engine.picture(2500);
    assert.deepEqual(kept(engine).log, [2000]);
    engine.picture(4000);
    assert.deepEqual(kept(engine).log, [2000, 3000, 4000]);

    const short = play("a", "memory.n = 0; every(1, () => { memory.n++ })");
    short.picture(640);
    assert.equal(kept(short).n, 11);

    const other = play(
        "a",
        "memory.log = []; every(100, t => { every(100, u => { memory.log.push(u); if (u === 300) every(100, null) }) })",
    );
    other.picture(1000);
    assert.deepEqual(kept(other).log, [100, 200, 300]);
});

test("N28: no step is lost, in the order of time then from the smallest", () => {
    const code = "memory.log = []; for (const n of [300, 100, 150]) every(n, t => { memory.log.push(n + '@' + t) })";
    const once = play("a", code);
    once.picture(300);
    assert.equal(kept(once).log.join(" "), "100@0 150@0 300@0 100@100 150@150 100@200 100@300 150@300 300@300");
    const often = play("a", code);
    for (let t = 0; t <= 300; t += 7) often.picture(t);
    often.picture(300);
    assert.deepEqual(kept(often), kept(once));
});

test("N28: steps that take long wait for the next picture", () => {
    let time = 0;
    const engine = play("a", "memory.n = 0; every(64, () => { memory.n++ })", { clock: () => time++ });
    engine.picture(6400);
    const { n } = kept(engine);
    assert.ok(n > 1 && n < 101, `${n}`);
    for (let i = 0; i < 20; i++) engine.picture(6400);
    assert.equal(kept(engine).n, 101);
});

test("N29: audio gives one byte, of which the lowest 8 bits count", () => {
    const engine = play("a", "audio = t => t * 100 + 0.9");
    assert.deepEqual([...engine.sound(1, 3)], [100, 200, 44]);
    assert.equal(engine.sound(0, 20000).length, 20000);
    assert.equal(engine.sound(10000, 1)[0], (10000 * 100) & 255);
    isRefused("audio = 3");
});

test("N30: audio given after the code has run is not heard", () => {
    const engine = play("a", "every(100, () => { audio = () => 5 })");
    engine.picture(0);
    assert.equal(engine.hasSound, false);
    assert.deepEqual([...engine.sound(0, 2)], [128, 128]);
});

test("N32: a button is true while it is held", () => {
    const engine = play("a", "every(256, () => { memory.a = [button.a, button.left] })");
    engine.press("a", true);
    engine.picture(256);
    assert.deepEqual(kept(engine).a, [true, false]);
    engine.press("a", false);
    engine.picture(512);
    assert.deepEqual(kept(engine).a, [false, false]);
});

test("N33: buttons change at the multiples of 256, and a short press lasts one", () => {
    const engine = play("a", "memory.log = ''; every(64, () => { memory.log += button.a ? 1 : 0 })");
    engine.picture(100);
    engine.press("a", true);
    engine.press("a", false);
    engine.picture(900);
    assert.equal(kept(engine).log, "000011110000000");
});

test("N34: the buttons that the page has read are told", () => {
    const engine = play("a", "every(256, () => button.up || button.b)");
    engine.picture(0);
    assert.deepEqual(engine.buttons(), ["up", "b"]);
});

test("N35: calls to cursor run one after the other", () => {
    const engine = play("", 'cursor.at(2, 1).ink(14).type("hello").wait(8000).clear()\ncursor.screen(40, 3)');
    assert.deepEqual(lines(engine, 0), ["", "", ""]);
    lines(engine, 2000);
    assert.deepEqual(lines(engine, 4000), ["", "  hello", ""]);
    assert.deepEqual(colours(engine, 8, 1), [7, 7, 14, 14, 14, 14, 14, 7]);
    lines(engine, 9000);
    assert.deepEqual(lines(engine, 9000), ["", "", ""]);
});

test("N35: \\n goes to the next line, control characters are spaces, erase wipes the end of the line", () => {
    const engine = play("", 'cursor.type("abc\\nd\\te").at(1, 0).erase().blink().type("z")\ncursor.screen(40, 3)');
    engine.picture(8000);
    assert.deepEqual(lines(engine, 8000), ["az", "d e", ""]);
    assert.deepEqual([...engine.last.blinks.subarray(0, 3)], [0, 1, 0]);
});

test("N36: a character costs ten bits, a call six characters", () => {
    // At 10 bauds, a character takes one second.
    const engine = play("", 'cursor.speed = 10; cursor.type("ab\\nc").at(0, 0).pad(2).type("z")\ncursor.screen(40, 2)');
    /** @param {number} seconds */
    const at = seconds => {
        engine.picture(seconds * 8000);
        return lines(engine, seconds * 8000).join("|");
    };
    assert.equal(at(0.9), "|");
    assert.equal(at(1), "a|");
    assert.equal(at(2), "ab|");
    assert.equal(at(4.9), "ab|");
    assert.equal(at(5), "ab|c");
    assert.equal(at(13.9), "ab|c");
    assert.equal(at(14), "zb|c");
});

test("N37: cursor.idle is true when nothing is left", () => {
    const engine = play("", "memory.log = [cursor.idle]; cursor.wait(1000); every(500, () => { memory.log.push(cursor.idle) })");
    engine.picture(1500);
    assert.deepEqual(kept(engine).log, [true, false, false, true, true]);
});

test("N38: cursor.screen makes the page larger, only while the code runs first", () => {
    const engine = play("ab", 'cursor.screen(50, 3); show("", "x")');
    assert.deepEqual(lines(engine), ["x".repeat(50), "x".repeat(50), "x".repeat(50)]);
    assert.equal(value("cursor.screen(50, 3); return drawing.length"), 1);
    isRefused("every(100, () => { cursor.screen(50, 3) })");
});

test("N39: the cursor shows where the page leaves a space on black", () => {
    const code = `cursor.speed = 1e9; cursor.ink(2).type("vwxyz"); show("b", [" ", 3]); ink("c", 5); ink("d", 16); show("cd", "  ")`;
    const engine = play("a cdb", `${code}\n/* paper\n    \n*/`);
    engine.picture(8000);
    assert.equal(lines(engine, 8000)[0], "awx");
    assert.deepEqual(colours(engine, 5), [7, 2, 5, 16, 3]);
});

test("N40: the cursor goes to the next line, and the screen scrolls", () => {
    const engine = play("", 'cursor.type("a\\n" + "b".repeat(41)).ink(3).at(190, 900).type("z")\ncursor.screen(40, 2)');
    engine.picture(8000);
    assert.deepEqual(lines(engine, 8000), [`b${" ".repeat(38)}z`, ""]);
    for (const code of [
        "cursor.at(200, 0)",
        "cursor.at(0, -1)",
        "cursor.ink(256)",
        "cursor.ink(1, 16)",
        "cursor.screen(201, 1)",
        "cursor.type()",
    ])
        isRefused(code);
});

test("N41: file asks only within a second after a gesture, and once per picture", () => {
    const engine = play("a", 'every(16000, () => file.open()); touch("a", () => { file.open(); file.save("x") })');
    engine.picture(0);
    assert.deepEqual(engine.requests, []);
    engine.touch(0, 0);
    engine.picture(100);
    assert.deepEqual(engine.requests, [{ kind: "save", text: "x" }]);
    const late = play("a", 'let on = false; touch("a", () => { on = true }); every(1000, t => { if (on && t > 9000) file.open() })');
    late.touch(0, 0);
    late.picture(20000);
    assert.deepEqual(late.requests, []);
    isRefused("file.save(3)");
});

test("N42: file.onOpen is called when a page was chosen", () => {
    const engine = play("a", "memory.log = []; file.onOpen = (...all) => { memory.log.push([all.length, file.name, file.text]) }");
    engine.give("night", "the text", true);
    engine.give("night", "other", false);
    assert.deepEqual(kept(engine).log, [[0, "night", "the text"]]);
    isRefused("file.onOpen = 3");
});

test("N43: file.name and file.text are null before, then the page that was given", () => {
    const engine = play("a", "memory.before = [file.name, file.text]; every(100, () => { memory.now = [file.name, file.text] })");
    engine.give("night", "saved", false);
    engine.picture(0);
    assert.deepEqual(kept(engine), { before: [null, null], now: ["night", "saved"] });
    const next = play("a", "memory.first = [file.name, file.text]; file.onOpen = () => { memory.opened = true }", {
        file: { name: "night", text: "saved" },
    });
    next.picture(0);
    assert.deepEqual(kept(next), { first: ["night", "saved"] });
});

/** @param {string} field @param {string} [more] */
const typing = (field, more = "") => {
    const engine = play("a", `const line = ${field}; touch("a", () => keyboard.open(line)); ${more}`);
    engine.touch(0, 0);
    if (engine.mistake) throw engine.mistake;
    return engine;
};

test("N44: keyboard.open fills an object of the page", () => {
    const engine = typing("{}", "show('a', () => line.text)");
    engine.type("hi");
    assert.equal(lines(engine)[0], "h");
    const refused = play("a", 'touch("a", () => keyboard.open("x"))');
    refused.touch(0, 0);
    assert.ok(refused.mistake);
});

test("N45: keyboard.open works only in touch and in onEnter", () => {
    isRefused("keyboard.open({})");
    isRefused("every(100, () => keyboard.open({}))");
    const engine = typing("{ onEnter() { keyboard.open(other) } }", "const other = { text: 'b' }");
    engine.enter();
    assert.equal(engine.field()?.text, "b");
});

test("N46: a field has a text, a caret, an anchor and lines", () => {
    assert.deepEqual(typing("{}").field(), { text: "", caret: 0, anchor: 0, lines: false });
    assert.deepEqual(typing("{ text: 'abc', lines: true }").field(), { text: "abc", caret: 3, anchor: 3, lines: true });
    assert.deepEqual(typing("{ text: 'abc', caret: 1 }").field(), { text: "abc", caret: 1, anchor: 1, lines: false });
    const engine = typing("{ text: 'abcd', caret: 1, anchor: 3 }");
    engine.type("X");
    assert.deepEqual(engine.field(), { text: "aXd", caret: 2, anchor: 2, lines: false });
});

test("N47: Enter calls onEnter, or goes to the next line", () => {
    const engine = typing("{ onEnter(t) { memory.at = [t, this.text]; return '/night' } }");
    engine.type("hi");
    engine.enter();
    assert.deepEqual(kept(engine).at, [0, "hi"]);
    assert.deepEqual(engine.requests, [{ kind: "go", address: "/night" }]);
    assert.ok(engine.field());
    const several = typing("{ lines: true, onEnter() { memory.at = 1 } }");
    several.enter();
    assert.equal(several.field()?.text, "\n");
    assert.deepEqual(kept(several), {});
});

test("N48: nfox follows what the page changes in a field", () => {
    /** @param {string} change */
    const after = change => {
        const engine = typing("{ text: 'abcd', caret: 1, anchor: 3 }", `let change = () => { ${change} }; every(100, () => change?.())`);
        engine.picture(0);
        const field = engine.field();
        return [field?.text, field?.caret, field?.anchor];
    };
    assert.deepEqual(after(""), ["abcd", 1, 3]);
    assert.deepEqual(after("line.text = 'xy'"), ["xy", 2, 2]);
    assert.deepEqual(after("line.caret = 2"), ["abcd", 2, 2]);
    assert.deepEqual(after("line.text = 'xyz'; line.caret = 2"), ["xyz", 2, 2]);
    assert.deepEqual(after("line.caret = 99; line.anchor = 0"), ["abcd", 4, 0]);
});

test("N49: keyboard.field is the field in use, or null", () => {
    const engine = typing("{}", "every(100, () => { memory.same = keyboard.field === line; memory.none = keyboard.field === null })");
    engine.picture(0);
    assert.deepEqual(kept(engine), { same: true, none: false });
    engine.leave();
    engine.picture(100);
    assert.deepEqual(kept(engine), { same: false, none: true });
});

test("N50: the keyboard goes away when the page says so, or when a touch meets nothing", () => {
    const engine = typing("{}", "every(100, t => { if (t === 100) keyboard.close() })");
    engine.picture(100);
    assert.equal(engine.field(), null);
    const other = typing("{}");
    other.touch(30, 0);
    assert.equal(other.field(), null);
});

test("N51: what is typed becomes characters of nfox", () => {
    const engine = typing("{ text: '漢' }");
    engine.type("—À\tb\r\nc");
    assert.equal(engine.field()?.text, "漢--A    b c");
    const several = typing("{ lines: true }");
    several.type("a\r\nb");
    assert.equal(several.field()?.text, "a\nb");
});

test("N52: a field holds 100,000 characters", () => {
    const engine = typing("{ text: 'a'.repeat(99998), caret: 0 }");
    engine.type("xyz");
    const text = engine.field()?.text ?? "";
    assert.equal(text.length, 100000);
    assert.equal(text.slice(0, 3), "xya");
});

test("N53: while a field is in use, buttons stay false", () => {
    const engine = typing("{}", "every(256, () => { memory.a = button.a })");
    engine.press("a", true);
    engine.picture(256);
    assert.equal(kept(engine).a, false);
});

test("N55: memory is there as it was left", () => {
    const code = "memory.n = (memory.n ?? 0) + 1";
    const first = play("a", code).memory();
    assert.deepEqual(first, { text: '{"n":1}' });
    assert.deepEqual(kept(play("a", code, { memory: '{"n":1}' })), { n: 2 });
});

test("N57: memory can be replaced whole", () => {
    assert.deepEqual(kept(play("a", "memory.a = 1; memory = { b: 2 }")), { b: 2 });
});

test("N58: a memory that is too large or not an object is told, and the page goes on", () => {
    for (const code of ["memory.a = 'x'.repeat(16000)", "memory = 3", "memory = [1]", "memory.me = memory", "memory.a = 1n"]) {
        const engine = play("a", code);
        assert.ok("problem" in (engine.memory() ?? {}), code);
        assert.equal(engine.mistake, null);
    }
});

test("N61: a link says what follows its ?", () => {
    assert.deepEqual(value("return [query.key, query.from]", { query: "key=7&from=a+c%C3%A9" }), ["7", "a cé"]);
});

test("N62: query gives texts, or undefined, and the last one counts", () => {
    assert.deepEqual(value("return [query.a, typeof query.b, typeof query.toString, query.c, query.d]", { query: "a=1&a=2&c&d=%zz" }), [
        "2",
        "undefined",
        "undefined",
        "",
        "%zz",
    ]);
});

test("N63: a link that says too much does not open", () => {
    const engine = play("a", 'touch("a", () => "/b?" + "x".repeat(size))\nlet size = 1000');
    engine.touch(0, 0);
    assert.equal(engine.requests[0]?.kind, "go");
    const more = play("a", 'touch("a", () => "/b?" + "x".repeat(1001))');
    more.touch(0, 0);
    assert.equal(more.requests[0]?.kind, "notice");
});

test("N64: drawing is that of the file, filled with spaces", () => {
    const engine = play(
        "ab\nc",
        "memory.a = [drawing[0][1], drawing[1].length, drawing.length, drawing.map(line => line.trim())]; show('ab', 1)",
    );
    lines(engine);
    assert.deepEqual(kept(engine).a, ["b", 40, 2, ["ab", "c"]]);
});

test("N65: chars has the 256 characters", () => {
    assert.equal(value("return chars"), CHARS);
});

test("J1: import, export and await outside a function are mistakes", () => {
    for (const code of ["import a from 'b'", "export let a", "await 1"]) isRefused(code);
    assert.equal(value("return [3, 1, 2].toSorted().findLast(n => n < 3)"), 2);
});

test("J3: Date goes with t, in the time zone of the device", () => {
    const code = "memory.log = [Date.now()]; every(8000, () => { memory.log.push(Date.now()) }); memory.hours = new Date().getHours()";
    const engine = play("a", code, { offset: () => 90 });
    engine.picture(8000);
    assert.deepEqual(kept(engine), { log: [DATE, DATE, DATE + 1000], hours: 13 });
    engine.setDate(DATE + 60000);
    engine.picture(16000);
    assert.equal(kept(engine).log[3], DATE + 61000);
    assert.equal(
        value("return new Date(2026, 6, 1).getTimezoneOffset()", { offset: date => (new Date(date).getUTCMonth() > 4 ? 120 : 60) }),
        -120,
    );
});

test("J4: Math.random depends on the seed, on t and on what runs, not on the pictures", () => {
    const code =
        "memory.log = [Math.random()]; every(100, () => { memory.log.push(Math.random(), Math.random()) }); show('a', () => Math.random())";
    const once = play("a", code);
    once.picture(500);
    const often = play("a", code);
    for (let t = 0; t <= 500; t++) often.picture(t);
    assert.deepEqual(kept(often), kept(once));
    assert.notDeepEqual(kept(play("a", code, { seed: 2 })), kept(play("a", code)));
    const { log } = kept(once);
    assert.equal(new Set(log).size, log.length);
});

test("J4: Math.random gives numbers from 0 to 1, spread evenly", () => {
    const counts = value("const n = Array(10).fill(0); for (let i = 0; i < 20000; i++) n[Math.floor(Math.random() * 10)]++; return n");
    assert.equal(counts.length, 10);
    for (const count of counts) assert.ok(Math.abs(count - 2000) < 200, `${counts}`);
    const first = Array.from({ length: 200 }, (_, seed) => value("return Math.random()", { seed }));
    const mean = first.reduce((sum, n) => sum + n) / first.length;
    assert.ok(Math.abs(mean - 0.5) < 0.08, `${mean}`);
});

test("J7: the standard names are there", () => {
    const table = api.slice(api.indexOf("| Group | Names |"), api.indexOf("- **J8**"));
    const names = [...table.matchAll(/`(\w+)`/g)].map(([, name]) => name);
    assert.deepEqual(value("return Object.getOwnPropertyNames(globalThis).sort()"), names.sort());
});

test("J9: what belongs to browsers and to Node is not there", () => {
    const rules = api.split("\n").filter(line => /^- \*\*J[89]\*\*/.test(line));
    const names = rules.flatMap(rule => [...rule.matchAll(/`(\w+)`/g)].map(([, name]) => name)).filter(name => name !== "toLocaleString");
    assert.ok(names.length > 15);
    assert.deepEqual(value(`return [${names.map(name => `typeof ${name}`)}].filter(type => type !== "undefined")`), []);
});

test("J10: what waits goes on before the next step", () => {
    const engine = play("a", "memory.log = []; every(100, async t => { memory.log.push(t); await 1; memory.log.push('then') })");
    engine.picture(100);
    assert.deepEqual(kept(engine).log, [0, "then", 100, "then"]);
});

test("J11: a mistake after an await stops the page, with its line, where nfox calls it", () => {
    const step = play("a", "every(100, async () => {\nawait 1\nfoo()\n})");
    step.picture(0);
    assert.equal(step.mistake?.line, 7);
    const touch = play("a", "touch('a', async () => { await 1; foo() })");
    touch.touch(0, 0);
    assert.ok(touch.mistake);
    isAccepted("(async () => { await 1; foo() })()");
    const typed = play("a", "touch('a', async () => { await 1; keyboard.open({}) })");
    typed.touch(0, 0);
    assert.ok(typed.mistake);
    const link = play("a", "touch('a', async () => '/night')");
    link.touch(0, 0);
    assert.deepEqual(link.requests, []);
});

test("J12: import() always fails", () => {
    const engine = play("###", 'import("a").catch(() => show("###", "no"))');
    assert.equal(lines(engine)[0], "no");
});

test("J14: a page has 32 MiB of memory and a small stack", () => {
    for (const code of [
        "new Uint8Array(40e6)",
        "let a = []; for (;;) a.push('x'.repeat(1e6))",
        "let a = []; for (;;) a.push(Array(1000).fill(1))",
        "(function f() { f() })()",
    ])
        isRefused(code);
    isAccepted("let a = new Uint8Array(25e6)");
});

test("J15: a page that takes too long is stopped", () => {
    let time = 0;
    /** @param {string} code */
    const slow = code => play("a", code, { clock: () => time++ });
    assert.match(slow("for (;;);").mistake?.message ?? "", /too long/);
    const picture = slow("show('a', () => { for (;;); })");
    assert.ok(picture.opened);
    picture.picture(0);
    assert.match(picture.mistake?.message ?? "", /too long/);
    const sound = slow("audio = () => { for (;;); }");
    assert.deepEqual([...sound.sound(0, 2)], [128, 128]);
    assert.ok(sound.mistake);
    const touch = slow("touch('a', () => { for (;;); })");
    touch.touch(0, 0);
    assert.ok(touch.mistake);
});

test("J16: a page with a mistake shows its drawing, or keeps its last picture", () => {
    const closed = open("/* nfox 1 */\n/* drawing\nab\n*/\nfoo()\n/* ink\n1\n*/");
    assert.equal(closed.opened, false);
    assert.equal(CHARS[closed.picture(0).chars[0]], "a");
    assert.deepEqual(colours(closed, 2), [1, 7]);
    const stopped = play("##", "show('##', t => { if (t > 5) foo(); return t })");
    lines(stopped, 5);
    const last = stopped.picture(6);
    assert.equal(CHARS[last.chars[1]], "5");
    assert.equal(`${stopped.mistake}`, "Mistake: ReferenceError: 'foo' is not defined");
    stopped.touch(0, 0);
    stopped.press("a", true);
    assert.equal(stopped.memory(), null);
});

test("R8: until there are spaces, a search has no answer", () => {
    const engine = play(
        "a",
        "pages.find({ tag: 'game' }).then(list => { memory.a = list }); pages.read('/a/b').then(text => { memory.b = text })",
    );
    assert.deepEqual(kept(engine), { a: null, b: null });
});
