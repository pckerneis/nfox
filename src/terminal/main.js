#!/usr/bin/env node
// nfox in a terminal.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { quickjs } from "../node/quickjs.js";
import { kindOfLink, LONG_LINK, MAX_LINK, makeLink } from "../shell/link.js";
import { freeName, fromFileName, toFileName, toName } from "../shell/names.js";
import { Shell } from "../shell/shell.js";
import { openFolder, readText, stampOf } from "./folder.js";
import { PICTURES as GIF_PICTURES, makeGif, readGifOptions } from "./gif.js";
import { preview } from "./preview.js";
import { makeSite } from "./site.js";
import { Speaker } from "./speaker.js";
import { Terminal } from "./terminal.js";
import { makeVideo, PICTURES, readOptions } from "./video.js";
import { fetchPage, isWeb } from "./web.js";
import { fromXbin } from "./xbin.js";

/** @import { Source } from "../shell/shell.js" */

const FRAME = 1000 / 60;

/** @param {string} message @returns {never} */
const stop = message => {
    process.stderr.write(`nfox: ${message}\n`);
    process.exit(1);
};

/** Not the one of `npm start`: a browser keeps what pages remember by address. */
const PORT = 8001;

/**
 * @typedef {object} Values The options, without their dashes.
 * @property {string} [folder]
 * @property {boolean} [help]
 * @property {boolean} [password]
 * @property {string} [from]
 * @property {string} [to]
 * @property {string} [size]
 * @property {string} [port]
 *
 * @typedef {object} Command
 * @property {string} usage What is written after `nfox`.
 * @property {string} help
 * @property {string[]} options Those it takes, besides `--folder` and `--help`.
 * @property {number} words How many words it needs.
 * @property {(words: string[], values: Values) => unknown} run
 */

/** @type {Record<string, Command>} */
const COMMANDS = {
    share: {
        usage: "share <page>",
        help: `Writes the share link of a page.

--password        asks for a password, that the link then needs`,
        options: ["password"],
        words: 1,
        run: ([name], { password }) => share(name, password === true),
    },
    import: {
        usage: "import <file.xb>",
        help: "Makes a page of a drawing in XBIN, and keeps it with yours.",
        options: [],
        words: 1,
        run: ([file]) => importXbin(file),
    },
    video: {
        usage: "video <page>",
        help: `Makes a video of a page, with its sound, in the folder you are in.
It needs the program ffmpeg.

--from <time>     where it starts: 64, or 1:04. The start of the page when it is not there
--to <time>       where it ends: 30 seconds later when it is not there
--size <size>     its size in pixels, 1080x1920 when it is not there`,
        options: ["from", "to", "size"],
        words: 1,
        run: ([name], values) => film(name, "mp4", PICTURES, () => readOptions(values), makeVideo),
    },
    gif: {
        usage: "gif <page>",
        help: `Makes an animated GIF of a page, in the folder you are in.
It has the size of the page, pixel for pixel, and no sound.

--from <time>     where it starts: 64, or 1:04. The start of the page when it is not there
--to <time>       where it ends: 10 seconds later when it is not there`,
        options: ["from", "to"],
        words: 1,
        run: ([name], values) => film(name, "gif", GIF_PICTURES, () => readGifOptions(values), makeGif),
    },
    serve: {
        usage: "serve",
        help: `Shows your pages in a browser of this computer, and follows what you save.
They are shown as the site that "nfox site" makes, once one of them is named "home".

--port <number>   ${PORT} when it is not there`,
        options: ["port"],
        words: 0,
        run: (_, { port }) => show(port),
    },
    site: {
        usage: "site <where>",
        help: `Makes a site of your pages, that opens on the one named "home", in the folder <where>.
Its settings are in site.json, next to the pages:
{ "title": "My site", "fontSize": 24, "minColumns": 48 }`,
        options: [],
        words: 1,
        run: ([to]) => site(to),
    },
};

const FOLDER = "--folder <folder> works on the pages of another folder than the one you are in.\n";

