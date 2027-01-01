// Plays sound with a program of the computer, since Node plays none (T7).

import { spawn } from "node:child_process";
import { RATE as BYTES } from "../engine/engine.js";
import { AHEAD } from "../shell/play.js";
import { Sound } from "../shell/sound.js";

/** @import { ChildProcess } from "node:child_process" */

const RATE = 48000;
/**
 * What waits to be heard, in milliseconds: silence is added under the least, and beyond the most what comes is cut, or it
 * would be heard too late (T15). `ffplay` reads and plays larger pieces, and counts what the loudspeakers hold.
 * @type {Record<string, { least: number, most: number }>}
 */
const WAITING = { ffplay: { least: 180, most: 200 } };
const USUAL = { least: 60, most: 100 };
/** What a page that starts plays at once, in milliseconds. */
const BLOCK = (AHEAD * 1000) / BYTES;
/** How often it is looked at, in milliseconds. */
const LOOK_EVERY = 20;
/** A program that says something is running. It then has this time to be ready, in milliseconds. */
const SETTLE = 300;
/**
 * How long to wait for a program that says nothing, or never says where it is. The first start since the computer is on
 * can take several seconds, and starting it again would only make it longer.
 */
const PATIENCE = 10_000;
/** Beyond this time, in milliseconds, what a program says it has not played yet is made up for. */
const TOO_LATE = 350;
/** After that, how long until what it says takes it into account. */
const REST = 500;
/** Some programs open the loudspeakers only when they are given something. */
const SILENCE = Buffer.alloc((2 * RATE) / 10);
/** `ffplay` needs enough to go on until it has said where it is. */
const MORE_SILENCE = Buffer.alloc((2 * RATE * 4) / 10);
/** A program that takes nothing for this long, in milliseconds, is started again, this many times. */
const STUCK = 1000;
const TRIES = 3;
/**
 * Programs that play what they are given: whole numbers of 16 bits, one channel.
 * Each one is asked to say something as soon as it runs, and to keep little sound for later.
 * @type {[string, string[]][]}
 */
const PROGRAMS = [
    ["paplay", ["-v", "--raw", "--format=s16le", `--rate=${RATE}`, "--channels=1", "--latency-msec=50"]],
    ["aplay", ["-t", "raw", "-f", "S16_LE", "-r", `${RATE}`, "-c", "1", "-B", "80000"]],
    ["play", ["-S", "--buffer", "1024", "-t", "raw", "-e", "signed", "-b", "16", "-r", `${RATE}`, "-c", "1", "-"]],
    [
        "ffplay",
        [
            ...["-nodisp", "-stats", "-loglevel", "quiet", "-fflags", "nobuffer", "-probesize", "32", "-analyzeduration", "0"],
            ...["-f", "s16le", "-ar", `${RATE}`, "-ch_layout", "mono", "-i", "-"],
        ],
    ],
];

/**
 * Some programs say where they are, several times a second. `ffplay` does once the loudspeakers are open, which can take
 * a second or more.
 * @type {Record<string, RegExp>}
 */
const PLACES = {
    play: /In:\S+ (\d+):(\d+):(\d+\.\d+)/g,
    ffplay: /()()(-?\d+\.\d+) M-A/g,
};

export class Speaker {
    /**
     * @param {(message: string) => void} tell Says that there is no sound.
     * @param {() => number} [now] In milliseconds.
     */
    constructor(tell, now = () => performance.now()) {
        /** @private */
        this.now = now;
        /** @private */
        this.tell = tell;
        /** @private */
        this.sound = new Sound(RATE);
        /** @type {ChildProcess | null} */
        this.program = null;
        /** @private Which program to try next. */
        this.next = 0;
        /** @private From when the program plays at once what it is given. */
        this.readyAt = 0;
        /** @private When all that was given will have been heard. */
        this.endsAt = 0;
        /** What the program was given, in milliseconds. */
        this.given = 0;
        /** @private From when what the program says of its place counts. */
        this.trustAt = 0;
        /** @private How late the program may say it is. */
        this.allowed = TOO_LATE;
        /** @private What waits to be heard. */
        this.waiting = USUAL;
        /** @private Whether what comes next is the start of a page, which is not cut. */
        this.isFirst = false;
        /** @private Since when the program takes nothing. @type {number | null} */
        this.stuckAt = null;
        /** @private How many times the same program was started again. */
        this.tries = 0;
        /** @private @type {ReturnType<typeof setInterval> | undefined} */
        this.timer = undefined;
    }

    /** Tries the programs one after the other, until one stays. @private */
    start() {
        const [name, args] = PROGRAMS[this.next++] ?? [];
        if (!name) return this.tell("no sound: nfox needs ffmpeg or sox to play it");
        const program = spawn(name, args, { stdio: ["pipe", "ignore", "pipe"] });
        const lost = () => {
            if (this.program !== program) return;
            this.program = null;
            this.start();
        };
        this.program = program;
        this.waiting = WAITING[name] ?? USUAL;
        this.stuckAt = null;
        this.timer ??= setInterval(() => this.look(), LOOK_EVERY).unref();
        this.readyAt = this.now() + PATIENCE;
        this.given = 0;
        this.trustAt = 0;
        this.allowed = TOO_LATE;
        program.stderr?.on("data", data => {
            if (this.program === program) this.hear(name, String(data));
        });
        program.on("error", lost);
        program.on("exit", lost);
        program.stdin?.on("error", () => {});
        this.give(name === "ffplay" ? MORE_SILENCE : SILENCE);
    }

