// Plays sound with a program of the computer, since Node plays none (T7).

import { spawn } from "node:child_process";
import { Sound } from "../shell/sound.js";

/** @import { ChildProcess } from "node:child_process" */

const RATE = 48000;
/** Beyond this time, in milliseconds, what waits is cut: sound would come too late (T15). */
const LONGEST = 100;
const KEPT = 60;
/** A program that says something is running. It then has this time to be ready, in milliseconds. */
const SETTLE = 300;
/** How long to wait for a program that says nothing, or never says where it is. */
const PATIENCE = 4000;
/** Beyond this time, in milliseconds, what a program says it has not played yet is made up for. */
const TOO_LATE = 350;
/** After that, how long until what it says takes it into account. */
const REST = 500;
/** Some programs open the loudspeakers only when they are given something. */
const SILENCE = Buffer.alloc((2 * RATE) / 10);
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
    ffplay: /()()(\d+\.\d+) M-A/g,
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
        this.give(SILENCE);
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
        if (place || name !== "ffplay") this.readyAt = Math.min(this.readyAt, now + SETTLE);
        if (!place || now < this.readyAt || now < this.trustAt) return;
        const played = 1000 * (3600 * Number(place[1]) + 60 * Number(place[2]) + Number(place[3]));
        const late = this.given - played;
        const again = this.trustAt > 0 && now < this.trustAt + REST;
        // Still late once it has caught up: it always is, and cutting more would only make holes.
        if (again && late > this.allowed) this.allowed = late + TOO_LATE;
        if (late <= this.allowed) return;
        // `play` cuts what comes next, until the program has caught up.
        this.endsAt = Math.max(this.endsAt, now + late);
        this.trustAt = this.endsAt + REST;
    }

    /**
     * What a program is given waits its turn, and nothing takes it back. So what is given while the program starts, or
     * twice when a page starts again, would make all that follows late: it is not given.
     * @param {Uint8Array} bytes
     */
    play(bytes) {
        if (this.next === 0) this.start();
        const samples = this.sound.convert(bytes);
        const input = this.program?.stdin;
        const now = this.now();
        if (!input?.writable || input.writableLength > RATE / 5 || now < this.readyAt) return;
        const start = Math.max(now, this.endsAt);
        const waiting = start - now + (samples.length * 1000) / RATE;
        const cut = waiting > LONGEST ? Math.min(samples.length, Math.ceil(((waiting - KEPT) * RATE) / 1000)) : 0;
        const kept = samples.subarray(cut);
        // With nothing ahead, the next late picture would leave a hole.
        const before = start === now ? Math.max(0, Math.round((KEPT * RATE) / 1000) - kept.length) : 0;
        this.endsAt = start + ((before + kept.length) * 1000) / RATE;
        const data = Buffer.alloc(2 * (before + kept.length));
        for (let i = 0; i < kept.length; i++) data.writeInt16LE(Math.round(kept[i] * 32767), 2 * (before + i));
        this.give(data);
    }

    stop() {
        const { program } = this;
        this.program = null;
        program?.kill();
    }
}