const HELP = `nfox                 opens nfox on the pages of the folder you are in
nfox <page>          plays a page: its name, the path of its file, a share link,
                     or the https:// address of its file, on GitHub for example
nfox share <page>    writes the share link of a page
nfox import <file>   makes a page of a drawing in XBIN
nfox video <page>    makes a video of a page
nfox gif <page>      makes an animated GIF of a page
nfox serve           shows your pages in a browser of this computer
nfox site <where>    makes a site of your pages

nfox <command> --help says more about a command.
${FOLDER}
Write your pages in any editor: one that is open plays again as soon as its file is saved.
`;

/** What was typed, or why it cannot be read. */
function readWords() {
    try {
        return parseArgs({
            allowPositionals: true,
            options: {
                folder: { type: "string" },
                help: { type: "boolean", short: "h" },
                password: { type: "boolean" },
                from: { type: "string" },
                to: { type: "string" },
                size: { type: "string" },
                port: { type: "string" },
                // They were options once: whoever types them is told where they are now.
                title: { type: "string" },
                "font-size": { type: "string" },
                "min-columns": { type: "string" },
            },
        });
    } catch (error) {
        // Only the first sentence: the others are about words that start with a dash.
        return stop(/** @type {Error} */ (error).message.split(/[.\n]/)[0].replace(/^./, first => first.toLowerCase()));
    }
}

const { positionals, values } = readWords();
const command = Object.hasOwn(COMMANDS, positionals[0] ?? "") ? COMMANDS[positionals[0]] : undefined;

/** The folder of pages (T19). */
function chooseFolder() {
    const { folder = "." } = values;
    if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) stop(`there is no folder "${folder}"`);
    return resolve(folder);
}

const folder = chooseFolder();

const pages = new URL("../../pages/", import.meta.url);
/** @type {string[]} */
const names = JSON.parse(readFileSync(new URL("index.json", pages), "utf8"));
const examples = names.map(name => ({ name, text: readFileSync(new URL(`${encodeURIComponent(name)}.js`, pages), "utf8") }));

/**
 * Finds the page that someone names: a file, then a page of the folder, then an example.
 * @param {string} name
 * @param {ReturnType<typeof openFolder>} store
 * @returns {{ own: string } | { source: Source } | null}
 */
function find(name, store) {
    const path = resolve(name);
    const page = fromFileName(basename(path));
    if (page !== null && existsSync(path)) {
        if (dirname(path) === folder) return { own: page };
        let last = readText(path);
        const read = () => {
            // An editor may take the file away for a moment.
            if (existsSync(path)) last = readText(path);
            return last;
        };
        return { source: { kind: "file", name: page, memory: `file:${path}`, read, stamp: () => stampOf(path) } };
    }
    if (store.has(name)) return { own: name };
    const example = examples.find(one => one.name === name);
    return example ? { source: { kind: "example", name, memory: `example:${name}`, read: () => example.text } } : null;
}

/**
 * The same, or on the web (T17).
 * @param {string} name
 * @param {ReturnType<typeof openFolder>} store
 */
async function findAnywhere(name, store) {
    if (!isWeb(name)) return find(name, store) ?? stop(`there is no page "${name}"`);
    try {
        const { name: page, address, text } = await fetchPage(name);
        /** @type {Source} */
        const source = { kind: "link", name: page, memory: `web:${address}`, read: () => text };
        return { source };
    } catch (error) {
        return stop(`${name} does not open: ${/** @type {Error} */ (error).message}`);
    }
}

/**
 * The name and the text of a page that someone names.
 * @param {string} name
 */
async function readNamed(name) {
    const store = openFolder(folder);
    const found = await findAnywhere(name, store);
    return "own" in found ? { name: found.own, text: store.read(found.own) ?? "" } : { name: found.source.name, text: found.source.read() };
}

/** @param {string} name @param {boolean} locked */
async function share(name, locked) {
    const page = await readNamed(name);
    let password = "";
    if (locked) {
        const ask = createInterface({ input: process.stdin, output: process.stderr });
        password = await ask.question("Password (nobody can find a lost one again): ");
        ask.close();
        if (password === "") stop("a password cannot be empty");
    }
    const link = await makeLink(page, password);
    if (link.length > MAX_LINK)
        stop(`the link would have ${link.length} characters, and ${MAX_LINK} at most are possible: send the file instead`);
    if (link.length > LONG_LINK) process.stderr.write(`nfox: this link has ${link.length} characters, and some apps cut it\n`);
    process.stdout.write(`${link}\n`);
}

