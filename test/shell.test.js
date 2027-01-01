// The shell (spec/shell.md), and what it does with pages.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { CHARS } from "../src/engine/characters.js";
import { readPage } from "../src/engine/page.js";
import { edit } from "../src/shell/edit.js";
import { scaleFor } from "../src/shell/fit.js";
import { makeLink, readLink, SITE } from "../src/shell/link.js";
import { freeName, fromFileName, toFileName, wrongName } from "../src/shell/names.js";
import { Sound } from "../src/shell/sound.js";
import { setUp } from "./device.js";

/** @param {string} drawing @param {string} [code] */
const page = (drawing, code = "") => `/* nfox 1 */\n/* drawing\n${drawing}\n*/\n${code}\n`;

test("E4: the last line is that of the shell, and a question covers the page", () => {
    const it = setUp({ a: page("#".repeat(60).concat("\n").repeat(30)) });
    it.press("Enter");
    it.wait();
    it.wait(1000);
    assert.equal(it.lines[18], "#".repeat(60));
    assert.match(it.last, /^a /);
    it.press("m");
    assert.ok(!it.lines.some(line => line.includes("##")));
});

test("E5: the list has the pages of the device, the last changed first, then the examples", () => {
    const it = setUp({ old: page("a"), recent: page("b") }, { first: page("c") });
    const lines = it.lines.filter(line => line !== "").map(line => line.split("  ")[0]);
    assert.deepEqual(lines, ["nfox", "on this device", "recent", "old", "examples", "first", "↑↓ choose"]);
});

test("E18: lists and questions are 60 columns wide at most, in the middle", () => {
    const it = setUp({ a: page("x") });
    /** Where what is chosen is, and its width. @param {number} columns @param {number} rows */
    const chosen = (columns, rows) => {
        it.device.grid = () => ({ columns, rows });
        const { papers, room } = it.shell.frame();
        const lit = [...papers.subarray(0, room * columns).entries()].flatMap(([cell, paper]) => (paper === 0 ? [] : [cell]));
        return { x: lit[0] % columns, y: Math.floor(lit[0] / columns), width: lit.length };
    };
    // The title, an empty line, a heading, the page, and the heading of the examples.
    assert.deepEqual(chosen(240, 66), { x: 90, y: 33, width: 60 });
    assert.deepEqual(chosen(62, 20), { x: 1, y: 10, width: 60 });
    assert.deepEqual(chosen(40, 7), { x: 1, y: 4, width: 38 }, "a small screen is filled");
    chosen(240, 66);
    it.shell.down(20, 33);
    it.shell.up(20, 33);
    assert.ok(it.shell.isHome, "a touch beside the list chooses nothing");
    it.shell.down(100, 33);
    it.shell.up(100, 33);
    assert.ok(!it.shell.isHome);
    it.press("m");
    assert.equal(chosen(240, 66).x, 90);
    it.device.grid = () => ({ columns: 60, rows: 20 });
    it.choose("rename");
    const { y } = chosen(240, 66);
    assert.equal(y, 33);
    it.press("Backspace", "Enter");
    assert.equal(chosen(240, 66).y, y, "a mistake does not move the question");
});

test("E8: a page is centred, or scrolls when it is too large", () => {
    const it = setUp({ large: page(Array.from({ length: 50 }, (_, i) => `line ${i}`).join("\n")), small: page("x") });
    /** A line, without the bar. @param {number} y */
    const line = y => it.lines[y].replace(/ +[░█]$/, "");
    it.press("Enter");
    assert.equal(it.lines[9], "x");
    it.press("Escape", "ArrowDown", "Enter");
    assert.equal(line(0), "line 0");
    it.shell.wheel(0, 5);
    assert.equal(line(0), "line 5");
    it.shell.down(5, 10);
    it.shell.move(5, 7);
    it.shell.up(5, 7);
    assert.equal(line(0), "line 8");
    it.shell.wheel(0, 500);
    assert.equal(line(18), "line 49");
});

/** The last column of the screen, without the line of the shell. @param {ReturnType<typeof setUp>} it */
const bar = it => {
    const screen = it.shell.frame();
    return Array.from({ length: screen.room }, (_, y) => CHARS[screen.chars[(y + 1) * screen.columns - 1]]).join("");
};
const long = page(Array.from({ length: 57 }, (_, i) => `line ${i}`).join("\n"));

test("E22: a bar says which part of a page is shown", () => {
    const it = setUp({ long, small: page("x") });
    it.press("Enter");
    assert.equal(bar(it).trim(), "", "a page that fits has no bar");
    it.press("Escape", "ArrowDown", "Enter");
    assert.equal(bar(it), "█".repeat(6) + "░".repeat(13));
    it.shell.wheel(0, 1);
    assert.equal(bar(it), `░${"█".repeat(6)}${"░".repeat(12)}`, "it leaves the top at once");
    it.shell.wheel(0, 36);
    assert.equal(bar(it), `${"░".repeat(12)}${"█".repeat(6)}░`, "one line is still under");
    it.shell.wheel(0, 1);
    it.wait(5000);
    assert.equal(bar(it), "░".repeat(13) + "█".repeat(6));
});

