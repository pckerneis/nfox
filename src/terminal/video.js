// Makes a video of a page, with its sound (T21). The program `ffmpeg` writes the file, as Node has nothing for that.

import { spawn } from "node:child_process";
import { once } from "node:events";
import { constants, copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { toByte } from "../engine/colours.js";
import { Engine, RATE } from "../engine/engine.js";
import { readPage } from "../engine/page.js";
import { quickjs } from "../node/quickjs.js";
import { CELL } from "../shell/fit.js";
import { Screen } from "../shell/screen.js";
import { Sound } from "../shell/sound.js";
import { FONT } from "./images.js";

/** @import { Picture } from "../engine/engine.js" */

/** Pictures in a second. */
export const PICTURES = 30;
/** How long a video is when nobody says it, in seconds. */
const USUAL = 30;
/** That of a phone held upright. */
const SIZE = { width: 1080, height: 1920 };
/** What a side can be, in pixels. */
const SIDES = { least: 64, most: 4096 };
const SOUND_RATE = 48000;
/** Where the sound is cut, it comes and goes in this many samples, or it would click. */
const SOFT = 480;
/** The largest whole number of samples that are converted at once, in bytes of the page. */
const SECOND = RATE;

const MISSING = "a video needs the program ffmpeg: see https://ffmpeg.org/download.html, or on a Mac, brew install ffmpeg";

/** @typedef {{ width: number, height: number }} Size */

/**
 * @param {string} text Seconds, `1:04` or `1:02:03`, with a fraction or not.
 * @returns {number} In seconds.
 */
export function readTime(text) {
    if (!/^(\d+:){0,2}\d+(\.\d+)?$/.test(text)) throw new Error(`"${text}" is not a time: write 64, or 1:04`);
    return text.split(":").reduce((sum, part) => 60 * sum + Number(part), 0);
}

/** @param {string} text @returns {Size} */
export function readSize(text) {
    const [, width, height] = (/^(\d+)x(\d+)$/i.exec(text) ?? []).map(Number);
    // The format halves the colours of each side.
    const isRight = [width, height].every(side => side >= SIDES.least && side <= SIDES.most && side % 2 === 0);
    if (!isRight) throw new Error(`"${text}" is not a size: write 1080x1350, two even numbers from ${SIDES.least} to ${SIDES.most}`);
    return { width, height };
}

/**
 * What the command says, or what is usual.
 * @param {{ from?: string, to?: string, size?: string }} told
 */
export function readOptions({ from, to, size }) {
    const start = from === undefined ? 0 : readTime(from);
    const end = to === undefined ? start + USUAL : readTime(to);
    const first = Math.round(start * PICTURES);
    const last = Math.round(end * PICTURES);
    if (last <= first) throw new Error("a video ends after it starts: --to is later than --from");
    return { first, last, size: size === undefined ? SIZE : readSize(size) };
}

/**
 * How a page goes in a video: whole, as large as it can be, in the middle.
 * @param {{ columns: number, rows: number }} page
 * @param {Size} size
 */
export function placeIn({ columns, rows }, size) {
    const page = { width: columns * CELL.width, height: rows * CELL.height };
    const scale = Math.min(size.width / page.width, size.height / page.height);
    // The page with what is around it, in its own pixels. Once enlarged, it covers the video, and what is beyond is cut.
    const width = Math.ceil(size.width / scale - 1e-6);
    const height = Math.ceil(size.height / scale - 1e-6);
    const x = Math.floor((width - page.width) / 2);
    const y = Math.floor((height - page.height) / 2);
    return { width, height, x, y, scale };
}

/**
 * The pixels of a picture, red, green and blue, on its colour 0.
 * @param {Picture} picture
 * @param {number} t
 * @param {{ width: number, height: number, x: number, y: number }} place
 */
export function toPixels(picture, t, { width, height, x: left, y: top }) {
    const { columns, rows, palette } = picture;
    const screen = new Screen(columns, rows);
    screen.picture(picture, t, { x: 0, y: 0, rows });
    const pixels = Buffer.alloc(width * height * 3, Uint8Array.from(palette.subarray(0, 3), toByte));
    for (let y = 0; y < rows * CELL.height; y++) {
        let at = ((top + y) * width + left) * 3;
        const line = Math.floor(y / CELL.height) * columns;
        for (let cell = line; cell < line + columns; cell++) {
            const bits = FONT[screen.chars[cell] * CELL.height + (y % CELL.height)];
            for (let bit = 128; bit > 0; bit >>= 1, at += 3)
                pixels.writeUIntBE(bits & bit ? screen.inks[cell] : screen.papers[cell], at, 3);
        }
    }
    return pixels;
}

/** The tick of a picture. @param {number} picture */
const tickOf = picture => Math.round((picture * RATE) / PICTURES);

/**
 * The sound of a video, as whole numbers of 16 bits.
 * @param {Uint8Array} bytes All that the page plays from `t` = 0: the filter of C11 has to know what was before.
 * @param {number} from The first byte that is heard.
 */
export function toSound(bytes, from) {
    const sound = new Sound(SOUND_RATE);
    const ratio = SOUND_RATE / RATE;
    const start = from * ratio;
    const end = bytes.length * ratio;
    const result = new Int16Array(end - start);
    for (let at = 0; at < bytes.length; at += SECOND) {
        const samples = sound.convert(bytes.subarray(at, at + SECOND));
        for (let i = Math.max(0, start - at * ratio); i < samples.length; i++) {
            const place = at * ratio + i;
            const coming = from === 0 ? 1 : Math.min(1, (place - start) / SOFT);
            const going = Math.min(1, (end - 1 - place) / SOFT);
            result[place - start] = Math.round(samples[i] * 32767 * Math.min(coming, going));
        }
    }
    return Buffer.from(result.buffer);
}

/**
 * Runs `ffmpeg`, that reads what it is given.
 * @param {string[]} args
 */
function ffmpeg(args) {
    const program = spawn("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: ["pipe", "ignore", "pipe"] });
    let said = "";
    program.stderr.setEncoding("utf8").on("data", text => {
        said += text;
    });
    // When it stops early, what it said tells more than the pipe that is closed.
    program.stdin.on("error", () => {});
    /** @type {Promise<void>} */
    const done = new Promise((resolve, reject) => {
        program.on("error", error => reject("code" in error && error.code === "ENOENT" ? new Error(MISSING) : error));
        program.on("close", code => (code === 0 ? resolve() : reject(new Error(`ffmpeg stopped: ${said.trim() || `code ${code}`}`))));
    });
    done.catch(() => {});
    return {
        /** @param {Uint8Array} data */
        async write(data) {
            if (!program.stdin.write(data)) await Promise.race([once(program.stdin, "drain"), done]);
        },
        /** Waits until the file is written. */
        end() {
            program.stdin.end();
            return done;
        },
        stop() {
            program.kill();
        },
    };
}

/**
 * @param {string} text The page.
 * @param {string} file Where the video goes. Nothing can be there.
 * @param {object} options
 * @param {number} options.first The first picture, counted from `t` = 0.
 * @param {number} options.last The one that comes after the end.
 * @param {Size} options.size
 * @param {(picture: number) => void} [options.tell] Told where it is.
 */
export async function makeVideo(text, file, { first, last, size, tell = () => {} }) {
    const engine = new Engine(quickjs, readPage(text), {
        date: Date.now(),
        offset: date => -new Date(date).getTimezoneOffset(),
        // Always the same, so that a video can be made again.
        seed: 1,
    });
    const check = () => {
        const { mistake } = engine;
        if (mistake) throw new Error(mistake.line ? `line ${mistake.line}: ${mistake.message}` : mistake.message);
    };
    check();
    const place = placeIn(engine, size);
    const { width, height, scale } = place;
    const whole = Math.ceil(scale);
    const filters = [
        // Enlarged by a whole number, then made smaller: pixels stay square, and only their edges are softened.
        `scale=${width * whole}:${height * whole}:flags=neighbor`,
        `scale=${Math.max(size.width, Math.round(width * scale))}:${Math.max(size.height, Math.round(height * scale))}:flags=area`,
        `crop=${size.width}:${size.height}`,
        "scale=out_color_matrix=bt709:out_range=tv",
        "format=yuv420p",
    ];

    const folder = mkdtempSync(join(tmpdir(), "nfox-video-"));
    const clean = () => rmSync(folder, { recursive: true, force: true });
    process.on("exit", clean);
    const silent = join(folder, "silent.mp4");
    const heard = join(folder, "heard.mp4");
    const colours = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
    const program = ffmpeg([
        ...["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${width}x${height}`, "-r", `${PICTURES}`, "-i", "-"],
        ...["-vf", filters.join(",")],
        ...["-c:v", "libx264", "-crf", "16", "-maxrate", "20M", "-bufsize", "30M", "-g", `${2 * PICTURES}`],
        ...[...colours, "-movflags", "+faststart", silent],
    ]);
    try {
        const bytes = new Uint8Array(engine.hasSound ? tickOf(last) : 0);
        // A page can keep what it drew and played: all is made from the start, as when it is played.
        for (let i = 0; i < last; i++) {
            const t = tickOf(i);
            const picture = engine.picture(t);
            check();
            if (i >= first) await program.write(toPixels(picture, t, place));
            if (engine.hasSound) bytes.set(engine.sound(t, tickOf(i + 1) - t), t);
            check();
            tell(i);
        }
        await program.end();
        if (engine.hasSound) {
            const sound = ffmpeg([
                ...["-i", silent, "-f", "s16le", "-ar", `${SOUND_RATE}`, "-ac", "1", "-i", "-"],
                // The same on both sides, as loud as what a browser plays.
                ...["-c:v", "copy", "-af", "pan=stereo|c0=c0|c1=c0", "-c:a", "aac", "-b:a", "256k"],
                ...["-movflags", "+faststart", heard],
            ]);
            await sound.write(toSound(bytes, tickOf(first)));
            await sound.end();
        }
        copyFileSync(engine.hasSound ? heard : silent, file, constants.COPYFILE_EXCL);
    } finally {
        program.stop();
        clean();
        process.off("exit", clean);
    }
}
