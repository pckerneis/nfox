// The site: how it draws, what it keeps, what is typed, and what a finger does.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { sizeFor } from "../src/shell/fit.js";
import { Pad } from "../src/shell/pad.js";
import { Screen } from "../src/shell/screen.js";
import { changed, drawLines } from "../src/site/pixels.js";
import { Speaker } from "../src/site/speaker.js";
import { openStore } from "../src/site/store.js";
import { difference } from "../src/site/typing.js";
import { layOut } from "../src/site/view.js";
import { FONT } from "../src/terminal/images.js";
import { setUp } from "./device.js";

const root = new URL("../", import.meta.url);
/** @param {string} path */
const read = path => readFileSync(new URL(path, root), "utf8");

/** @param {number} [room] How many characters fit. */
const storage = (room = Infinity) => {
    /** @type {Map<string, string>} */
    const kept = new Map();
    return /** @type {Storage} */ ({
        get length() {
            return kept.size;
        },
        key: i => [...kept.keys()][i] ?? null,
        getItem: key => kept.get(key) ?? null,
        setItem(key, text) {
            if (text.length > room) throw new Error("full");
            kept.set(key, text);
        },
        removeItem: key => void kept.delete(key),
        clear: () => kept.clear(),
    });
};

test("E2: the site draws the font of nfox to the pixel, and only the lines that changed", () => {
    const screen = new Screen(3, 2);
    screen.write(1, 1, "A", 14 + 16);
    const pixels = new Uint32Array(3 * 2 * 128);
    drawLines(pixels, FONT, screen, 0, 2);
    for (let y = 0; y < 16; y++)
        for (let x = 0; x < 8; x++) {
            const set = FONT[65 * 16 + y] & (128 >> x);
            assert.equal(pixels[(16 + y) * 24 + 8 + x], set ? 0xff55ffff : 0xffaa0000);
        }
    const next = new Screen(3, 2);
    next.write(1, 1, "B", 14 + 16);
    assert.deepEqual(changed(null, screen), { from: 0, to: 2 });
    assert.deepEqual(changed(screen, next), { from: 1, to: 2 });
    assert.deepEqual(changed(next, next), { from: 2, to: 0 });
});

test("E7: all that the site needs is kept to open without a network", () => {
    const [, list] = /const FILES = (\[[\s\S]*?\]);/.exec(read("offline.js")) ?? [];
    const files = new Set(/** @type {string[]} */ (runInNewContext(list)));
    const code = new Set(["src/site/main.js", "src/site/queue.js"]);
    for (const file of code)
        for (const [, to] of read(file).matchAll(/^import .*from "(\..*?)";$/gm))
            code.add(new URL(to, new URL(file, root)).href.slice(root.href.length));
    const names = /** @type {string[]} */ (JSON.parse(read("pages/index.json")));
    const shown = [...read("index.html").matchAll(/(?:href|src)="(.*?)"/g)].map(([, file]) => file);
    const needed = new Set(["./", ...shown, "spec/font.hex", "vendor/quickjs/quickjs.wasm", "pages/index.json"]);
    for (const file of [...code, ...names.map(name => `pages/${name}.js`)]) needed.add(file);
    assert.deepEqual([...files].sort(), [...needed].sort());
    for (const file of files) assert.ok(existsSync(new URL(file, root)), file);
});

test("E5: the browser keeps the pages of the person, and what they keep", () => {
    const store = openStore(storage(50), () => 1000);
    assert.ok(store.write("night", "one\ntwo"));
    assert.ok(store.write("a page", ""));
    assert.deepEqual(store.list(), [
        { name: "night", changed: 1000 },
        { name: "a page", changed: 1000 },
    ]);
    assert.deepEqual([store.read("night"), store.read("a page"), store.read("no")], ["one\ntwo", "", null]);
    const stamp = store.stamp("night");
    store.write("night", "three");
    assert.notEqual(store.stamp("night"), stamp);
    assert.equal(store.write("night", "x".repeat(100)), false);
    assert.equal(store.read("night"), "three");
    store.remember("page:night", "{}");
    store.rename("night", "day");
    assert.deepEqual(
        [store.has("night"), store.read("day"), store.memory("page:day"), store.memory("page:night")],
        [false, "three", "{}", null],
    );
    store.remove("day");
    assert.deepEqual([store.has("day"), store.memory("page:day")], [false, null]);
});

test("E8: only the zoom of the browser changes the size of characters", () => {
    const phone = { width: 1170, height: 1992, seen: 1992, ratio: 3 };
    assert.deepEqual(layOut(false, phone), { columns: 48, rows: 41, scale: 3 });
    // Neither buttons nor the keyboard of the phone change it.
    assert.equal(layOut(true, phone).scale, 3);
    assert.deepEqual(layOut(false, { ...phone, seen: 1000 }), { columns: 48, rows: 20, scale: 3 });
    const desk = { width: 1280, height: 800, seen: 800, ratio: 1 };
    assert.deepEqual(layOut(false, desk), { columns: 160, rows: 50, scale: 1 });
    assert.deepEqual(layOut(false, { ...desk, width: 640 }), { columns: 80, rows: 50, scale: 1 });
    assert.deepEqual(layOut(false, { ...desk, ratio: 2 }), { columns: 80, rows: 25, scale: 2 });
});

