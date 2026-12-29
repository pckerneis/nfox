// From the bytes that a terminal sends to keys, texts and gestures.

/** @import { Key } from "../shell/shell.js" */

/**
 * @typedef {{ kind: "key", key: Key }
 *     | { kind: "text", text: string }
 *     | { kind: "mouse", action: "down" | "move" | "up" | "wheel", x: number, y: number, dx: number, dy: number }
 *     | { kind: "answer", name: "keyboard" | "attributes" | "graphics" | "cell" | "pixels", values: number[], ok: boolean }
 *     | { kind: "focus", on: boolean }
 *     | { kind: "quit" }} Input
 */

/** The last letter of a sequence, or its number before `~`. @type {Record<string, string>} */
const KEYS = {
    A: "ArrowUp",
    B: "ArrowDown",
    C: "ArrowRight",
    D: "ArrowLeft",
    H: "Home",
    F: "End",
    Z: "Tab",
    1: "Home",
    3: "Delete",
    4: "End",
    5: "PageUp",
    6: "PageDown",
    7: "Home",
    8: "End",
};
/** The last ones are on the number pad, as the keyboard protocol of kitty numbers them. @type {Record<number, string>} */
const CODES = {
    8: "Backspace",
    9: "Tab",
    13: "Enter",
    27: "Escape",
    127: "Backspace",
    57414: "Enter",
    57417: "ArrowLeft",
    57418: "ArrowRight",
    57419: "ArrowUp",
    57420: "ArrowDown",
    57421: "PageUp",
    57422: "PageDown",
};

/**
 * The place of a letter on a keyboard, when the terminal only says which letter it is. X is at the same place on most
 * keyboards, and what is on its left is Z, W or Y (E10).
 * @type {Record<string, string>}
 */
const PLACES = { x: "KeyX", " ": "Space", z: "KeyZ", w: "KeyZ", y: "KeyZ" };
/** The same, when it says which key of an American keyboard is at that place. @type {Record<string, string>} */
const TRUE_PLACES = { x: "KeyX", " ": "Space", z: "KeyZ" };

/** @param {number} code @param {number} [base] The key of an American keyboard at the same place. */
function named(code, base) {
    const key = CODES[code] ?? (code >= 32 && (code < 57344 || code > 63743) ? String.fromCodePoint(code) : "");
    return { key, place: base ? TRUE_PLACES[String.fromCodePoint(base)] : PLACES[key.toLowerCase()] };
}

/** @param {Key} key @returns {Input[]} */
const press = key => [{ kind: "key", key }];

const PASTE_END = "\x1b[201~";

export class InputReader {
    constructor() {
        /** @private What is not whole yet. */
        this.rest = "";
        /** @private @type {string | null} */
        this.pasted = null;
        /** @private */
        this.decoder = new TextDecoder();
    }

    /** @param {Uint8Array} bytes @returns {Input[]} */
    read(bytes) {
        this.rest += this.decoder.decode(bytes, { stream: true });
        /** @type {Input[]} */
        const inputs = [];
        while (this.rest !== "") {
            const length = this.next(inputs);
            if (length === 0) break;
            this.rest = this.rest.slice(length);
        }
        return inputs;
    }

    /** Whether something is not whole: if nothing more comes, `flush` reads it. */
    get isWaiting() {
        return this.rest !== "" && this.pasted === null;
    }

    /** Nothing more came: a lone escape is the key Escape. @returns {Input[]} */
    flush() {
        if (!this.isWaiting) return [];
        const isEscape = this.rest === "\x1b";
        this.rest = "";
        return isEscape ? press({ key: "Escape", down: true }) : [];
    }

