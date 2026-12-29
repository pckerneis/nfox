// Plays sound with a program of the computer, since Node plays none (T7).

import { spawn } from "node:child_process";
import { Sound } from "../shell/sound.js";

/** @import { ChildProcess } from "node:child_process" */

const RATE = 48000;
/** Programs that play what they are given: whole numbers of 16 bits, one channel. @type {[string, string[]][]} */
const PROGRAMS = [
    ["paplay", ["--raw", "--format=s16le", `--rate=${RATE}`, "--channels=1", "--latency-msec=50"]],
    ["aplay", ["-q", "-t", "raw", "-f", "S16_LE", "-r", `${RATE}`, "-c", "1", "-B", "80000"]],
    ["play", ["-q", "--buffer", "1024", "-t", "raw", "-e", "signed", "-b", "16", "-r", `${RATE}`, "-c", "1", "-"]],
    ["ffplay", ["-nodisp", "-loglevel", "quiet", "-fflags", "nobuffer", "-f", "s16le", "-ar", `${RATE}`, "-ch_layout", "mono", "-i", "-"]],
];

export class Speaker {
    /** @param {(message: string) => void} tell Says that there is no sound. */
    constructor(tell) {
        /** @private */
        this.tell = tell;
        /** @private */
        this.sound = new Sound(RATE);
        /** @private @type {ChildProcess | null} */
        this.program = null;
        /** @private Which program to try next. */
        this.next = 0;
    }

    /** Tries the programs one after the other, until one stays. @private */
    start() {
        const [name, args] = PROGRAMS[this.next++] ?? [];
        if (!name) return this.tell("no sound: nfox needs ffmpeg or sox to play it");
        const program = spawn(name, args, { stdio: ["pipe", "ignore", "ignore"] });
        const lost = () => {
            if (this.program !== program) return;
            this.program = null;
            this.start();
        };
        this.program = program;
        program.on("error", lost);
        program.on("exit", lost);
        program.stdin?.on("error", () => {});
    }

    /** @param {Uint8Array} bytes */
    play(bytes) {
        if (this.next === 0) this.start();
        const samples = this.sound.convert(bytes);
        const input = this.program?.stdin;
        // What is late is not heard: the rest would be later still.
        if (!input?.writable || input.writableLength > RATE / 5) return;
        const data = Buffer.alloc(2 * samples.length);
        for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(samples[i] * 32767), 2 * i);
        input.write(data);
    }

    stop() {
        const { program } = this;
        this.program = null;
        program?.kill();
    }
}