test("E22: the mouse drags the bar of a page, and a finger the page", () => {
    const it = setUp({ long });
    it.press("Enter");
    it.shell.wheel(0, 1);
    it.wait();
    it.shell.down(59, 3);
    it.shell.move(58, 3);
    assert.equal(it.lines[0].split(" ")[1], "1", "taking it moves nothing");
    it.shell.move(40, 30);
    assert.match(it.lines[0], /^line 38 /);
    it.shell.move(40, 0);
    it.shell.up(40, 0);
    assert.match(it.lines[0], /^line 0 /);
    it.shell.move(40, 10);
    assert.match(it.lines[0], /^line 0 /, "it is let go");
    it.shell.down(59, 16);
    it.shell.up(59, 16);
    assert.match(it.lines[0], /^line 38 /, "beside the full part, it comes there");
    it.device.touch = true;
    it.wait();
    it.shell.down(59, 5);
    it.shell.move(59, 9);
    it.shell.up(59, 9);
    assert.match(it.lines[0], /^line 34 /);
});

test("E22: over a page that uses the last column, the bar stays one second", () => {
    const wide = `${"#".repeat(60)}\n`.repeat(40);
    const it = setUp({ wide: page(wide, 'touch("#", () => { palette[1] = [1, 2, 3]; });') });
    it.press("Enter");
    assert.match(bar(it), /^█+░+$/);
    it.wait(1000);
    assert.equal(bar(it), "#".repeat(19));
    it.shell.wheel(0, 3);
    assert.match(bar(it), /^░█+░+$/);
    it.shell.down(59, 15);
    it.shell.up(59, 15);
    assert.match(bar(it), /^░█+░+$/, "what is touched is the page");
    it.wait(1000);
    assert.equal(bar(it), "#".repeat(19));
});

test("E22: a list that is too high has a bar, that the mouse drags", () => {
    const it = setUp(Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`page ${i}`, page("x")])));
    const before = bar(it);
    assert.match(before, /^ +█+░+$/);
    const top = before.indexOf("█");
    it.shell.down(59, top);
    it.shell.move(59, 18);
    it.shell.up(59, 18);
    assert.match(bar(it), /^ +░+█+$/);
    assert.ok(it.shell.isHome, "nothing is chosen");
    assert.ok(it.lines.some(line => line.startsWith("page 0 ")));
    it.press("Home");
    assert.equal(bar(it), before);
});

test("E8: characters are enlarged by a whole number, that no page changes", () => {
    assert.deepEqual(
        [10, 16, 20, 34, 48].map(height => scaleFor(height)),
        [1, 1, 1, 2, 3],
    );
});

test("E9: the last line has the name, the keys, and messages", () => {
    const it = setUp({
        a: page("a é漢", "every(256, () => button.up && button.b)"),
        b: page("b", "\nfoo()"),
        c: page("c", 'show("zz", 1)'),
        d: page("d", "every(256, () => button.up || button.a)"),
    });
    it.choose("a");
    assert.match(it.last, /shown as \?: U\+6F22/);
    it.press("Escape");
    it.choose("b");
    assert.match(it.last, /line 6: ReferenceError/);
    it.press("Escape");
    it.choose("c");
    assert.match(it.last, /not in the drawing: "zz"/);
    it.press("Escape");
    it.choose("d");
    assert.match(it.last, /^d\s+←↑↓→ x/);
});

test("E10: arrows, X or space, and the key on its left are the buttons", () => {
    const it = setUp({ a: page("a", "every(256, () => { memory.b = ['up', 'a', 'b'].filter(name => button[name]) })") });
    it.press("Enter");
    it.wait();
    /** @param {string} key @param {string} [place] */
    const held = (key, place) => {
        it.shell.key({ key, place, down: true });
        it.wait(100);
        const { memory } = it.shell.play?.engine?.memory() ? { memory: it.shell.play.engine.memory() } : { memory: null };
        it.shell.key({ key, place, down: false });
        it.wait(100);
        return memory && "text" in memory ? JSON.parse(memory.text).b.join() : "";
    };
    assert.equal(held("ArrowUp"), "up");
    assert.equal(held("w", "KeyZ"), "b");
    assert.equal(held("x", "KeyX"), "a");
    assert.equal(held(" ", "Space"), "a");
    assert.equal(held("w", "KeyW"), "");
});

test("E11: Tab goes from one text to touch to the next, Enter touches, Escape goes back", () => {
    const code = 'touch("[a]", () => { n = "a" }); touch("[b]", () => { n = "b" }); let n = "-"; show("#", () => n)';
    const it = setUp({ a: page("# [a] [b]", code) });
    it.press("Enter", "Tab", "Tab", "Enter");
    assert.equal(it.lines[9], "b [a] [b]");
    it.press("Tab", "Enter");
    assert.equal(it.lines[9], "a [a] [b]");
    it.press("Escape");
    assert.equal(it.title, "nfox");
});