    /** @param {Input[]} inputs @returns {number} How much was read. @private */
    next(inputs) {
        const { rest } = this;
        if (this.pasted !== null) {
            const end = rest.indexOf(PASTE_END);
            if (end < 0) {
                // The mark of the end may be cut in two.
                const last = rest.lastIndexOf("\x1b");
                const length = last >= 0 && PASTE_END.startsWith(rest.slice(last)) ? last : rest.length;
                this.pasted += rest.slice(0, length);
                return length;
            }
            inputs.push({ kind: "text", text: this.pasted + rest.slice(0, end) });
            this.pasted = null;
            return end + PASTE_END.length;
        }
        if (rest[0] !== "\x1b") {
            const [char] = rest;
            inputs.push(...plain(char));
            return char.length;
        }
        const control = /^\x1b\[([<>?]?)([\d;:]*)[ -/]*([@-~])/.exec(rest);
        if (control) {
            const [all, mark, numbers, last] = control;
            if (last === "~" && numbers === "200") this.pasted = "";
            else inputs.push(...sequence(mark, numbers, last));
            return all.length;
        }
        const single = /^\x1bO([A-Z])/.exec(rest);
        if (single) {
            if (KEYS[single[1]]) inputs.push(...press({ key: KEYS[single[1]], down: true }));
            return single[0].length;
        }
        const long = /^\x1b([_P\]])([\s\S]*?)(?:\x1b\\|\x07)/.exec(rest);
        if (long) {
            if (long[1] === "_") inputs.push({ kind: "answer", name: "graphics", values: [], ok: long[2].endsWith(";OK") });
            return long[0].length;
        }
        if (/^\x1b(?:$|O$|\[[\d;:<>?]*[ -/]*$|[_P\]])/.test(rest)) return 0;
        // Alt and a key: it means nothing here.
        return 1 + [...rest][1].length;
    }
}

/** @param {string} char @returns {Input[]} */
function plain(char) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 3) return [{ kind: "quit" }];
    if (code === 10) return press({ key: "Enter", down: true });
    if (CODES[code]) return press({ key: CODES[code], down: true });
    if (code < 27) return press({ key: String.fromCharCode(code + 96), ctrl: true, down: true });
    if (code < 32) return [];
    return [...press({ ...named(code), down: true }), { kind: "text", text: char }];
}

/** @param {string} mark @param {string} numbers @param {string} last @returns {Input[]} */
function sequence(mark, numbers, last) {
    const parts = numbers.split(";").map(part => part.split(":").map(Number));
    /** @param {number} i @param {number} [j] */
    const at = (i, j = 0) => parts[i]?.[j] || 0;
    if (mark === "<") {
        if (last !== "M" && last !== "m") return [];
        const [button, x, y] = [at(0), at(1) - 1, at(2) - 1];
        /** @param {"down" | "move" | "up" | "wheel"} action @returns {Input[]} */
        const mouse = (action, dx = 0, dy = 0) => [{ kind: "mouse", action, x, y, dx, dy }];
        const by = button & 1 ? 1 : -1;
        if (button & 64) return button & 2 ? mouse("wheel", by, 0) : mouse("wheel", 0, by);
        if ((button & 3) !== 0) return [];
        return mouse(button & 32 ? "move" : last === "M" ? "down" : "up");
    }
    if (mark === "?" && last === "u") return [{ kind: "answer", name: "keyboard", values: [at(0)], ok: true }];
    if (mark === "?" && last === "c") return [{ kind: "answer", name: "attributes", values: [], ok: true }];
    if (mark === "?" && last === "y" && at(0) === 1016)
        return [{ kind: "answer", name: "pixels", values: [], ok: at(1) === 1 || at(1) === 2 }];
    if (mark !== "") return [];
    if (last === "t") return at(0) === 6 ? [{ kind: "answer", name: "cell", values: [at(2), at(1)], ok: true }] : [];
    if (numbers === "" && (last === "I" || last === "O")) return [{ kind: "focus", on: last === "I" }];

    const held = Math.max(0, at(1) - 1);
    const down = at(1, 1) !== 3;
    const shift = (held & 1) !== 0 || last === "Z";
    const ctrl = (held & 4) !== 0;
    if (last !== "u") {
        const key = KEYS[last === "~" ? at(0) : last];
        return key ? press({ key, shift, ctrl, down }) : [];
    }
    const code = at(0);
    if (ctrl && code === 99) return down ? [{ kind: "quit" }] : [];
    const { key, place } = named(code, at(0, 2) || undefined);
    if (key === "") return [];
    const inputs = press({ key, place, shift, ctrl, down });
    const typed = (parts[2] ?? []).filter(n => n >= 32);
    if (down && typed.length > 0) inputs.push({ kind: "text", text: String.fromCodePoint(...typed) });
    return inputs;
}