test("E21: the author of a site chooses the size of characters, that a small screen lowers", () => {
    /** @param {number} size @param {number} side */
    const on = (size, side) => sizeFor(size, side);
    assert.deepEqual([on(16, 1080), on(24, 1080), on(32, 1080), on(100, 1080)], [16, 24, 32, 36]);
    assert.deepEqual([on(100, 4000), on(32, 390), on(32, 720)], [64, 16, 24]);
    const desk = { width: 1280, height: 800, seen: 800, ratio: 1, size: 32 };
    assert.deepEqual(layOut(false, desk), { columns: 80, rows: 25, scale: 2 });
    assert.equal(layOut(false, { ...desk, ratio: 2 }).scale, 4);
    assert.equal(layOut(false, { ...desk, ratio: 2, size: 24 }).scale, 3);
});

test("E21: every screen shows the columns that the author of a site asks for", () => {
    /** @param {number} side @param {number} ratio @param {number} columns */
    const seen = (side, ratio, columns) => {
        const width = Math.floor(side * ratio);
        const { scale, ...grid } = layOut(false, { width, height: 2000, seen: 2000, ratio, size: 24, least: { columns, side } });
        assert.ok(grid.columns * 8 * scale <= width + 0.01, `${side} ${ratio} ${columns}`);
        return { columns: grid.columns, isWhole: Number.isInteger(scale) };
    };
    // A whole number, as long as it loses little.
    assert.deepEqual(seen(390, 3, 48), { columns: 48, isWhole: true });
    assert.deepEqual(seen(390, 3, 40), { columns: 48, isWhole: true });
    assert.deepEqual(seen(430, 3, 48), { columns: 53, isWhole: true });
    // Otherwise, exactly the columns.
    for (const [side, ratio] of [
        [375, 2],
        [360, 3],
        [393, 2.75],
        [412, 2.625],
    ])
        assert.deepEqual(seen(side, ratio, 48), { columns: 48, isWhole: false });
    for (let side = 320; side < 1000; side += 7)
        for (const ratio of [1, 1.5, 2, 2.625, 3])
            for (const columns of [20, 45, 60, 77])
                if (side * ratio >= columns * 8) assert.ok(seen(side, ratio, columns).columns >= columns);
    // A large screen keeps the size that was chosen, and one with too few pixels gets the smallest.
    assert.deepEqual(seen(1440, 2, 48), { columns: 120, isWhole: true });
    assert.deepEqual(seen(390, 1, 80), { columns: 48, isWhole: true });
    // The zoom of the browser enlarges all the same.
    const phone = { width: 750, height: 1334, seen: 1334, size: 24, least: { columns: 48, side: 375 } };
    assert.equal(layOut(false, { ...phone, ratio: 4 }).scale, 2 * layOut(false, { ...phone, ratio: 2 }).scale);
});

test("E10: buttons are under the page, or on both sides of it, and a finger finds them", () => {
    const high = layOut(true, { width: 1170, height: 1992, seen: 1992, ratio: 3 });
    assert.deepEqual(high.pad, { beside: false, columns: 6, rows: 3 });
    const wide = layOut(true, { width: 2250, height: 1020, seen: 1020, ratio: 3 });
    assert.ok(wide.pad?.beside && wide.columns - 6 * wide.pad.columns >= 40);
});

test("E10: the pad has only the buttons that are read, and two between two arrows", () => {
    const pad = new Pad({ columns: 6, rows: 3 }, 10, 48, ["up", "left", "a"]);
    const screen = new Screen(48, 20);
    pad.draw(screen, new Set());
    const chars = [...screen.chars].filter(code => code === 65 || code === 66 || (code >= 24 && code <= 27));
    assert.deepEqual(chars.sort(), [24, 27, 65]);
    assert.deepEqual(pad.at(8, 11), ["up"]);
    assert.deepEqual(pad.at(1, 14), ["left"]);
    assert.deepEqual(pad.at(3, 11), ["left", "up"]);
    assert.deepEqual(pad.at(16, 14), [], "right is not read");
    assert.deepEqual(pad.at(44, 13), ["a"]);
    assert.deepEqual([pad.at(30, 14), pad.at(8, 5)], [null, null]);
});