test("E11: the page before is as it was left", () => {
    const text = page("## [go]", 'let n = 0; touch("##", () => { n++ }); show("##", () => n); touch("[go]", "/b")');
    const it = setUp({ a: text, b: page("b") });
    it.choose("a");
    it.touch("0");
    it.touch("1");
    it.touch("[go]");
    assert.match(it.last, /^b /);
    it.press("Escape");
    assert.equal(it.lines[9], "2 [go]");
});

test("E12: the menu opens with M or by touching the last line", () => {
    const it = setUp({ a: page("a", "audio = t => t") });
    it.press("Enter", "m");
    for (const label of [
        "turn the sound off",
        "start again",
        "share a link",
        "remix",
        "rename",
        "delete",
        "copy its text",
        "make it forget",
    ])
        assert.ok(
            it.lines.some(line => line.startsWith(label)),
            label,
        );
    it.press("Escape");
    it.shell.down(5, 19);
    it.shell.up(5, 19);
    it.choose("turn the sound off");
    it.heard.length = 0;
    it.wait(100);
    assert.equal(it.heard.length, 0);
});

test("E12: a page starts again, is renamed, deleted, copied, and forgets", async () => {
    const code = "memory.n = (memory.n ?? 0) + 1; show('###', () => memory.n)";
    const it = setUp({ a: page("###", code), other: page("o") });
    it.choose("a");
    assert.equal(it.lines[9], "1");
    it.press("m");
    it.choose("start again");
    assert.equal(it.lines[9], "2");
    it.press("m");
    it.choose("rename");
    it.shell.type("other");
    it.press("Enter");
    assert.ok(it.lines.includes("another page has this name"));
    it.press(..."other".split("").map(() => "Backspace"));
    it.shell.type("b");
    it.press("Enter");
    assert.deepEqual([...it.pages.keys()], ["other", "b"]);
    assert.equal(it.lines[9], "3", "what it keeps follows it (N59)");
    it.press("m");
    it.choose("make it forget");
    it.choose("yes");
    assert.equal(it.lines[9], "1");
    it.press("m");
    it.choose("copy its text");
    await it.settle();
    assert.deepEqual(it.copied, [page("###", code)]);
    it.press("m");
    it.choose("delete");
    it.choose("no");
    assert.ok(it.pages.has("b"));
    it.choose("delete");
    it.choose("yes");
    assert.deepEqual([...it.pages.keys()], ["other"]);
    assert.deepEqual([...it.kept.keys()], []);
    assert.equal(it.title, "nfox");
});

test("K2: a remix starts with an empty memory", () => {
    const it = setUp({}, { a: page("###", "memory.n = (memory.n ?? 0) + 1; show('###', () => memory.n)") });
    it.choose("a");
    it.press("m");
    it.choose("remix");
    it.press("Enter");
    assert.deepEqual([...it.pages.keys()], ["a"]);
    assert.equal(it.lines[9], "1");
});

test("E13: a page asks for another one, and the person chooses", () => {
    const tool = page(
        "[open] [save]\n####",
        'touch("[open]", () => file.open()); touch("[save]", () => file.save(file.text + "x")); show("####", () => file.name)',
    );
    const it = setUp({ night: page("n") }, { tool });
    it.choose("tool");
    it.touch("[open]");
    it.wait();
    assert.match(it.title, /"tool" asks for a page/);
    it.choose("night");
    assert.ok(it.lines.includes("nigh"));
    it.touch("[save]");
    it.wait();
    assert.ok(it.lines.includes("/* nfox 1 */"), "the page is shown");
    it.choose("do not save");
    assert.equal(it.pages.get("night")?.text, page("n"));
    it.touch("[save]");
    it.wait();
    it.choose('replace "night"');
    assert.equal(it.pages.get("night")?.text, `/* nfox 1 */\n/* drawing\nn\n*/\n\nx\n`);
    it.touch("[save]");
    it.wait();
    it.choose("save it under a new name");
    it.press("Enter");
    assert.deepEqual([...it.pages.keys()], ["night", "night 2"]);
    it.touch("[open]");
    it.wait();
    it.choose("none");
    assert.ok(it.lines.includes("nigh"));
});

test("E13: a page can replace another one than the one that was opened, and it is asked twice", () => {
    const it = setUp({ night: page("n"), day: page("d") }, { tool: page("[save]", `touch("[save]", () => file.save("new"))`) });
    it.choose("tool");
    it.touch("[save]");
    it.wait();
    it.choose("replace another page");
    it.choose("night");
    it.choose("no, go back");
    assert.equal(it.pages.get("night")?.text, page("n"));
    it.choose("night");
    it.choose("yes, replace it");
    assert.match(it.pages.get("night")?.text ?? "", /new/);
    assert.equal(it.pages.get("day")?.text, page("d"));
    it.touch("[save]");
    it.wait();
    it.choose('replace "night"');
    assert.match(it.last, /"night" is saved/);
});

