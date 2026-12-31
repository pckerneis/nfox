// A device for the tests of the shell: its clock and its pages are in memory.
import { CHARS } from "../src/engine/characters.js";
import { quickjs } from "../src/node/quickjs.js";
import { Shell } from "../src/shell/shell.js";
import { DATE } from "./play.js";

/** @import { Device } from "../src/shell/shell.js" */

/** @param {Record<string, string>} [own] @param {Record<string, string>} [examples] */
export function setUp(own = {}, examples = {}) {
    const pages = new Map(Object.entries(own).map(([name, text], i) => [name, { text, changed: DATE + i }]));
    /** @type {Map<string, string>} */
    const kept = new Map();
    /** @type {string[]} */
    const copied = [];
    /** @type {string[]} */
    const visited = [];
    /** @type {number[]} */
    const heard = [];
    let time = 0;
    let seed = 0;
    /** @type {Device} */
    const device = {
        module: quickjs,
        store: {
            list: () => [...pages].map(([name, { changed }]) => ({ name, changed })),
            read: name => pages.get(name)?.text ?? null,
            write(name, text) {
                pages.set(name, { text, changed: DATE + 1000 + time });
                return true;
            },
            has: name => pages.has(name),
            rename(name, to) {
                const page = pages.get(name);
                if (page) pages.set(to, page);
                pages.delete(name);
                const memory = kept.get(`page:${name}`);
                if (memory) kept.set(`page:${to}`, memory);
                kept.delete(`page:${name}`);
            },
            remove(name) {
                pages.delete(name);
                kept.delete(`page:${name}`);
            },
            stamp: name => pages.get(name)?.changed ?? null,
            memory: key => kept.get(key) ?? null,
            remember(key, text) {
                if (text === null) kept.delete(key);
                else kept.set(key, text);
                return true;
            },
        },
        examples: Object.entries(examples).map(([name, text]) => ({ name, text })),
        grid: pad => ({ columns: 60, rows: 20, ...(pad ? { pad: { beside: false, columns: 6, rows: 3 } } : {}) }),
        now: () => time,
        date: () => DATE + time,
        offset: () => 0,
        seed: () => ++seed,
        async copy(text) {
            copied.push(text);
            return true;
        },
        async visit(address) {
            visited.push(address);
            return true;
        },
        play: bytes => heard.push(...bytes),
        notes: [],
        quit: null,
    };
    const shell = new Shell(device);
    const it = {
        shell,
        device,
        pages,
        kept,
        copied,
        visited,
        heard,
        /** Lets time go, with a picture at the end. @param {number} [ms] */
        wait(ms = 0) {
            time += ms;
            shell.frame();
        },
        /** The lines on screen. */
        get lines() {
            const screen = shell.frame();
            return Array.from({ length: screen.rows }, (_, y) => screen.line(y, CHARS).trim());
        },
        /** The first line that is not empty: the title of a list or of a question. */
        get title() {
            return it.lines.find(line => line !== "") ?? "";
        },
        /** The last line. */
        get last() {
            return it.lines.at(-1) ?? "";
        },
        /** Presses keys, one after the other. @param {...string} keys */
        press(...keys) {
            for (const key of keys) {
                shell.key({ key, down: true });
                shell.key({ key, down: false });
            }
        },
        /** Chooses something in a list, by the start of its label. @param {string} label */
        choose(label) {
            const y = it.lines.findIndex(line => line.startsWith(label));
            if (y < 0) throw new Error(`no "${label}" in:\n${it.lines.join("\n")}`);
            shell.down(3, y);
            shell.up(3, y);
        },
        /** Touches a text of the page. @param {string} text */
        touch(text) {
            const screen = shell.frame();
            for (let y = 0; y < screen.rows - 1; y++) {
                const x = screen.line(y, CHARS).indexOf(text);
                if (x < 0) continue;
                shell.down(x, y);
                shell.up(x, y);
                return;
            }
            throw new Error(`no "${text}" on screen`);
        },
        /** Lets promises go on. */
        settle: () => new Promise(resolve => setTimeout(resolve, 20)),
    };
    return it;
}