/** Copies with a program of the computer. @param {string} text */
function copyHere(text) {
    if (process.env.SSH_CONNECTION) return false;
    /** @type {Record<string, string[][]>} */
    const known = { darwin: [["pbcopy"]], win32: [["clip"]] };
    const programs = known[process.platform] ?? [["wl-copy"], ["xclip", "-selection", "clipboard"]];
    return programs.some(
        ([name, ...args]) => spawnSync(name, args, { input: text, stdio: ["pipe", "ignore", "ignore"], timeout: 1000 }).status === 0,
    );
}

/** Opens a web address in the browser of the computer (E20). @param {string} address @returns {Promise<boolean>} */
function visit(address) {
    // Through ssh, the computer is not the one of the person.
    if (process.env.SSH_CONNECTION) return Promise.resolve(false);
    /** @type {Record<string, string[]>} */
    const known = { darwin: ["open"], win32: ["rundll32", "url.dll,FileProtocolHandler"] };
    const [name, ...args] = known[process.platform] ?? ["xdg-open"];
    return new Promise(resolve => {
        const program = spawn(name, [...args, address], { detached: true, stdio: "ignore" });
        program.on("spawn", () => resolve(true));
        program.on("error", () => resolve(false));
        program.unref();
    });
}

/** @param {string} to */
function site(to) {
    try {
        const { names, ...used } = makeSite(folder, to);
        process.stdout.write(`${to} has ${names.join(", ")}\ntitle: ${used.title}\nfont size: ${used.fontSize}\n`);
        if (used.minColumns !== undefined) process.stdout.write(`least columns: ${used.minColumns}\n`);
    } catch (error) {
        stop(/** @type {Error} */ (error).message);
    }
}

/** Shows pages in a browser while they are written (T20). @param {string} [chosen] */
async function show(chosen) {
    const port = Number(chosen ?? PORT);
    if (!Number.isInteger(port) || port < 1 || port > 65535) stop("a port is a whole number from 1 to 65535");
    let isWrong = false;
    /** @param {string | null} problem */
    const tell = problem => {
        if (problem !== null) process.stderr.write(`nfox: ${problem}\n`);
        else if (isWrong) process.stdout.write("the pages are shown as they are now\n");
        isWrong = problem !== null;
    };
    try {
        const { address } = await preview(folder, { port, tell });
        process.stdout.write(`${folder} is at ${address}\nIt follows what you save. Ctrl+C stops it.\n`);
    } catch (error) {
        const { code, message } = /** @type {NodeJS.ErrnoException} */ (error);
        stop(code === "EADDRINUSE" ? `something else is at port ${port}: choose another one with --port` : message);
    }
}

/** Makes a page of an XBIN file (T18). @param {string} file */
function importXbin(file) {
    try {
        const { text, notes } = fromXbin(readFileSync(file));
        const store = openFolder(folder);
        const wanted = toName(basename(file).replace(/\.xb$/i, ""));
        const name = freeName(wanted.trim() === "" ? "drawing" : wanted, store.has);
        const path = join(folder, toFileName(name));
        if (!store.write(name, text)) stop(`${path} cannot be written`);
        for (const note of notes) process.stderr.write(`nfox: ${note}\n`);
        process.stdout.write(`${path}\n`);
    } catch (error) {
        stop(`${file}: ${/** @type {Error} */ (error).message}`);
    }
}

/**
 * Makes a file of a page that plays alone: a video (T21) or a GIF (T22).
 * @template {{ first: number, last: number }} Options
 * @param {string} name
 * @param {string} ending That of the file.
 * @param {number} pictures How many there are in a second.
 * @param {() => Options} read Reads what was told.
 * @param {(text: string, file: string, options: Options & { tell: (picture: number) => void }) => Promise<void>} make
 */
async function film(name, ending, pictures, read, make) {
    // What is being made is then taken away.
    for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1));
    const { isTTY } = process.stderr;
    try {
        const options = read();
        const page = await readNamed(name);
        const isTaken = (/** @type {string} */ one) => existsSync(toFileName(one).replace(/js$/, ending));
        const file = resolve(toFileName(freeName(page.name, isTaken)).replace(/js$/, ending));
        /** @param {number} picture */
        const tell = picture => {
            if (isTTY && picture % pictures === 0) process.stderr.write(`\r${Math.floor((100 * picture) / options.last)} %`);
        };
        await make(page.text, file, { ...options, tell });
        if (isTTY) process.stderr.write("\r\x1b[K");
        process.stdout.write(`${file}\n`);
    } catch (error) {
        if (isTTY) process.stderr.write("\r\x1b[K");
        stop(`${name}: ${/** @type {Error} */ (error).message}`);
    }
}