test("O3, K3: a tool has the page that it was handed the next times too, until it forgets", () => {
    const tool = page("[open]\n#####", 'touch("[open]", () => file.open()); const { name } = file; show("#####", () => name ?? "none")');
    const it = setUp({ night: page("n"), tool }, { day: page("d") });
    const again = () => {
        it.press("Escape");
        it.choose("tool");
        return it.lines.find(line => /^(none|night)$/.test(line));
    };
    it.choose("tool");
    it.touch("[open]");
    it.wait();
    it.choose("night");
    assert.equal(again(), "night");
    it.press("m");
    it.choose("make it forget");
    it.choose("yes");
    assert.equal(again(), "none");
    it.touch("[open]");
    it.wait();
    it.choose("night");
    assert.equal(again(), "night");
    it.touch("[open]");
    it.wait();
    it.choose("day");
    assert.equal(again(), "none", "an example is not a page of the device");
    it.touch("[open]");
    it.wait();
    it.choose("night");
    it.press("m");
    it.choose("delete");
    it.choose("yes");
    assert.deepEqual([...it.kept.keys()], []);
});

test("E14: a page receives nothing while a question covers it", () => {
    const it = setUp({ a: page("#####", "show('#####', t => t); every(256, () => { memory.a = button.a })") });
    it.press("Enter");
    it.wait(500);
    const before = it.lines[9];
    it.press("m", " ");
    it.wait(5000);
    it.press("Escape");
    assert.equal(it.lines[9], before);
});

test("E20: the person sees where a page leads, and goes there, copies it or stays", async () => {
    const out = page("[x]", 'touch("[x]", "https://fox.example/den")');
    const it = setUp({ a: out }, { b: out });
    it.choose("a");
    it.touch("[x]");
    assert.ok(it.lines.includes("https://fox.example/den"));
    it.press("Enter");
    assert.ok(it.lines.some(line => line.includes("[x]")));
    it.touch("[x]");
    it.choose("copy its address");
    await it.settle();
    assert.deepEqual([it.copied, it.visited], [["https://fox.example/den"], []]);
    it.choose("go there");
    assert.deepEqual(it.visited, ["https://fox.example/den"]);
    assert.ok(it.lines.some(line => line.includes("[x]")));
});

test("E20: a page that comes with nfox leads out at once, and a device that cannot go there says so", async () => {
    const it = setUp({}, { b: page("[x]", 'touch("[x]", "https://fox.example/den")') });
    it.choose("b");
    it.touch("[x]");
    assert.deepEqual(it.visited, ["https://fox.example/den"]);
    await it.settle();
    assert.ok(it.lines.some(line => line.includes("[x]")));
    it.device.visit = async () => false;
    it.touch("[x]");
    await it.settle();
    assert.ok(it.lines.includes("This device cannot open this address"));
    assert.ok(it.lines.includes("https://fox.example/den"));
});

test("E19: a site of one's own opens on its page home, then Escape leads to its list", () => {
    const it = setUp({}, { home: page("[x]", 'touch("[x]", "/b")'), b: page("far") });
    it.device.home = "home";
    it.shell.start();
    assert.equal(it.shell.isStart, true);
    it.touch("[x]");
    assert.equal(it.shell.isStart, false);
    it.press("Escape", "Escape");
    assert.ok(it.lines.includes("on this site"));
});

test("E23: a page with sound that opens before any gesture asks for one, then starts from 0", async () => {
    const loud = page("######", "let n = 0; show('######', t => n + ' ' + t); audio = t => t; touch('######', () => { n++ })");
    const link = await makeLink({ name: "loud", text: loud });
    const still = await makeLink({ name: "still", text: page("######", "show('######', 'on')") });
    for (const gesture of ["key", "touch"]) {
        const it = setUp({ a: page("a") });
        let mute = true;
        it.device.isMute = () => mute;
        it.device.touch = gesture === "touch";
        await it.shell.openLink(link);
        it.wait();
        it.wait(2000);
        assert.equal(it.title, "loud");
        assert.ok(it.lines.includes(gesture === "touch" ? "touch the screen to play" : "press a key or click to play"));
        assert.equal(it.heard.length, 0);
        it.press("Shift");
        assert.equal(it.title, "loud");
        mute = false;
        if (gesture === "key") it.press("Enter");
        else {
            // Even on the last line, and when the finger slides.
            it.shell.down(20, 19);
            it.shell.move(20, 15);
            it.shell.up(20, 15);
        }
        it.wait();
        assert.equal(it.title, "0 0", "the page starts, and does not get the gesture");
        assert.deepEqual(it.heard.slice(0, 3), [0, 1, 2]);
        await it.shell.openLink(link);
        assert.equal(it.title, "0 0", "it does not ask again");
    }
    const it = setUp({ a: page("a") });
    it.device.isMute = () => true;
    await it.shell.openLink(still);
    assert.equal(it.title, "on", "a page without sound does not ask");
    it.press("Escape");
    await it.shell.openLink(link);
    it.press("Escape");
    assert.ok(it.shell.isHome);
});