    /** Whether the program can be given something now. @private */
    get isOpen() {
        const input = this.program?.stdin;
        return input?.writable === true && input.writableLength <= RATE / 5 && this.now() >= this.readyAt;
    }

    /**
     * Keeps the program busy, even when no page plays: on macOS, `ffplay` that runs out of sound can stay silent for good.
     * If that happens all the same, it takes nothing more, and is started again.
     */
    look() {
        const now = this.now();
        const { program } = this;
        if (!program) return;
        // While it starts, it may read nothing yet.
        if (now < this.readyAt || (program.stdin?.writableLength ?? 0) <= RATE / 5) this.stuckAt = null;
        else this.stuckAt ??= now;
        if (this.stuckAt !== null && now - this.stuckAt > STUCK) {
            if (this.tries++ < TRIES) this.next--;
            this.program = null;
            program.kill();
            return this.start();
        }
        const missing = this.waiting.least - (this.endsAt - now);
        if (!this.isOpen || missing <= 0) return;
        this.endsAt = Math.max(now, this.endsAt);
        const samples = Math.round(((now + this.waiting.least - this.endsAt) * RATE) / 1000);
        this.endsAt += (samples * 1000) / RATE;
        this.give(Buffer.alloc(2 * samples));
    }

    /** @param {Buffer} data @private */
    give(data) {
        this.program?.stdin?.write(data);
        this.given += (data.length * 500) / RATE;
    }

    /**
     * What a program says: that it runs, and maybe where it is.
     * @param {string} name @param {string} said
     */
    hear(name, said) {
        const now = this.now();
        const place = PLACES[name] && [...said.matchAll(PLACES[name])].at(-1);
        const played = place ? 1000 * (3600 * Number(place[1]) + 60 * Number(place[2]) + Number(place[3])) : 0;
        const late = this.given - played;
        if (name === "ffplay" && place && now < this.readyAt) {
            // The loudspeakers are open, and what it was given is running out.
            this.readyAt = now;
            this.endsAt = now + Math.max(0, late);
            return;
        }
        if (name !== "ffplay") this.readyAt = Math.min(this.readyAt, now + SETTLE);
        if (!place || now < this.readyAt || now < this.trustAt) return;
        const again = this.trustAt > 0 && now < this.trustAt + REST;
        // Still late once it has caught up: it always is, and cutting more would only make holes.
        if (again && late > this.allowed) this.allowed = late + TOO_LATE;
        if (late <= this.allowed) return;
        // `play` cuts what comes next, until the program has caught up.
        this.endsAt = Math.max(this.endsAt, now + late);
        this.trustAt = this.endsAt + REST;
    }

    /**
     * For a page that starts: `Infinity` while what is played would be lost (C12). Then the first block is played whole, after
     * the silence that waits, and the page waits until no more than usual is ahead of it.
     */
    open() {
        if (this.next === 0) this.start();
        // Without enough silence ahead, there would be a hole after the first block.
        this.look();
        if (!this.program) return 0;
        const { most } = this.waiting;
        const ahead = Math.max(0, this.endsAt - this.now());
        if (!this.isOpen || ahead > most) return Infinity;
        this.isFirst = true;
        // Just under the most, or what follows would be cut.
        return Math.max(0, ahead + BLOCK - (most - 1));
    }

    /**
     * What a program is given waits its turn, and nothing takes it back. So what is given while the program starts, or
     * twice when a page starts again, would make all that follows late: it is not given.
     * @param {Uint8Array} bytes
     */
    play(bytes) {
        if (this.next === 0) this.start();
        const samples = this.sound.convert(bytes);
        const now = this.now();
        if (!this.isOpen) return;
        const { least, most } = this.waiting;
        const start = Math.max(now, this.endsAt);
        const waiting = start - now + (samples.length * 1000) / RATE;
        const cut = waiting > most && !this.isFirst ? Math.min(samples.length, Math.ceil(((waiting - least) * RATE) / 1000)) : 0;
        this.isFirst = false;
        const kept = samples.subarray(cut);
        // With nothing ahead, the next late picture would leave a hole.
        const before = start === now ? Math.max(0, Math.round((least * RATE) / 1000) - kept.length) : 0;
        this.endsAt = start + ((before + kept.length) * 1000) / RATE;
        const data = Buffer.alloc(2 * (before + kept.length));
        for (let i = 0; i < kept.length; i++) data.writeInt16LE(Math.round(kept[i] * 32767), 2 * (before + i));
        this.give(data);
    }

    stop() {
        const { program } = this;
        this.program = null;
        clearInterval(this.timer);
        this.timer = undefined;
        program?.kill();
    }
}
