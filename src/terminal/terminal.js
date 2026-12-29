// The terminal: what it can do, what the person does in it, and what it shows.

import { CELL, scaleFor } from "../shell/fit.js";
import { CharacterPainter } from "./characters.js";
import { ImagePainter } from "./images.js";
import { InputReader } from "./input.js";

/** @import { Screen } from "../shell/screen.js" */
/** @import { Input } from "./input.js" */

/** How long the terminal has to say what it can do, in milliseconds. */
const PATIENCE = 500;
/** After an escape, how long to wait for the rest of a sequence. */
const ESCAPE_WAIT = 40;
/** How long a key is held, in a terminal that does not say when it is let go (T8). */
const HOLD = 150;

const ENTER = [
    "\x1b[?1049h", // another screen, that leaves the first one as it was
    "\x1b[?25l", // no cursor
    "\x1b[?2004h", // says what is pasted
    "\x1b[?1004h", // says when it is in front
    "\x1b[?1002h\x1b[?1006h", // the mouse
    "\x1b[>31u", // all that the keyboard does, in the protocol of kitty
].join("");
const LEAVE = "\x1b[<u\x1b[?1016l\x1b[?1006l\x1b[?1002l\x1b[?1004l\x1b[?2004l\x1b[0m\x1b[?25h\x1b[?1049l";
const QUESTIONS = "\x1b[?u\x1b[?1016$p\x1b[16t\x1b_Gi=9,s=1,v=1,a=q,t=d,f=24;AAAA\x1b\\\x1b[c";

export class Terminal {
    /**
     * @param {import("node:tty").ReadStream} input
     * @param {import("node:tty").WriteStream} output
     * @param {NodeJS.ProcessEnv} environment
     */
    constructor(input, output, environment) {
        /** @private */
        this.input = input;
        /** @private */
        this.output = output;
        /** @private */
        this.reader = new InputReader();
        this.hasReleases = false;
        this.hasImages = false;
        /** @private Whether the mouse is told in pixels. */
        this.inPixels = false;
        /** @private The size of a cell of the terminal, in pixels. */
        this.cell = { width: 0, height: 0 };
        /** @private */
        this.scale = 1;
        /** @private */
        this.place = { x: 0, y: 0 };
        const { COLORTERM = "", TERM = "" } = environment;
        /** @private */
        this.characters = new CharacterPainter(/truecolor|24bit/.test(COLORTERM) || /direct|kitty|ghostty|alacritty|foot/.test(TERM));
        /** @private */
        this.images = new ImagePainter();
        /** What to do with what the person does. @type {(input: Input) => void} */
        this.listen = () => {};
        /** @private @type {Map<string, NodeJS.Timeout>} */
        this.held = new Map();
        /** @private @type {NodeJS.Timeout | undefined} */
        this.escape = undefined;
    }

    /** Takes the screen, and asks the terminal what it can do. */
    async start() {
        this.input.setRawMode(true);
        this.input.on("data", bytes => this.read(bytes));
        this.output.on("resize", () => {
            this.characters.forget();
            this.images.forget();
            this.output.write("\x1b[16t");
        });
        this.output.write(ENTER);
        await new Promise(resolve => {
            const timer = setTimeout(resolve, PATIENCE);
            this.answered = () => {
                clearTimeout(timer);
                resolve(undefined);
            };
            this.output.write(QUESTIONS);
        });
        if (this.hasImages && this.inPixels) this.output.write("\x1b[?1016h");
    }

    stop() {
        for (const timer of this.held.values()) clearTimeout(timer);
        clearTimeout(this.escape);
        if (this.hasImages) this.output.write("\x1b_Ga=d,d=A,q=2\x1b\\");
        this.output.write(LEAVE);
        this.input.setRawMode(false);
        this.input.pause();
    }