test("E15: a share link opens the page, which is not kept", async () => {
    const it = setUp();
    await it.shell.openLink(await makeLink({ name: "far", text: page("hello") }));
    assert.equal(it.lines[9], "hello");
    assert.equal(it.pages.size, 0);
    it.press("m");
    it.choose("remix");
    it.press("Enter");
    assert.deepEqual([...it.pages.keys()], ["far"]);
    await it.shell.openLink(`${SITE}#~1zzzz`);
    it.press("Escape", "Escape");
    await it.shell.openLink(`${SITE}#~1zzzz`);
    assert.match(it.last, /cannot be read/);
});

test("E16: a long link is told, and one that is too long is not made", async () => {
    /** @param {number} length */
    const noise = length => {
        let n = 1;
        return Array.from({ length }, () => {
            n = (n * 48271) % 2147483647;
            return String.fromCharCode(97 + (n % 26));
        }).join("");
    };
    /** @param {number} length */
    const share = async length => {
        const it = setUp({ a: page("a", `// ${noise(length)}`) });
        it.press("Enter", "m");
        it.choose("share a link");
        await it.settle();
        return it.lines.join(" ");
    };
    assert.doesNotMatch(await share(10), /characters/);
    assert.match(await share(5000), /some apps cut links/);
    assert.match(await share(60000), /too long for a link/);
});

