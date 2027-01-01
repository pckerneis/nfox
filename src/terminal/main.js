#!/usr/bin/env node
// nfox in a terminal.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { quickjs } from "../node/quickjs.js";
import { kindOfLink, LONG_LINK, MAX_LINK, makeLink } from "../shell/link.js";
import { freeName, fromFileName, toFileName, toName } from "../shell/names.js";
import { Shell } from "../shell/shell.js";
import { openFolder, readText, stampOf } from "./folder.js";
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

/** The folder of pages (T19). It takes `--folder` out of the words. @param {string[]} words */
function chooseFolder(words) {
    const at = words.indexOf("--folder");
    if (at < 0) return resolve(process.env.NFOX_HOME || join(homedir(), "nfox"));
    const [, path] = words.splice(at, 2);
    if (!path) stop("say which folder: nfox --folder <folder>");
    if (!statSync(path, { throwIfNoEntry: false })?.isDirectory()) stop(`there is no folder "${path}"`);
    return resolve(path);
}

const words = process.argv.slice(2);
// `nfox site` and `nfox serve` are told their folder in their own way.
const folder = chooseFolder(["site", "serve"].includes(words[0]) ? [] : words);
const [first, ...rest] = words;

/** Not the one of `npm start`: a browser keeps what pages remember by address. */
const PORT = 8001;

const HELP = `nfox                          opens nfox
nfox <page>                   plays a page: its name, the path of its file, a share link,
                              or the https:// address of its file, on GitHub for example
nfox share <page>             writes the share link of a page
nfox share --password <page>  the same, with a password
nfox import <file.xb>         makes a page of a drawing in XBIN, and keeps it with yours
nfox video <page>             makes a video of a page, with its sound, in the folder you are in:
                              its first 30 seconds, in 1080x1920. It needs the program ffmpeg
nfox video --from <time> …    the same, from another moment: 64, or 1:04
nfox video --to <time> …      the same, until another moment
nfox video --size <size> …    the same, in another size: 1080x1350 for example
nfox site <folder> <site>     makes a site of a folder of pages, that opens on the page "home"
nfox site --title <text> …    the same, with a title
nfox site --font-size <n> …   the same, with larger characters: 16 is the usual size, 64 the most
nfox site --min-columns <n> … the same, with characters small enough for n columns on any screen
                              all three can be kept in site.json, next to the pages
nfox serve <folder>           shows that site on this computer, and follows what you save.
                              It takes the same options, and --port <n>: ${PORT} is the usual one

Your pages are files in ${folder}. Write them in any editor: a page that is
open plays again as soon as its file is saved. For another folder, add
--folder <folder> to any command but site and serve: nfox --folder . is the one you are in.
NFOX_HOME names the one to use when --folder is not there.
`;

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

/** @param {string[]} words */
async function share(words) {
    const locked = words.includes("--password");
    const [name, ...others] = words.filter(word => word !== "--password");
    if (!name || others.length > 0) stop("say which page to share: nfox share <page>");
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

/** Takes an option out of the words. @param {string[]} words @param {string} name */
function take(words, name) {
    const at = words.indexOf(name);
    if (at < 0) return undefined;
    const [, value] = words.splice(at, 2);
    return value || stop(`say what follows ${name}`);
}

/** @param {string[]} words @param {string} name */
function takeNumber(words, name) {
    const value = take(words, name);
    return value === undefined ? undefined : Number(value);
}

/** Takes the settings of a site out of the words (T16). @param {string[]} words */
const takeSettings = words => ({
    title: take(words, "--title"),
    fontSize: takeNumber(words, "--font-size"),
    minColumns: takeNumber(words, "--min-columns"),
});

/** @param {string[]} words */
function site(words) {
    const told = takeSettings(words);
    const [from, to, ...others] = words;
    if (!from || !to || others.length > 0) stop("say which pages and where: nfox site <folder> <site>");
    try {
        const { names, ...used } = makeSite(from, to, told);
        process.stdout.write(`${to} has ${names.join(", ")}\ntitle: ${used.title}\nfont size: ${used.fontSize}\n`);
        if (used.minColumns !== undefined) process.stdout.write(`least columns: ${used.minColumns}\n`);
    } catch (error) {
        stop(/** @type {Error} */ (error).message);
    }
}

/** Shows a site while it is written (T20). @param {string[]} words */
async function serve(words) {
    const told = takeSettings(words);
    const port = takeNumber(words, "--port") ?? PORT;
    if (!Number.isInteger(port) || port < 1 || port > 65535) stop("a port is a whole number from 1 to 65535");
    const [from, ...others] = words;
    if (!from || others.length > 0) stop("say which pages: nfox serve <folder>");
    let isWrong = false;
    /** @param {string | null} problem */
    const tell = problem => {
        if (problem !== null) process.stderr.write(`nfox: ${problem}\n`);
        else if (isWrong) process.stdout.write("the site is shown as it is now\n");
        isWrong = problem !== null;
    };
    try {
        const { address } = await preview(from, { port, told, tell });
        process.stdout.write(`${from} is at ${address}\nIt follows what you save. Ctrl+C stops it.\n`);
    } catch (error) {
        const { code, message } = /** @type {NodeJS.ErrnoException} */ (error);
        stop(code === "EADDRINUSE" ? `something else is at port ${port}: choose another one with --port` : message);
    }
}

/** Makes a page of an XBIN file (T18). @param {string[]} words */
function importXbin(words) {
    const [file, ...others] = words;
    if (!file || others.length > 0) stop("say which file: nfox import <file.xb>");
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

/** Makes a video of a page (T21). @param {string[]} words */
async function video(words) {
    const told = { from: take(words, "--from"), to: take(words, "--to"), size: take(words, "--size") };
    const [name, ...others] = words;
    if (!name || others.length > 0) stop("say which page: nfox video <page>");
    // What is being made is then taken away.
    for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(1));
    const { isTTY } = process.stderr;
    try {
        const options = readOptions(told);
        const page = await readNamed(name);
        const isTaken = (/** @type {string} */ one) => existsSync(toFileName(one).replace(/js$/, "mp4"));
        const file = resolve(toFileName(freeName(page.name, isTaken)).replace(/js$/, "mp4"));
        /** @param {number} picture */
        const tell = picture => {
            if (isTTY && picture % PICTURES === 0) process.stderr.write(`\r${Math.floor((100 * picture) / options.last)} %`);
        };
        await makeVideo(page.text, file, { ...options, tell });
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

if (first === "--help" || first === "-h" || first === "help") process.stdout.write(HELP);
else if (first === "share") await share(rest);
else if (first === "import") importXbin(rest);
else if (first === "video") await video(rest);
else if (first === "site") site(rest);
else if (first === "serve") await serve(rest);
else if (first?.startsWith("-") || rest.length > 0) stop(`this is not a command\n\n${HELP}`);
else await run(first);