    /** @param {Uint8Array} bytes @private */
    read(bytes) {
        clearTimeout(this.escape);
        for (const input of this.reader.read(bytes)) this.take(input);
        if (this.reader.isWaiting)
            this.escape = setTimeout(() => {
                for (const input of this.reader.flush()) this.take(input);
            }, ESCAPE_WAIT);
    }

    /** @param {Input} input @private */
    take(input) {
        if (input.kind === "answer") {
            if (input.name === "keyboard") this.hasReleases = (input.values[0] & 2) !== 0;
            else if (input.name === "pixels") this.inPixels = input.ok;
            else if (input.name === "cell") this.cell = { width: input.values[0], height: input.values[1] };
            else if (input.name === "graphics") this.graphics = input.ok;
            else this.answered?.();
            this.hasImages = this.graphics === true && this.cell.width > 0 && this.cell.height > 0;
            return;
        }
        if (input.kind === "mouse") return this.listen({ ...input, ...this.cellAt(input.x, input.y) });
        this.listen(input);
        if (input.kind === "key" && !this.hasReleases) {
            const { key, place } = input.key;
            const name = place ?? key;
            clearTimeout(this.held.get(name));
            this.held.set(
                name,
                setTimeout(() => this.listen({ kind: "key", key: { key, place, down: false } }), HOLD),
            );
        }
    }

    /** @private What an image can cover, in pixels. */
    get space() {
        return { width: this.output.columns * this.cell.width, height: this.output.rows * this.cell.height };
    }

    /** From what the mouse says to a cell of the screen of nfox. @param {number} x @param {number} y @private */
    cellAt(x, y) {
        if (!this.hasImages) return { x, y };
        const { width, height } = this.cell;
        const across = (this.inPixels ? x : (x + 0.5) * width) - this.place.x * width;
        const down = (this.inPixels ? y : (y + 0.5) * height) - this.place.y * height;
        return { x: Math.floor(across / (CELL.width * this.scale)), y: Math.floor(down / (CELL.height * this.scale)) };
    }

    /** How many cells the screen has. @param {{ columns: number, rows: number } | null} page */
    grid(page) {
        const { columns, rows } = this.output;
        if (!this.hasImages) return { columns, rows };
        const { width, height } = this.space;
        // Large cells are those of a screen with small pixels.
        const least = Math.max(1, Math.round(this.cell.height / 24));
        this.scale = Math.max(1, Math.floor(scaleFor(page ?? { columns: 40, rows: 20 }, { width, height }, least)));
        return {
            columns: Math.max(1, Math.floor(width / (CELL.width * this.scale))),
            rows: Math.max(2, Math.floor(height / (CELL.height * this.scale))),
        };
    }

    /** @param {Screen} screen */
    show(screen) {
        // What the terminal has not read yet would only make it later.
        if (this.output.writableNeedDrain) return;
        let out;
        if (this.hasImages) {
            const { width, height } = this.space;
            this.place = {
                x: Math.floor((width - screen.columns * CELL.width * this.scale) / 2 / this.cell.width),
                y: Math.floor((height - screen.rows * CELL.height * this.scale) / 2 / this.cell.height),
            };
            out = this.images.paint(screen, this.scale, this.place);
        } else out = this.characters.paint(screen);
        // The terminal shows it all at once, when it knows how.
        if (out !== "") this.output.write(`\x1b[?2026h${out}\x1b[?2026l`);
    }

    /** Copies a text through the terminal, which works through `ssh` too. @param {string} text */
    copy(text) {
        this.output.write(`\x1b]52;c;${Buffer.from(text).toString("base64")}\x07`);
    }

    /** What this terminal cannot do (T10). */
    get notes() {
        const missing = [];
        if (!this.hasReleases) missing.push("does not say when a key is let go");
        if (!this.hasImages) missing.push("draws with its own font");
        return missing.length > 0 ? [`this terminal ${missing.join(" and ")}: kitty and Ghostty do better`] : [];
    }
}