test("E17: a link with a password says that a lost one is lost", async () => {
    const it = setUp({ a: page("secret") });
    it.press("Enter", "m");
    it.choose("share a link with");
    assert.match(it.lines.join(" "), /Nobody can find a lost password again/);
    it.press("Enter");
    assert.match(it.lines.join(" "), /cannot be empty/);
    it.shell.type("été");
    it.press("Enter");
    for (let i = 0; i < 100 && !it.lines.some(line => line.startsWith("copy it")); i++) await it.settle();
    it.choose("copy it");
    const [link] = it.copied;
    assert.match(link, /#~2/);
    assert.equal(await readLink(link, "no"), null);
    assert.deepEqual(await readLink(link, "e\u0301te\u0301"), { name: "a", text: page("secret") });

    const other = setUp();
    await other.shell.openLink(link);
    other.shell.type("été");
    other.press("Enter");
    for (let i = 0; i < 100 && !other.shell.play; i++) await other.settle();
    assert.equal(other.lines[9], "secret");
});

test("F29: the name of a file is that of the page, with % for what some systems refuse", () => {
    for (const [name, file] of [
        ["night", "night.js"],
        ["a:b", "a%3Ab.js"],
        ["what?*", "what%3F%2A.js"],
        [".hidden", "%2Ehidden.js"],
        ["end.", "end%2E.js"],
        ["100%", "100%25.js"],
        ["été ♥", "été ♥.js"],
    ]) {
        assert.equal(toFileName(name), file);
        assert.equal(fromFileName(file), name);
    }
    assert.equal(fromFileName("nfox.d.ts"), null);
    assert.equal(fromFileName(".hidden.js"), null);
});

test("F30: a link holds the name and the text, compressed as zlib, in base64url", async () => {
    const all = { name: "été ♥", text: page("░▒▓\n".repeat(50)) };
    const link = await makeLink(all);
    assert.match(link, /^https:\/\/[^#]+#~1[\w-]+$/);
    assert.equal(Buffer.from(link.split("#~1")[1], "base64url")[0] & 15, 8, "zlib starts with a byte that ends with 8");
    assert.deepEqual(await readLink(link), all);
    for (const wrong of ["", "x", "#~1", "#~3abc", link.slice(0, -9)]) assert.equal(await readLink(wrong), null);
    assert.equal(await readLink(await makeLink({ name: "big", text: "a".repeat(4 * 1024 * 1024 + 1) })), null);
    assert.ok(await readLink(await makeLink({ name: "big", text: "a".repeat(4 * 1024 * 1024) })));
});

test("N41: only the last demand of a picture is answered", () => {
    const it = setUp({ a: page("[x]", 'touch("[x]", () => { file.save("a"); file.open() })') });
    it.press("Enter");
    it.touch("[x]");
    it.wait();
    assert.match(it.title, /asks for a page/);
});

test("N50: Escape and Tab put the keyboard away, and the page stays", () => {
    const it = setUp({
        a: page("____", 'const line = {}; touch("____", () => keyboard.open(line)); show("____", () => line.text || null)'),
    });
    it.press("Enter");
    it.touch("____");
    assert.ok(it.shell.isTyping);
    it.shell.type("mab");
    it.press("m", "ArrowLeft", "Backspace");
    assert.equal(it.lines[9], "mb");
    it.press("Escape");
    assert.equal(it.shell.isTyping, false);
    assert.equal(it.lines[9], "mb");
});

test("N57: what a page keeps is saved while it plays, and when it is left", () => {
    const it = setUp({ a: page("a", 'memory.n = 0; every(800, () => { memory.n++ }); touch("a", () => { memory.n = -5 })') });
    it.press("Enter");
    it.wait();
    it.wait(500);
    assert.deepEqual(JSON.parse(it.kept.get("page:a") ?? ""), { n: 6 });
    it.touch("a");
    it.press("Escape");
    assert.deepEqual(JSON.parse(it.kept.get("page:a") ?? ""), { n: -5 });
});

test("N3: t waits when there is no picture for a second", () => {
    const it = setUp({ a: page("######", "show('######', t => t)") });
    it.press("Enter");
    it.wait();
    it.wait(60000);
    assert.equal(it.lines[9], "8000");
});

test("P3: a link to a page that is missing leads to a page that says so", () => {
    const it = setUp({ a: page("[x] [y]", 'touch("[x]", "/nowhere"); touch("[y]", "/someone/there")') });
    it.press("Enter");
    it.touch("[x]");
    assert.ok(it.lines.includes("nothing here"));
    it.press("Escape");
    it.touch("[y]");
    assert.ok(it.lines.includes("nothing here"));
    assert.match(it.last, /^\/someone\/there/);
});

test("P7, P15: an address leads to a page of the device, then to an example, with what it says", () => {
    const next = page("####", "show('####', query.key)");
    const it = setUp({ a: page("[x] [y]", 'touch("[x]", "/b?key=one"); touch("[y]", "/c?key=two")'), b: next }, { b: page("no"), c: next });
    it.choose("a");
    it.touch("[x]");
    assert.equal(it.lines[9], "one");
    it.press("Escape");
    it.touch("[y]");
    assert.equal(it.lines[9], "two");
    it.press("Escape", "Escape");
    assert.equal(it.title, "nfox");
});

test("P13: a name has 1 to 40 characters, without some of them", () => {
    assert.equal(wrongName("a name ♥"), null);
    for (const name of ["", "  ", "a/b", "a#", "a?", "a%", "a\\", "a:", "a".repeat(41)]) assert.ok(wrongName(name), name);
    assert.equal(
        freeName("a", name => ["a", "a 2"].includes(name)),
        "a 3",
    );
    assert.equal(
        freeName("b", () => false),
        "b",
    );
});

test("T12: a page plays again when its file is saved, and its last good version stays", () => {
    const it = setUp({ a: page("######", "show('######', t => 'a' + t)") });
    it.press("Enter");
    it.wait();
    it.wait(400);
    it.pages.set("a", { text: page("######", "show('######', t => 'b' + t)"), changed: 5 });
    it.wait(400);
    assert.equal(it.lines[9], "b6400", "t goes on (N4)");
    it.pages.set("a", { text: page("######", "foo("), changed: 6 });
    it.wait(400);
    assert.equal(it.lines[9], "b9600");
    assert.match(it.last, /line 6: SyntaxError/);
    it.pages.set("a", { text: page("######", ""), changed: 7 });
    it.wait(400);
    assert.equal(it.lines[9], "######");
    assert.doesNotMatch(it.last, /line/);
});

test("T20: a page of a site plays again when its text changes", () => {
    const it = setUp({}, { a: page("######", "show('######', 'a')") });
    it.press("Enter");
    it.wait();
    assert.equal(it.lines[9], "a");
    it.device.examples[0].text = page("######", "show('######', 'b')");
    it.wait(400);
    assert.equal(it.lines[9], "b");
});

test("J5: while a page is edited the seed stays, and starting again draws another", () => {
    const text = page("######", "const n = Math.random(); show('######', n)");
    const it = setUp({ a: text });
    it.press("Enter");
    const first = it.shell.play?.seed;
    it.pages.set("a", { text, changed: 5 });
    it.wait(400);
    assert.equal(it.shell.play?.seed, first);
    it.press("m");
    it.choose("start again");
    assert.notEqual(it.shell.play?.seed, first);
});

test("C9: a cell that blinks shows its paper only, half of the time", () => {
    const it = setUp({ a: page("", 'cursor.speed = 1e9; cursor.blink().type("on")') });
    it.press("Enter");
    it.wait();
    it.wait(10);
    assert.equal(it.lines[9], "on");
    it.wait(256);
    assert.equal(it.lines[9], "");
});

test("C10: each byte is held for 1/8000 of a second, without smoothing", () => {
    const samples = new Sound(48000).convert(Uint8Array.of(128, 255, 0));
    assert.equal(samples.length, 18);
    assert.equal(samples[5], 0);
    assert.ok(samples[6] > 0.98 && samples[11] > 0.95);
    assert.ok(samples[12] < -0.9);
    const sound = new Sound(44100);
    let length = 0;
    for (let i = 0; i < 100; i++) length += sound.convert(new Uint8Array(80).fill(128)).length;
    assert.ok(Math.abs(length - 44100) <= 1, `${length}`);
});

test("C11: a constant byte is silence", () => {
    const samples = new Sound(48000).convert(new Uint8Array(8000).fill(255));
    assert.ok(Math.abs(samples[47999]) < 0.001);
});

test("T15: a touch is heard at most 0.2 seconds later", () => {
    const it = setUp({ a: page("a", 'let v = 128; audio = () => v; touch("a", () => { v = 200 })') });
    it.press("Enter");
    it.wait();
    for (let i = 0; i < 20; i++) it.wait(16);
    const { length } = it.heard;
    assert.ok(length > 320 * 8 && length <= 320 * 8 + 1600, `${length}`);
    it.touch("a");
    it.wait(16);
    assert.equal(it.heard.at(-1), 200);
});

test("C12: a page waits for the sound of the device, and is heard from its first byte", () => {
    const it = setUp({ a: page("######", "show('######', t => t); audio = t => t"), b: page("######", "show('######', t => t)") });
    let wait = Infinity;
    it.device.open = () => wait;
    it.choose("a");
    it.wait();
    it.wait(500);
    assert.equal(it.lines[9], "0");
    assert.equal(it.heard.length, 0);
    assert.match(it.last, /opening the sound/);
    wait = 50;
    it.wait(16);
    assert.doesNotMatch(it.last, /opening/);
    assert.deepEqual(it.heard.slice(0, 3), [0, 1, 2]);
    const { length } = it.heard;
    it.wait(40);
    assert.equal(it.lines[9], "0");
    assert.equal(it.heard.length, length, "nothing more is given while t waits");
    it.wait(20);
    assert.equal(it.lines[9], "80");
    assert.deepEqual(
        it.heard,
        Array.from(it.heard, (_, i) => i & 255),
    );

    // Starting again waits again, for 10 seconds at most.
    wait = Infinity;
    it.shell.play?.again();
    it.wait();
    it.wait(9990);
    assert.equal(it.lines[9], "0");
    it.wait(10);
    it.wait(100);
    assert.equal(it.lines[9], "800");

    // A page without sound does not wait.
    it.press("Escape");
    it.choose("b");
    it.wait();
    it.wait(100);
    assert.equal(it.lines[9], "800");
});

test("a field moves and erases with the usual keys", () => {
    /** @param {string} text With | for the caret. @param {string} key @param {{ shift?: boolean, ctrl?: boolean }} [held] */
    const after = (text, key, held) => {
        const at = text.indexOf("|");
        const state = edit({ text: text.replace("|", ""), caret: at, anchor: at }, key, held);
        if (!state) return null;
        const [first, last] = [Math.min(state.caret, state.anchor), Math.max(state.caret, state.anchor)];
        const chosen = first === last ? "|" : `<${state.text.slice(first, last)}>`;
        return state.text.slice(0, first) + chosen + state.text.slice(last);
    };
    assert.equal(after("ab|c", "ArrowLeft"), "a|bc");
    assert.equal(after("ab|c", "ArrowRight", { shift: true }), "ab<c>");
    assert.equal(after("abc\nd|e", "ArrowUp"), "a|bc\nde");
    assert.equal(after("abc|\nde\nf", "ArrowDown"), "abc\nde|\nf");
    assert.equal(after("abc\nd|e", "Home"), "abc\n|de");
    assert.equal(after("a|bc\nde", "End"), "abc|\nde");
    assert.equal(after("one two|", "Backspace", { ctrl: true }), "one |");
    assert.equal(after("a|bc", "Delete"), "a|c");
    assert.equal(after("a|bc", "a", { ctrl: true }), "<abc>");
    assert.equal(after("a|bc", "z"), null);
});

test("the examples that come with nfox run, and are written as nfox writes", () => {
    const folder = new URL("../pages/", import.meta.url);
    /** @type {string[]} */
    const names = JSON.parse(readFileSync(new URL("index.json", folder), "utf8"));
    const examples = Object.fromEntries(names.map(name => [name, readFileSync(new URL(`${name}.js`, folder), "utf8")]));
    const it = setUp({}, examples);
    for (const name of names) {
        assert.deepEqual(readPage(examples[name]).unknown, []);
        it.choose(name);
        for (let i = 0; i < 20; i++) it.wait(100);
        assert.equal(it.shell.play?.message, "", name);
        assert.ok(it.shell.play?.engine?.columns === 40, `${name} fits a phone`);
        it.press("Escape");
    }
});

/** Opens one of the tools that come with nfox. @param {string} name @param {Record<string, string>} [own] */
const openTool = (name, own) => {
    const it = setUp(own, { [name]: readFileSync(new URL(`../pages/${name}.js`, import.meta.url), "utf8") });
    it.device.grid = () => ({ columns: 40, rows: 30 });
    it.choose(name);
    it.wait(16);
    return it;
};
/** Accepts what is asked, and gives the page that is kept. @param {ReturnType<typeof setUp>} it @param {string} answer */
const accept = (it, answer) => {
    it.wait(16);
    it.choose(answer);
    if (answer.startsWith("save")) it.press("Enter");
    it.wait(16);
    it.wait(16);
};

test("E6, O1: a page is drawn with the tool that draws, and its code stays", () => {
    const text = `/* nfox 1 */\n/* drawing\n  fox\n\n *∕\n*/\ntouch("fox", "/a")\n\n/* ink\n  eee\n*/\n/* paper\n  111\n*/\n`;
    const it = openTool("draw", { night: text });
    it.touch("[open]");
    accept(it, "night");
    assert.equal(it.lines[2], "*/");
    it.touch("[save]");
    accept(it, 'replace "night"');
    assert.equal(it.pages.get("night")?.text, text, "a page that is only opened does not change");
    // The first cell of the page is at the top of the screen: 28 lines in 29.
    it.shell.down(2, 1);
    it.shell.move(4, 1);
    it.shell.up(4, 1);
    it.touch("[text]");
    it.shell.down(6, 0);
    it.shell.up(6, 0);
    it.shell.type("hi\nyou");
    it.wait(16);
    it.touch("[save]");
    accept(it, 'replace "night"');
    const drawn = `/* nfox 1 */\n/* drawing\n  fox hi\n  ███ you\n *∕\n*/\ntouch("fox", "/a")\n\n/* ink\n  eee\n*/\n/* paper\n  111\n*/\n`;
    assert.equal(it.pages.get("night")?.text, drawn);
    it.touch("[undo]");
    it.touch("[undo]");
    it.touch("[fill]");
    it.shell.down(3, 0);
    it.shell.up(3, 0);
    it.touch("[undo]");
    it.touch("[save]");
    accept(it, 'replace "night"');
    assert.deepEqual(
        readPage(it.pages.get("night")?.text ?? "").lines.map(line => line.trimEnd()),
        ["  fox", "", " */"],
    );
});

test("F35, F37: the tool that draws keeps the header, and the place of the drawing", () => {
    const text = "/* nfox 1\nauthor: fox\n*/\nlet a = 1\n/* drawing\nab\n*/\nlet b = 2\n";
    const it = openTool("draw", { night: text });
    it.touch("[open]");
    accept(it, "night");
    it.shell.down(1, 0);
    it.shell.up(1, 0);
    it.touch("[save]");
    accept(it, 'replace "night"');
    assert.equal(it.pages.get("night")?.text, text.replace("ab", "a█"));
});

test("E6, O1: a page is written and played with the tool that writes code", () => {
    const it = openTool("code");
    it.touch("hello");
    it.press("End");
    it.shell.type(" ♥");
    it.wait(16);
    it.touch("[play]");
    it.wait(16);
    assert.ok(it.lines.includes("save it first"));
    it.touch("[save]");
    accept(it, "save it under a new name");
    assert.equal(it.pages.get("page")?.text, '/* nfox 1 */\n/* drawing\n\n  hello ♥\n\n*/\nink("hello", 14)\n');
    it.touch("[play]");
    it.wait(16);
    assert.match(it.last, /^page /);
    it.press("Escape");
    it.wait(16);
    assert.match(it.lines.join("\n"), /page {3}line 4 of 8, column 10/);
    it.touch("[undo]");
    it.wait(16);
    assert.equal(it.lines[4], "hello");
});

for (const name of ["code", "draw"])
    test(`E13, N43: the tool ${name} goes on with the page of the last time, and saves it in its place`, () => {
        const text = "/* nfox 1 */\n/* drawing\nabc\n*/\n";
        const it = openTool(name, { night: text });
        const again = () => {
            it.press("Escape", "Escape");
            it.choose(name);
            it.wait(16);
            it.wait(16);
        };
        const change = () => {
            if (name === "code") {
                it.touch("abc");
                it.shell.type("█");
            } else {
                it.shell.down(0, 0);
                it.shell.up(0, 0);
            }
            it.wait(600);
        };
        it.touch("[open]");
        accept(it, "night");
        again();
        assert.match(it.lines.join("\n"), /night {3}/);
        // Without a change of its own, the tool shows the page as it is now.
        it.device.store.write("night", text.replace("abc", "abcd"));
        again();
        assert.match(it.lines.join("\n"), /abcd/);
        change();
        const changed = it.lines.find(line => /█.*bcd/.test(line));
        assert.ok(changed);
        again();
        assert.ok(it.lines.includes(changed), "what was not saved is still there");
        assert.doesNotMatch(it.lines.join("\n"), /changed since/);
        it.touch("[save]");
        accept(it, 'replace "night"');
        assert.deepEqual([...it.pages.keys()], ["night"]);
        assert.match(it.pages.get("night")?.text ?? "", /█/);
        again();
        change();
        // Another tool changes the page meanwhile.
        it.device.store.write("night", text);
        again();
        assert.match(it.lines.join("\n"), /the page changed since/);
        assert.match(it.lines.join("\n"), /█/);
    });