test("E10: fingers hold buttons, one each, and slide from one to the other", () => {
    const code = "const names = ['up', 'left', 'a']; show('##########', () => names.filter(name => button[name]).join())";
    const it = setUp({ a: `/* nfox 1 */\n/* drawing\n##########\n*/\n${code}` });
    Object.assign(it.device, { touch: true });
    it.choose("a");
    it.wait();
    it.wait(16);
    const { shell } = it;
    const seen = () => {
        it.wait(50);
        return it.lines.find(line => /^[a-z,]*$/.test(line) && line !== "") ?? "";
    };
    // The pad starts 9 lines above the 3 of the shell.
    shell.down(8, 9, 1);
    shell.down(56, 11, 2);
    assert.equal(seen(), "up,a");
    shell.move(2, 12, 1);
    assert.equal(seen(), "left,a");
    shell.up(56, 11, 2);
    assert.equal(seen(), "left");
    shell.up(2, 12, 1);
    assert.equal(seen(), "");
    shell.down(3, 17, 1);
    shell.up(3, 17, 1);
    assert.ok(
        it.lines.some(line => line.startsWith("go on")),
        "the shell has three lines",
    );
    assert.ok(it.lines.includes("touch here to go back"));
});

test("E5: a finger moves the list, and a touch opens a page", () => {
    const it = setUp(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`page ${i}`, "/* nfox 1 */\n/* drawing\nhello\n*/"])));
    Object.assign(it.device, { touch: true });
    const { shell } = it;
    const before = it.lines[5];
    shell.down(5, 13);
    for (const y of [12, 11, 10, 9, 8, 7]) shell.move(5, y);
    shell.up(5, 7);
    assert.ok(shell.isHome);
    assert.notEqual(it.lines[5], before);
    const chosen = it.lines[7];
    shell.down(5, 7);
    shell.up(5, 7);
    assert.ok(it.lines.some(line => line === "hello"));
    assert.ok(chosen.startsWith(shell.play?.source.name ?? "?"));
});

test("N51: what changes in the field of the browser is typed", () => {
    assert.deepEqual(difference("  bon", "  bonj"), { erased: 0, typed: "j" });
    assert.deepEqual(difference("  bonjuor", "  bonjour "), { erased: 3, typed: "our " });
    assert.deepEqual(difference("  ", " "), { erased: 1, typed: "" });
});

test("C10: the queue of the browser plays all the samples in order, and drops what is late", () => {
    /** @type {any} */
    let Queue;
    runInNewContext(read("src/site/queue.js"), {
        AudioWorkletProcessor: class {
            port = {};
        },
        registerProcessor: (/** @type {string} */ _name, /** @type {any} */ queue) => {
            Queue = queue;
        },
        sampleRate: 1000,
    });
    const queue = new Queue();
    const play = () => {
        const output = new Float32Array(8);
        queue.process([], [[output]]);
        return [...output];
    };
    queue.port.onmessage({ data: Float32Array.of(1, 2, 3) });
    queue.port.onmessage({ data: Float32Array.of(4, 5, 6, 7, 8, 9) });
    assert.deepEqual(play(), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(play(), [9, 0, 0, 0, 0, 0, 0, 0]);
    queue.port.onmessage({ data: Float32Array.from({ length: 300 }, (_, i) => i) });
    assert.equal(play()[0], 200);
});

test("C12: in a browser, a page waits for the sound once the person did something", async context => {
    const before = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
    context.after(() => {
        if (before) Object.defineProperty(globalThis, "AudioContext", before);
        else Reflect.deleteProperty(globalThis, "AudioContext");
    });
    Object.assign(globalThis, {
        AudioContext: class {
            state = "suspended";
            audioWorklet = { addModule: () => Promise.reject(new Error("no")) };
        },
    });
    const speaker = new Speaker();
    assert.equal(speaker.open(), 0);
    assert.ok(speaker.isMute);
    speaker.wake();
    assert.ok(!speaker.isMute);
    assert.equal(speaker.open(), Infinity);
    // It cannot play: nothing waits any more.
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(speaker.open(), 0);
});

test("C13: an iPhone in silent mode plays a page with sound, and music goes on without one", context => {
    let now = 0;
    context.mock.method(performance, "now", () => now);
    const sound = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
    const before = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    context.after(() => {
        if (before) Object.defineProperty(globalThis, "navigator", before);
        else Reflect.deleteProperty(globalThis, "navigator");
        if (sound) Object.defineProperty(globalThis, "AudioContext", sound);
        else Reflect.deleteProperty(globalThis, "AudioContext");
    });
    Object.assign(globalThis, {
        AudioContext: class {
            state = "running";
            audioWorklet = { addModule: () => new Promise(() => {}) };
        },
    });
    const audioSession = { type: "auto" };
    Object.defineProperty(globalThis, "navigator", { value: { audioSession }, configurable: true });
    const speaker = new Speaker();
    speaker.wake();
    assert.equal(audioSession.type, "auto");
    speaker.open();
    assert.equal(audioSession.type, "playback");
    now = 500;
    speaker.wake();
    assert.equal(audioSession.type, "playback");
    now = 5000;
    speaker.wake();
    assert.equal(audioSession.type, "auto");
    // Other browsers do not have it.
    Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
    assert.equal(speaker.open(), Infinity);
});