/** @param {string | undefined} name What to open. */
async function run(name) {
    if (!process.stdin.isTTY || !process.stdout.isTTY) stop("it needs a terminal");
    const store = openFolder(folder);
    const link = name !== undefined && kindOfLink(name) !== null;
    const found = name === undefined || link ? null : await findAnywhere(name, store);

    const terminal = new Terminal(process.stdin, process.stdout, process.env);
    await terminal.start();
    const speaker = new Speaker(message => {
        shell.message = message;
        if (shell.play) shell.play.message = message;
    });
    let running = true;
    const leave = () => {
        if (!running) return;
        running = false;
        shell.leave();
        speaker.stop();
        terminal.stop();
        // Some terminals answer late: nothing of it should reach the person's own shell.
        setTimeout(() => process.exit(0), 20);
    };
    const shell = new Shell({
        module: quickjs,
        store,
        examples,
        grid: () => terminal.grid(),
        now: () => performance.now(),
        date: () => Date.now(),
        offset: date => -new Date(date).getTimezoneOffset(),
        seed: () => crypto.getRandomValues(new Int32Array(1))[0],
        async copy(text) {
            if (!copyHere(text)) terminal.copy(text);
            return true;
        },
        visit,
        play: bytes => speaker.play(bytes),
        open: () => speaker.open(),
        notes: terminal.notes,
        quit: leave,
    });
    process.on("SIGTERM", leave);
    process.on("SIGHUP", leave);
    process.on("uncaughtException", error => {
        terminal.stop();
        process.stderr.write(`${error.stack}\n`);
        process.exit(1);
    });

    terminal.listen = input => {
        if (input.kind === "quit") {
            const selected = shell.isTyping ? (shell.play?.selected ?? "") : "";
            if (selected === "") leave();
            else if (!copyHere(selected)) terminal.copy(selected);
        } else if (input.kind === "key") shell.key(input.key);
        else if (input.kind === "text") {
            if (shell.isTyping) shell.type(input.text);
        } else if (input.kind === "focus") {
            if (!input.on) shell.play?.release();
        } else if (input.kind === "mouse") {
            const { action, x, y, dx, dy } = input;
            if (action === "wheel") shell.wheel(3 * dx, 3 * dy);
            else shell[action](x, y);
        }
    };

    if (name !== undefined && link) await shell.openLink(name);
    else if (found && "own" in found) shell.openOwn(found.own);
    else if (found) shell.open(found.source);

    const frame = () => {
        if (!running) return;
        const start = performance.now();
        terminal.show(shell.frame());
        setTimeout(frame, Math.max(1, FRAME - (performance.now() - start)));
    };
    frame();
}

const { folder: _, help, ...options } = values;
const words = command ? positionals.slice(1) : positionals;
const setting = ["title", "font-size", "min-columns"].find(name => name in options);
const other = Object.keys(options).find(name => !command?.options.includes(name));

if (positionals[0] === "help" || (help && !command)) process.stdout.write(HELP);
else if (help && command) process.stdout.write(`nfox ${command.usage}\n\n${command.help}\n\n${FOLDER}`);
else if (setting) stop(`--${setting} is not an option: the settings of a site are in site.json, next to its pages`);
else if (other) stop(`"nfox${command ? ` ${positionals[0]}` : ""}" has no option --${other}`);
else if (command && words.length !== command.words) {
    // The folder came first, once.
    const isFolder = ["serve", "site"].includes(positionals[0]) && words.length === command.words + 1;
    const meant = isFolder ? ["nfox", positionals[0], ...words.slice(1), "--folder", words[0]].join(" ") : `nfox ${command.usage}`;
    stop(`write it so: ${meant}`);
} else if (command) await command.run(words, values);
else if (words.length > 1) stop(`"${words[0]}" is not a command: nfox --help has them all`);
else await run(words[0]);
