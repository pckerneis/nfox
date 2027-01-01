// The terminal (part T of spec/platform.md).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { inflateSync } from "node:zlib";
import { VGA } from "../src/engine/colours.js";
import { readPage } from "../src/engine/page.js";
import { readLink } from "../src/shell/link.js";
import { Screen } from "../src/shell/screen.js";
import { Sound } from "../src/shell/sound.js";
import { CharacterPainter, nearest256 } from "../src/terminal/characters.js";
import { openFolder } from "../src/terminal/folder.js";
import { Gif, readGifOptions } from "../src/terminal/gif.js";
import { FONT, toPng } from "../src/terminal/images.js";
import { InputReader } from "../src/terminal/input.js";
import { preview } from "../src/terminal/preview.js";
import { makeSite } from "../src/terminal/site.js";
import { Speaker } from "../src/terminal/speaker.js";
import { placeIn, readOptions, toPixels, toSound } from "../src/terminal/video.js";
import { fetchPage, isWeb } from "../src/terminal/web.js";
import { fromXbin } from "../src/terminal/xbin.js";
import { colours, lines, open } from "./play.js";

/** @param {...string} parts What comes, one after the other. */
const read = (...parts) => {
    const reader = new InputReader();
    return parts.flatMap(part => reader.read(new TextEncoder().encode(part)));
};
/** @param {string} text */
const keys = text => read(text).flatMap(input => (input.kind === "key" ? [input.key] : []));

/** The clock of a test runs faster than the program: waits until it has read what it was given. @param {Speaker} speaker */
const isRead = async speaker => {
    while (speaker.program?.stdin?.writableLength) await new Promise(resolve => setTimeout(resolve, 1));
};

/** @param {(folder: string) => void} run */
const inFolder = run => {
    const folder = mkdtempSync(join(tmpdir(), "nfox-"));
    try {
        run(folder);
    } finally {
        rmSync(folder, { recursive: true });
    }
};

test("T2: keys, texts and the mouse are read", () => {
    assert.deepEqual(
        keys("\x1b[A\x1bOB\r\t\x1b[Z\x7f").map(({ key, shift = false }) => key + (shift ? "+" : "")),
        ["ArrowUp", "ArrowDown", "Enter", "Tab", "Tab+", "Backspace"],
    );
    assert.deepEqual(read("é"), [
        { kind: "key", key: { key: "é", place: undefined, down: true } },
        { kind: "text", text: "é" },
    ]);
    assert.deepEqual(
        read("\x1b[<0;3;2M\x1b[<32;4;2M\x1b[<0;4;2m\x1b[<65;1;1M").map(
            input => input.kind === "mouse" && [input.action, input.x, input.y, input.dy],
        ),
        [
            ["down", 2, 1, 0],
            ["move", 3, 1, 0],
            ["up", 3, 1, 0],
            ["wheel", 0, 0, 1],
        ],
    );
    assert.deepEqual(read("\x03"), [{ kind: "quit" }]);
});

test("T2: what is pasted is one text, even cut in pieces", () => {
    assert.deepEqual(read("\x1b[200~a\nb\x1b[A", "c\x1b[20", "1~\x1b", "[A"), [
        { kind: "text", text: "a\nb\x1b[Ac" },
        { kind: "key", key: { key: "ArrowUp", shift: false, ctrl: false, down: true } },
    ]);
});

test("T2: a lone escape is a key, once nothing follows", () => {
    const reader = new InputReader();
    assert.deepEqual(reader.read(Uint8Array.of(27)), []);
    assert.deepEqual(reader.flush(), [{ kind: "key", key: { key: "Escape", down: true } }]);
});

test("T8: a terminal that says when a key is let go is read", () => {
    const [down, up] = keys("\x1b[120;1:1;120u\x1b[120;1:3u");
    assert.deepEqual([down.down, down.place, up.down, up.place], [true, "KeyX", false, "KeyX"]);
    // On a French keyboard, W is where Z is on an American one.
    assert.equal(keys("\x1b[119::122;1:1;119u")[0].place, "KeyZ");
    assert.equal(keys("\x1b[122::119;1:1;122u")[0].place, undefined);
    assert.equal(keys("w")[0].place, "KeyZ");
    assert.deepEqual(
        read("\x1b[?31u\x1b_Gi=9;OK\x1b\\\x1b[6;32;16t\x1b[?1016;2$y\x1b[?62c").map(
            input => input.kind === "answer" && [input.name, input.ok],
        ),
        [
            ["keyboard", true],
            ["graphics", true],
            ["cell", true],
            ["pixels", true],
            ["attributes", true],
        ],
    );
});

test("T9: an image has the font of nfox, to the pixel", () => {
    const screen = new Screen(2, 1);
    screen.write(0, 0, "A▄", 14 + 16);
    const png = toPng(screen, 2);
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [32, 32]);
    const palette = png.indexOf("PLTE") + 4;
    const data = png.indexOf("IDAT");
    const pixels = inflateSync(png.subarray(data + 4, data + 4 + png.readUInt32BE(data - 4)));
    /** @param {number} x @param {number} y */
    const colour = (x, y) => png.readUIntBE(palette + 3 * pixels[y * 33 + 1 + x], 3);
    for (let y = 0; y < 32; y++)
        for (let x = 0; x < 32; x++) {
            const code = x < 16 ? 65 : 0xdc;
            const set = FONT[code * 16 + (y >> 1)] & (128 >> ((x >> 1) % 8));
            assert.equal(colour(x, y), set ? 0xffff55 : 0x0000aa);
        }
});

test("T9: elsewhere the characters of the terminal are used, and only what changed is sent", () => {
    const painter = new CharacterPainter(true);
    const screen = new Screen(4, 2);
    screen.write(0, 0, "ab♥c", 12);
    const first = painter.paint(screen);
    assert.match(first, /38;2;255;85;85/);
    assert.match(first, /ab♥\x1b\[1;4Hc/);
    const next = new Screen(4, 2);
    next.write(0, 0, "ab♥d", 12);
    assert.equal(painter.paint(next), "\x1b[1;4H\x1b[38;2;255;85;85;48;2;0;0;0md");
    assert.deepEqual([0x000000, 0xffffff, 0xff0000, 0x808080].map(nearest256), [16, 231, 196, 244]);
});

test("T12: a folder has one file per page, and what pages keep", () => {
    inFolder(folder => {
        const store = openFolder(folder);
        assert.deepEqual(store.list(), []);
        store.write("a:b", "text");
        assert.equal(readFileSync(join(folder, "a%3Ab.js"), "utf8"), "text");
        assert.deepEqual(
            store.list().map(({ name }) => name),
            ["a:b"],
        );
        const before = store.stamp("a:b");
        writeFileSync(join(folder, "a%3Ab.js"), "longer text");
        assert.notEqual(store.stamp("a:b"), before);
        store.remember("page:a:b", "{}");
        store.rename("a:b", "c");
        assert.deepEqual(
            [store.has("a:b"), store.read("c"), store.memory("page:c"), store.memory("page:a:b")],
            [false, "longer text", "{}", null],
        );
        store.remove("c");
        assert.deepEqual([store.list(), store.memory("page:c"), store.stamp("c")], [[], null, null]);
    });
});

test("T13: one command makes the share link of a page or of a file", async () => {
    const folder = mkdtempSync(join(tmpdir(), "nfox-"));
    try {
        const file = join(folder, "far.js");
        writeFileSync(file, "/* nfox 1 */\n/* drawing\nfar\n*/\n");
        /** @param {...string} words */
        const run = (...words) =>
            spawnSync(process.execPath, [new URL("../src/terminal/main.js", import.meta.url).pathname, ...words], {
                cwd: folder,
                encoding: "utf8",
            });
        assert.deepEqual(await readLink(run("share", file).stdout.trim()), { name: "far", text: "/* nfox 1 */\n/* drawing\nfar\n*/\n" });
        assert.equal((await readLink(run("share", "welcome").stdout.trim()))?.name, "welcome");
        assert.equal(run("share", "nowhere").status, 1);
    } finally {
        rmSync(folder, { recursive: true });
    }
});

test("T16: one command makes a site of a folder of pages", () => {
    inFolder(folder => {
        const pages = join(folder, "pages");
        const text = "/* nfox 1\ndescription: a <den>\n*/\n/* drawing\nfar\n*/\n";
        mkdirSync(pages);
        writeFileSync(join(pages, "far.js"), text);
        assert.throws(() => makeSite(pages, folder), /home/);
        writeFileSync(join(pages, "home.js"), text);
        writeFileSync(join(pages, "site.json"), '{ "title": "Fox & co" }');
        assert.deepEqual(makeSite(pages, folder), {
            names: ["home", "far"],
            title: "Fox & co",
            fontSize: 16,
            minColumns: undefined,
        });
        const index = readFileSync(join(folder, "index.html"), "utf8");
        for (const part of ["<title>Fox &#38; co</title>", 'content="a &#60;den&#62;"', '<meta name="nfox-home" content="home">'])
            assert.ok(index.includes(part), part);
        assert.equal(readFileSync(join(pages, "home.js"), "utf8"), text);
        assert.deepEqual(JSON.parse(readFileSync(join(pages, "index.json"), "utf8")), ["home", "far"]);
        assert.ok(index.includes('<meta name="nfox-font-size" content="16">'));
        for (const size of [8, 24.5, 65]) {
            writeFileSync(join(pages, "site.json"), JSON.stringify({ fontSize: size }));
            assert.throws(() => makeSite(pages, folder), /from 16 to 64/);
        }
        rmSync(join(pages, "site.json"));
        assert.throws(() => makeSite(pages, pages), /cannot be in the folder of its pages/);
        assert.ok(!existsSync(join(pages, "index.html")));
        // All that the browser is told to keep is there, and no example.
        const [, list] = /const FILES = (\[[\s\S]*?\]);/.exec(readFileSync(join(folder, "offline.js"), "utf8")) ?? [];
        const files = /** @type {string[]} */ (JSON.parse(list.replace(/,\s*\]/, "]")));
        assert.deepEqual(
            files.filter(file => /^pages\/.*js$/.test(file)),
            ["pages/home.js", "pages/far.js"],
        );
        for (const file of files) assert.ok(existsSync(join(folder, file)), file);
        writeFileSync(join(pages, "wrong.js"), "/* nfox 1");
        assert.throws(() => makeSite(pages, folder), /wrong\.js/);
    });
});

test("T16: a site keeps its settings next to its pages", () => {
    inFolder(folder => {
        const to = join(folder, "site");
        writeFileSync(join(folder, "home.js"), "/* nfox 1 */\n/* drawing\nfar\n*/\n");
        const settings = join(folder, "site.json");
        writeFileSync(settings, '{ "title": "Den", "fontSize": 24 }');
        assert.deepEqual(makeSite(folder, to), { names: ["home"], title: "Den", fontSize: 24, minColumns: undefined });
        const index = readFileSync(join(to, "index.html"), "utf8");
        assert.ok(index.includes("<title>Den</title>") && index.includes('<meta name="nfox-font-size" content="24">'));
        assert.ok(!index.includes("nfox-min-columns"));
        writeFileSync(settings, '{ "title": "Den", "fontSize": 24, "minColumns": 48 }');
        assert.deepEqual(makeSite(folder, to), { names: ["home"], title: "Den", fontSize: 24, minColumns: 48 });
        assert.ok(readFileSync(join(to, "index.html"), "utf8").includes('<meta name="nfox-min-columns" content="48">'));
        for (const wrong of ["{", "[]", "null", '{ "fontsize": 24 }', '{ "fontSize": "24" }', '{ "minColumns": 19 }', '{ "title": 1 }']) {
            writeFileSync(settings, wrong);
            assert.throws(() => makeSite(folder, join(folder, "none")), /site\.json/, wrong);
        }
        assert.ok(!existsSync(join(folder, "none")));
    });
});

test("T20: a site is shown while it is written, and follows its files", async () => {
    const folder = mkdtempSync(join(tmpdir(), "nfox-"));
    /** @param {string} name @param {string} drawing */
    const write = (name, drawing) => writeFileSync(join(folder, name), `/* nfox 1 */\n/* drawing\n${drawing}\n*/\n`);
    write("home.js", "far");
    write("a den.js", "den");
    writeFileSync(join(folder, "site.json"), '{ "title": "Den" }');
    /** @type {(string | null)[]} */
    const told = [];
    const { address, close } = await preview(folder, { port: 0, tell: problem => told.push(problem) });
    try {
        /** @param {string} path */
        const get = path => fetch(new URL(path, address));
        const index = await (await get("")).text();
        const [, key] = /<meta name="nfox-preview" content="(\w+)">/.exec(index) ?? [];
        assert.ok(key && index.includes("<title>Den</title>"));
        assert.deepEqual(await (await get("pages/index.json")).json(), ["home", "a den"]);
        assert.match(await (await get("pages/a%20den.js")).text(), /den/);
        assert.match((await get("src/site/preview.js")).headers.get("content-type") ?? "", /javascript/);
        for (const path of ["offline.js", "package.json", "pages/draw.js", "..%2fpackage.json", "%"])
            assert.equal((await get(path)).status, 404, path);

        const reader = (await get("changes")).body?.pipeThrough(new TextDecoderStream()).getReader();
        /** What a browser is told next. */
        const next = async () => {
            let text = "";
            while (!text.endsWith("\n\n")) text += (await reader?.read())?.value ?? assert.fail("it is closed");
            return JSON.parse(text.slice("data: ".length));
        };
        assert.equal((await next()).key, key);
        // A page with a mistake is shown too: the shell tells the mistake.
        writeFileSync(join(folder, "home.js"), "/* nfox 1");
        const saved = await next();
        assert.deepEqual([saved.key, saved.pages[0]], [key, { name: "home", text: "/* nfox 1" }]);
        write("new.js", "new");
        const added = await next();
        assert.notEqual(added.key, key);
        assert.ok((await (await get("")).text()).includes(added.key));
        // Settings that are wrong change nothing, until they are right.
        writeFileSync(join(folder, "site.json"), "{");
        while (!told.at(-1)) await new Promise(resolve => setTimeout(resolve, 20));
        assert.match(told.at(-1) ?? "", /site\.json/);
        assert.equal((await get("")).status, 200);
        writeFileSync(join(folder, "site.json"), '{ "fontSize": 32 }');
        assert.notEqual((await next()).key, added.key);
        assert.ok((await (await get("")).text()).includes('<meta name="nfox-font-size" content="32">'));
        assert.equal(told.at(-1), null);
        // Without a page "home", nfox opens as it does everywhere.
        rmSync(join(folder, "home.js"));
        assert.deepEqual(
            (await next()).pages.map((/** @type {{ name: string }} */ { name }) => name),
            ["a den", "new"],
        );
        assert.ok(!(await (await get("")).text()).includes("nfox-home"));
        assert.ok(!existsSync(join(folder, "index.html")));
    } finally {
        close();
        rmSync(folder, { recursive: true });
    }
});

test("T17: a page opens from the address of its file", async () => {
    const text = "/* nfox 1 */\n/* drawing\nfar é\n*/\n";
    /** @type {string[]} */
    const asked = [];
    /** @param {BodyInit} body @param {ResponseInit} [init] @returns {typeof fetch} */
    const answer = (body, init) => async address => {
        asked.push(`${address}`);
        return new Response(body, init);
    };
    const shown = "https://github.com/fox/pages/blob/main/a%20den.js";
    assert.deepEqual(await fetchPage(shown, answer(text)), { name: "a den", address: shown, text });
    assert.deepEqual(asked, ["https://github.com/fox/pages/raw/main/a%20den.js"]);
    assert.equal((await fetchPage("https://fox.example/", answer(text))).name, "fox.example");
    assert.equal((await fetchPage("https://fox.example/a%2Fb?raw=1", answer(text))).name, "a-b");

    await assert.rejects(fetchPage("http://fox.example/a.js", answer(text)), /https/);
    await assert.rejects(fetchPage("https://me:word@fox.example/a.js", answer(text)), /password/);
    assert.equal(asked.length, 3);
    const far = "https://fox.example/a.js";
    await assert.rejects(fetchPage(far, answer("", { status: 404 })), /nothing there/);
    await assert.rejects(fetchPage(far, answer("<p>", { headers: { "content-type": "text/html; charset=utf-8" } })), /web page/);
    await assert.rejects(fetchPage(far, answer(new Uint8Array([255, 254, 0]))), /not a text/);
    await assert.rejects(fetchPage(far, answer(new Uint8Array(4 * 1024 * 1024 + 1))), /too large/);
    await assert.rejects(
        fetchPage(far, async () => {
            throw new TypeError("fetch failed");
        }),
        /reached/,
    );
    assert.deepEqual(["https://a.example", "http://a.example", "night", "./night.js"].map(isWeb), [true, true, false, false]);
});

/**
 * An XBIN file.
 * @param {number} columns
 * @param {number} rows
 * @param {number} flags 1 for a palette, 2 for a font, 4 when it is compressed, 8 without blinking, 16 for 512 characters.
 * @param {...ArrayLike<number>} parts
 */
const xbin = (columns, rows, flags, ...parts) =>
    Uint8Array.from([
        ...[88, 66, 73, 78, 26, columns & 255, columns >> 8, rows & 255, rows >> 8, 16, flags],
        ...parts.flatMap(part => Array.from(part)),
    ]);
/** What the picture of a page is. @param {Uint8Array} file */
const imported = file => {
    const engine = open(fromXbin(file).text);
    return { engine, shown: lines(engine), ...engine.last };
};

test("T18: an XBIN file gives its characters and its colours", () => {
    const { engine, shown, columns, rows } = imported(xbin(3, 2, 8, [1, 0x9e, 42, 7, 47, 7, 0, 0x17, 255, 0x0c, 219, 4]));
    assert.deepEqual([shown, columns, rows], [["☺*/", "  █"], 40, 2]);
    assert.deepEqual(
        [colours(engine, 3), colours(engine, 3, 1)],
        [
            [0x9e, 7, 7],
            [0x17, 7, 4],
        ],
    );
    // The size stays, even when nothing is on the right nor at the bottom.
    const wide = imported(xbin(90, 3, 8, Array(90 * 3 * 2).fill(0)));
    assert.deepEqual([wide.columns, wide.rows], [90, 3]);
});

test("T18: a compressed XBIN file gives the same page", () => {
    const plain = [65, 1, 66, 2, 67, 3, 67, 4, 68, 5, 69, 5, 70, 6, 70, 6];
    const packed = [0x01, 65, 1, 66, 2, 0x41, 67, 3, 4, 0x81, 5, 68, 69, 0xc1, 70, 6];
    assert.equal(fromXbin(xbin(8, 1, 12, packed)).text, fromXbin(xbin(8, 1, 8, plain)).text);
    assert.throws(() => fromXbin(xbin(7, 1, 12, packed)), /damaged/);
});

test("T18: the colours that are not those of the VGA are in palette", () => {
    const palette = VGA.flat();
    palette.splice(18, 3, 63, 33, 0);
    const { text, notes } = fromXbin(xbin(1, 1, 11, palette, FONT, [65, 6]));
    assert.deepEqual([text.match(/palette.*/g), notes], [["palette[6] = [63, 33, 0]"], []]);
    assert.equal(open(text).mistake, null);
});

test("T18: cells that blink do so in the code of the page", () => {
    const cells = [65, 0x9e, 66, 0x1e];
    const { engine, shown } = imported(xbin(2, 1, 0, cells));
    assert.deepEqual([shown, colours(engine, 2)], [["AB"], [0x1e, 0x1e]]);
    assert.deepEqual([lines(engine, 2048), colours(engine, 2)], [[" B"], [0x1e, 0x1e]]);
    assert.deepEqual(lines(engine, 4096), ["AB"]);
});

test("F35, T18: the author and the title of the file go to the header", () => {
    /** @param {string} title @param {string} author */
    const sauce = (title, author) => {
        const record = new Uint8Array(128);
        record.set(new TextEncoder().encode(`SAUCE00${title.padEnd(35)}${author.padEnd(20, "\0")}`));
        return record;
    };
    const cells = [65, 7];
    const { text } = fromXbin(xbin(1, 1, 8, cells, sauce("night */ day", "fox")));
    assert.equal(text, "/* nfox 1\nauthor: fox\ndescription: night * / day\n*/\n/* drawing\nA\n*/\n");
    assert.deepEqual(readPage(text).about, { author: "fox", description: "night * / day" });
    assert.match(fromXbin(xbin(1, 1, 8, cells, sauce("", ""))).text, /^\/\* nfox 1 \*\/\n/);
    // The record is not a part of the picture.
    assert.throws(() => fromXbin(xbin(2, 1, 8, cells, sauce("", ""))), /end of the file/);
});

test("T18: what nfox cannot show is told", () => {
    const { text, notes } = fromXbin(xbin(2, 1, 26, new Uint8Array(512 * 16), [65, 0x0f, 66, 0x02]));
    assert.deepEqual(lines(open(text)), ["?B"]);
    assert.match(notes.join(), /512.*font/);
    assert.throws(() => fromXbin(new TextEncoder().encode("a drawing, not a screen")), /not an XBIN/);
    assert.throws(() => fromXbin(xbin(2, 1, 8, [65, 7, 66])), /end of the file/);
    assert.throws(() => fromXbin(xbin(201, 1, 8)), /200 columns/);
    assert.throws(() => fromXbin(xbin(0, 0, 8)), /no picture/);
});

test("T18: the command keeps the page in the folder, and replaces none", () => {
    inFolder(folder => {
        const file = join(folder, "a #1.XB");
        writeFileSync(file, xbin(1, 1, 8, [65, 7]));
        const home = join(folder, "home");
        mkdirSync(home);
        /** @param {...string} words */
        const run = (...words) =>
            spawnSync(process.execPath, [new URL("../src/terminal/main.js", import.meta.url).pathname, "import", ...words], {
                cwd: home,
                encoding: "utf8",
            });
        for (const name of ["a -1.js", "a -1 2.js"]) {
            const path = join(home, name);
            // The folder can be a link: what is written is compared by its end.
            assert.ok(run(file).stdout.endsWith(`${join("home", name)}\n`));
            assert.equal(readFileSync(path, "utf8"), "/* nfox 1 */\n/* drawing\nA\n*/\n");
        }
        assert.deepEqual([run().status, run(join(folder, "nowhere.xb")).status], [1, 1]);
    });
});

test("T19: a command is given the folder of pages, from where it is run", () => {
    inFolder(folder => {
        const text = "/* nfox 1 */\n/* drawing\nnight\n*/\n";
        for (const name of ["pages", "home"]) mkdirSync(join(folder, name));
        writeFileSync(join(folder, "pages", "night.js"), text);
        writeFileSync(join(folder, "a.xb"), xbin(1, 1, 8, [65, 7]));
        /** @param {string} from @param {...string} words */
        const run = (from, ...words) =>
            spawnSync(process.execPath, [new URL("../src/terminal/main.js", import.meta.url).pathname, ...words], {
                cwd: join(folder, from),
                encoding: "utf8",
            });
        const link = run("pages", "share", "night").stdout;
        assert.match(link, /^https:/);
        assert.equal(run(".", "share", "night", "--folder", "./pages").stdout, link);
        assert.equal(run("home", "--folder", join(folder, "pages"), "share", "night").stdout, link);
        assert.equal(run(".", "share", "night").status, 1);

        // The folder can be a link: what is written is compared by its end.
        assert.ok(run("home", "--folder", "../pages", "import", "../a.xb").stdout.endsWith(`${join("pages", "a.js")}\n`));
        assert.ok(existsSync(join(folder, "pages", "a.js")));
        assert.ok(!existsSync(join(folder, "home", "a.js")));

        assert.equal(run(".", "--folder", "nowhere", "share", "welcome").status, 1);
        assert.ok(!existsSync(join(folder, "nowhere")));
        assert.equal(run(".", "--folder").status, 1);

        writeFileSync(join(folder, "pages", "home.js"), text);
        assert.match(run("pages", "site", "..").stdout, /has home, a, night/);
        assert.match(run(".", "site", "site", "--folder", "pages").stdout, /^site has home/);
        assert.ok(existsSync(join(folder, "index.html")) && existsSync(join(folder, "site", "index.html")));
    });
});

test("T19: what a command does not know is refused, and says why", () => {
    inFolder(folder => {
        /** @type {[string[], RegExp][]} */
        const wrong = [
            [["video", "--form", "3", "night"], /--form/],
            [["share", "night", "--port", "3"], /"nfox share" has no option --port/],
            [["--size", "64x64"], /"nfox" has no option --size/],
            [["video"], /nfox video <page>/],
            [["serve", "pages"], /nfox serve --folder pages/],
            [["site", "pages", "site"], /nfox site site --folder pages/],
            [["site", "--title", "Den", "site"], /site\.json/],
            [["nowhere", "night"], /"nowhere" is not a command/],
        ];
        /** @param {string[]} words */
        const run = words =>
            spawnSync(process.execPath, [new URL("../src/terminal/main.js", import.meta.url).pathname, ...words], {
                cwd: folder,
                encoding: "utf8",
            });
        for (const [words, reason] of wrong) {
            const { status, stderr } = run(words);
            assert.equal(status, 1, words.join(" "));
            assert.match(stderr, reason);
        }
        assert.match(run(["video", "--help"]).stdout, /--from <time>/);
        assert.deepEqual(readdirSync(folder), []);
    });
});

test("T14: editors find the types of a page in the folder, and they have all the names", () => {
    inFolder(folder => {
        // A folder of something else stays as it is.
        writeFileSync(join(folder, "other.js"), "export const a = 1;\n");
        const store = openFolder(folder);
        assert.deepEqual(readdirSync(folder), ["other.js"]);
        store.write("night", "/* nfox 1 */\n/* drawing\nnight\n*/\n");
        assert.ok(existsSync(join(folder, "nfox.d.ts")));
        rmSync(join(folder, "nfox.d.ts"));
        openFolder(folder);
        const types = readFileSync(join(folder, "nfox.d.ts"), "utf8");
        assert.ok(JSON.parse(readFileSync(join(folder, "jsconfig.json"), "utf8")).include.includes("nfox.d.ts"));
        const api = readFileSync(new URL("../spec/api.md", import.meta.url), "utf8");
        const table = api.slice(api.indexOf("## All the names"), api.indexOf("- **N1**"));
        const names = [...table.matchAll(/^\| (`.*?) \|/gm)].flatMap(([, cell]) => [...cell.matchAll(/`(\w+)`/g)].map(([, name]) => name));
        assert.deepEqual([...types.matchAll(/^declare (?:const|var|function) (\w+)/gm)].map(([, name]) => name).sort(), names.sort());
    });
});

test("T7, T15 sound that starts late, or starts again, does not make the rest late", async context => {
    const folder = mkdtempSync(join(tmpdir(), "nfox-"));
    const heard = join(folder, "heard");
    const path = process.env.PATH;
    writeFileSync(join(folder, "paplay"), `#!/bin/sh\nexec /bin/cat > "${heard}"\n`, { mode: 0o755 });
    process.env.PATH = folder;
    let now = 0;
    const speaker = new Speaker(
        () => {},
        () => now,
    );
    context.after(() => {
        process.env.PATH = path;
        speaker.stop();
        rmSync(folder, { recursive: true });
    });
    const block = new Uint8Array(800).fill(255);
    speaker.play(block);
    const { program } = speaker;
    assert.ok(program?.stdin);
    now = 10_000;
    // The page starts again five times at once: each time, 100 ms of sound.
    for (let i = 0; i < 5; i++) speaker.play(block);
    // Then it plays as usual.
    for (let i = 0; i < 100; i++) {
        now += 10;
        speaker.play(new Uint8Array(80).fill(255));
        await isRead(speaker);
    }
    const done = new Promise(resolve => program.once("close", resolve));
    program.stdin.end();
    await done;
    const milliseconds = readFileSync(heard).length / 2 / 48;
    // 100 of silence at the start, one second of sound, and at most 100 that wait.
    assert.ok(milliseconds >= 1100 && milliseconds <= 1200, `${milliseconds} ms were given`);
});

test("C12, T7 a page that starts is given whole to the program, without a hole", async context => {
    const folder = mkdtempSync(join(tmpdir(), "nfox-"));
    const heard = join(folder, "heard");
    const path = process.env.PATH;
    writeFileSync(join(folder, "ffplay"), `#!/bin/sh\nexec /bin/cat > "${heard}"\n`, { mode: 0o755 });
    process.env.PATH = folder;
    let now = 0;
    const speaker = new Speaker(
        () => {},
        () => now,
    );
    context.after(() => {
        process.env.PATH = path;
        speaker.stop();
        rmSync(folder, { recursive: true });
    });
    assert.equal(speaker.open(), Infinity);
    while (!speaker.program?.spawnargs.includes("-nodisp")) await new Promise(resolve => setTimeout(resolve, 5));
    const { program } = speaker;
    now = 1000;
    assert.equal(speaker.open(), Infinity);
    // The loudspeakers open, and little silence is left.
    speaker.hear("ffplay", `  ${((speaker.given - 50) / 1000).toFixed(2)} M-A:  0.000 fd=   0\r`);
    const wait = speaker.open();
    assert.ok(wait >= 0 && wait <= 100, `${wait}`);
    // A sound of half a second: it changes all the time, so that none of it is silence.
    const bytes = Uint8Array.from({ length: 8000 }, (_, i) => (i < 4000 ? 28 + ((i >> 2) % 2) * 200 : 128));
    speaker.play(bytes.subarray(0, 800));
    now += wait;
    for (let at = 800; at < 8000; at += 128) {
        now += 16;
        speaker.look();
        speaker.play(bytes.subarray(at, at + 128));
        await isRead(speaker);
    }
    const done = new Promise(resolve => program?.once("close", resolve));
    program?.stdin?.end();
    await done;
    const data = readFileSync(heard);
    const loud = Array.from({ length: data.length / 2 }, (_, i) => i).filter(i => Math.abs(data.readInt16LE(2 * i)) > 3000);
    const milliseconds = ((loud.at(-1) ?? 0) - loud[0]) / 48;
    assert.ok(Math.abs(milliseconds - 500) < 2, `${milliseconds} ms were heard`);
});

test("C12, T7 a program that is slow to start is waited for, and not started again", async context => {
    const folder = mkdtempSync(join(tmpdir(), "nfox-"));
    const path = process.env.PATH;
    writeFileSync(join(folder, "ffplay"), "#!/bin/sh\nexec /bin/sleep 60\n", { mode: 0o755 });
    process.env.PATH = folder;
    let now = 0;
    const speaker = new Speaker(
        () => {},
        () => now,
    );
    context.after(() => {
        process.env.PATH = path;
        speaker.stop();
        rmSync(folder, { recursive: true });
    });
    speaker.open();
    while (!speaker.program?.spawnargs.includes("-nodisp")) await new Promise(resolve => setTimeout(resolve, 5));
    const { program } = speaker;
    // On macOS, what a program has not read waits here.
    if (program.stdin) Object.defineProperty(program.stdin, "writableLength", { value: 30_000, configurable: true });
    for (; now < 6000; now += 20) assert.equal(speaker.open(), Infinity);
    assert.equal(speaker.program, program);
    if (program.stdin) Reflect.deleteProperty(program.stdin, "writableLength");
    speaker.hear("ffplay", `  ${((speaker.given - 50) / 1000).toFixed(2)} M-A:  0.000 fd=   0\r`);
    assert.ok(speaker.open() <= 100);
});

test("T15 what a program says it has not played yet is made up for", async context => {
    const folder = mkdtempSync(join(tmpdir(), "nfox-"));
    const path = process.env.PATH;
    for (const name of ["paplay", "aplay", "play", "ffplay"])
        writeFileSync(join(folder, name), "#!/bin/sh\nexec /bin/cat > /dev/null\n", { mode: 0o755 });
    process.env.PATH = folder;
    let now = 0;
    const speaker = new Speaker(
        () => {},
        () => now,
    );
    context.after(() => {
        process.env.PATH = path;
        speaker.stop();
        rmSync(folder, { recursive: true });
    });
    /** Plays for some time, as pages do. @param {number} time @returns {Promise<number>} What the program was given, in milliseconds. */
    const playFor = async time => {
        const before = speaker.given;
        for (let i = 0; i < time; i += 10) {
            now += 10;
            speaker.play(new Uint8Array(80).fill(255));
            await isRead(speaker);
        }
        return speaker.given - before;
    };
    /** @param {number} late */
    const say = late => speaker.hear("ffplay", `   ${((speaker.given - late) / 1000).toFixed(2)} M-A:  0.000 fd=   0\r`);

    // It runs, but the loudspeakers are not open yet.
    speaker.play(new Uint8Array(80));
    speaker.hear("ffplay", "    nan M-A:    nan fd=   0\r");
    assert.equal(await playFor(1000), 0);
    say(0);
    assert.ok((await playFor(1000)) >= 990);

    say(150);
    assert.ok((await playFor(1000)) >= 990);
    say(1200);
    assert.equal(await playFor(1100), 0);
    assert.ok((await playFor(610)) > 500);
    // It says the same once it has caught up: it is its own delay.
    say(1200);
    await playFor(100);
    say(1200);
    assert.ok((await playFor(1000)) >= 990);
});

test("T7 a program is never left without sound, and starts again when it takes nothing more", async context => {
    const folder = mkdtempSync(join(tmpdir(), "nfox-"));
    const path = process.env.PATH;
    for (const name of ["paplay", "aplay", "play"]) writeFileSync(join(folder, name), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    // It reads about two seconds of sound, then nothing more.
    writeFileSync(join(folder, "ffplay"), "#!/bin/sh\n/usr/bin/head -c 200000 > /dev/null\nexec /bin/sleep 60\n", { mode: 0o755 });
    process.env.PATH = folder;
    let now = 0;
    const speaker = new Speaker(
        () => {},
        () => now,
    );
    context.after(() => {
        process.env.PATH = path;
        speaker.stop();
        rmSync(folder, { recursive: true });
    });
    speaker.play(new Uint8Array(80));
    while (!speaker.program?.spawnargs.includes("-nodisp")) await new Promise(resolve => setTimeout(resolve, 5));
    const { program, given } = speaker;
    // The loudspeakers open: from then on, no page plays, and silence follows.
    speaker.hear("ffplay", `  ${(given / 1000 - 0.1).toFixed(2)} M-A:  0.000 fd=   0\r`);
    for (let i = 0; i < 50; i++) {
        now += 20;
        speaker.look();
        await isRead(speaker);
    }
    assert.ok(speaker.given - given >= 1000, `${speaker.given - given} ms were given`);

    // What it does not read piles up, then another one takes its place.
    for (let i = 0; i < 1000 && speaker.program === program; i++) {
        now += 20;
        speaker.look();
        if (i % 50 === 0) await new Promise(resolve => setTimeout(resolve, 1));
    }
    assert.notEqual(speaker.program, program);
    assert.ok(speaker.program?.spawnargs.includes("-nodisp"));
});

test("T21: a video is told its moment and its size", () => {
    const size = { width: 1080, height: 1920 };
    assert.deepEqual(readOptions({}), { first: 0, last: 900, size });
    assert.deepEqual(readOptions({ from: "1:04" }), { first: 1920, last: 2820, size });
    assert.deepEqual(readOptions({ from: "0.5", to: "1:00:01", size: "1080x1350" }), {
        first: 15,
        last: 108030,
        size: { width: 1080, height: 1350 },
    });
    for (const wrong of [{ from: "a" }, { to: "1:" }, { to: "0" }, { from: "9", to: "8" }, { size: "1080" }, { size: "1081x1080" }])
        assert.throws(() => readOptions(wrong), JSON.stringify(wrong));
});

test("T21: the page of a video is whole, in the middle, on its colour 0", () => {
    const size = { width: 1080, height: 1920 };
    assert.deepEqual(placeIn({ columns: 30, rows: 10 }, size), { width: 240, height: 427, x: 0, y: 133, scale: 4.5 });
    const high = placeIn({ columns: 10, rows: 100 }, size);
    assert.deepEqual([high.width, high.height, high.x, high.y], [900, 1600, 410, 0]);

    const engine = open('/* nfox 1 */\n/* drawing\n▄\n*/\npalette[0] = [0, 0, 63]\nink("▄", 14)');
    const pixels = toPixels(engine.picture(0), 0, { width: 322, height: 322, x: 1, y: 1 });
    /** @param {number} x @param {number} y */
    const at = (x, y) => pixels.readUIntBE((y * 322 + x) * 3, 3);
    for (let y = 0; y < 18; y++)
        for (let x = 0; x < 10; x++) assert.equal(at(x, y), x > 0 && x < 9 && y > 8 && y < 17 ? 0xffff55 : 0x0000ff, `${x}, ${y}`);
});

test("T21: the sound of a video is that of the page, and goes softly where it is cut", () => {
    const bytes = Uint8Array.from({ length: 12000 }, (_, t) => (t & 32 ? 200 : 60));
    const expected = new Sound(48000).convert(bytes);
    for (const from of [0, 9000]) {
        const sound = toSound(bytes, from);
        const length = (bytes.length - from) * 6;
        assert.equal(sound.length, 2 * length);
        /** @param {number} i */
        const at = i => sound.readInt16LE(2 * i);
        for (const i of [600, 5000, length - 600]) assert.equal(at(i), Math.round(expected[6 * from + i] * 32767));
        assert.equal(at(0), from === 0 ? Math.round(expected[0] * 32767) : 0);
        assert.equal(at(length - 1), 0);
    }
});

test("T21: the command writes a video next to the others, and says what is wrong", () => {
    inFolder(folder => {
        const bin = join(folder, "bin");
        mkdirSync(bin);
        // In place of ffmpeg: it writes how many bytes it was given.
        const program = `#!${process.execPath}
let size = 0;
process.stdin.on("data", data => { size += data.length; });
process.stdin.on("end", () => require("node:fs").writeFileSync(process.argv.at(-1), String(size)));
`;
        writeFileSync(join(bin, "ffmpeg"), program, { mode: 0o755 });
        writeFileSync(join(folder, "one.js"), "/* nfox 1 */\n/* drawing\n#\n*/\n");
        writeFileSync(join(folder, "loud.js"), "/* nfox 1 */\n/* drawing\n#\n*/\naudio = t => t");
        writeFileSync(join(folder, "wrong.js"), "/* nfox 1 */\n/* drawing\n#\n*/\nnowhere()");
        writeFileSync(join(folder, "late.js"), '/* nfox 1 */\n/* drawing\n#\n*/\nshow("#", t => t > 4000 ? nowhere() : 1)');
        /** @param {string} path @param {...string} words */
        const run = (path, ...words) =>
            spawnSync(
                process.execPath,
                [new URL("../src/terminal/main.js", import.meta.url).pathname, "video", "--folder", folder, ...words],
                {
                    cwd: folder,
                    env: { ...process.env, PATH: path },
                    encoding: "utf8",
                },
            );
        for (const name of ["one.mp4", "one 2.mp4"]) {
            assert.match(run(bin, "one", "--from", "1", "--to", "2", "--size", "64x64").stdout, new RegExp(`/${name}\n$`));
            // 30 pictures of the smallest page, 40 columns by 20 lines.
            assert.equal(readFileSync(join(folder, name), "utf8"), `${30 * 320 * 320 * 3}`);
        }
        // The sound comes last: 48000 samples a second.
        assert.equal(run(bin, "loud", "--to", "2").status, 0);
        assert.equal(readFileSync(join(folder, "loud.mp4"), "utf8"), `${2 * 2 * 48000}`);

        assert.match(run(bin, "wrong").stderr, /line 5: /);
        assert.match(run(bin, "late", "--to", "1").stderr, /line 5: /);
        assert.match(run(folder, "one").stderr, /needs the program ffmpeg/);
        for (const name of ["wrong", "late", "one 3"]) assert.ok(!existsSync(join(folder, `${name}.mp4`)), name);
    });
});

/**
 * Reads a GIF as a browser does: what is seen after each picture, and how long it stays.
 * @param {Buffer} file
 */
function readGif(file) {
    assert.equal(file.toString("latin1", 0, 6), "GIF89a");
    const width = file.readUInt16LE(6);
    const height = file.readUInt16LE(8);
    const seen = Buffer.alloc(width * height * 3);
    const pictures = [];
    let delay = 0;
    let at = 13;
    const blocks = () => {
        const parts = [];
        for (; file[at] !== 0; at += file[at] + 1) parts.push(file.subarray(at + 1, at + 1 + file[at]));
        at++;
        return Buffer.concat(parts);
    };
    while (file[at] !== 0x3b) {
        if (file[at] === 0x21) {
            if (file[at + 1] === 0xf9) delay = file.readUInt16LE(at + 4);
            at += 2;
            blocks();
            continue;
        }
        assert.equal(file[at], 0x2c);
        const [left, top, across] = [1, 3, 5].map(place => file.readUInt16LE(at + place));
        const table = file.subarray(at + 10, at + 10 + 96);
        at += 106;
        const bits = file[at++];
        const data = blocks();
        /** @type {number[][]} */
        let known = [];
        let size = 0;
        const clear = () => {
            known = Array.from({ length: (1 << bits) + 2 }, (_, i) => [i]);
            size = bits + 1;
        };
        clear();
        /** @type {number[]} */
        const numbers = [];
        /** @type {number[] | null} */
        let last = null;
        for (let bit = 0; ; ) {
            let code = 0;
            for (let i = 0; i < size; i++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i;
            if (code === 1 << bits) {
                clear();
                last = null;
                continue;
            }
            if (code === (1 << bits) + 1) break;
            assert.ok(code < known.length || (last && code === known.length), "a code that nobody knows");
            /** @type {number[]} */
            const run = known[code] ?? [...(last ?? []), (last ?? [])[0]];
            if (last && known.length < 4096) known.push([...last, run[0]]);
            if (known.length === 1 << size && size < 12) size++;
            for (const number of run) numbers.push(number);
            last = run;
        }
        for (const [i, number] of numbers.entries())
            if (number !== 16)
                table.copy(seen, ((top + Math.floor(i / across)) * width + left + (i % across)) * 3, number * 3, number * 3 + 3);
        pictures.push({ delay, pixels: Buffer.from(seen) });
    }
    return { width, height, pictures };
}

test("T22: a GIF is told its moment", () => {
    assert.deepEqual(readGifOptions({}), { first: 0, last: 250 });
    assert.deepEqual(readGifOptions({ from: "1:04", to: "1:05.2" }), { first: 1600, last: 1630 });
    assert.throws(() => readGifOptions({ from: "9", to: "8" }));
});

test("T22: a GIF keeps each pixel, however large and varied it is", () => {
    const [width, height] = [320, 200];
    let chance = 1;
    // Noise fills the table of the format many times; the others are still, or change in one place.
    const noise = Buffer.alloc(width * height * 3);
    for (let at = 0; at < noise.length; at += 3) {
        chance = (chance * 48271) % 2147483647;
        noise.writeUIntBE(((chance >> 8) % 16) << 16, at, 3);
    }
    const dot = Buffer.from(noise);
    dot.writeUIntBE(0x123456, (100 * width + 50) * 3, 3);
    const plain = Buffer.alloc(noise.length, 7);
    const gif = new Gif(width, height);
    for (const pixels of [noise, noise, Buffer.from(noise), dot, plain, noise]) gif.add(pixels);
    const { pictures } = readGif(gif.end());
    assert.deepEqual(
        pictures.map(({ delay }) => delay),
        [12, 4, 4, 4],
    );
    for (const [i, pixels] of [noise, dot, plain, noise].entries()) assert.ok(pictures[i].pixels.equals(pixels), `picture ${i}`);

    // Runs of every length end where the size of codes may change.
    for (let length = 1; length < 1500; length++) {
        const small = new Gif(length, 1);
        const pixels = noise.subarray(0, length * 3);
        small.add(pixels);
        assert.ok(readGif(small.end()).pictures[0].pixels.equals(pixels), `${length} pixels`);
    }
});

test("T22: the command writes a GIF of the size of the page, with the colours of each moment", () => {
    inFolder(folder => {
        const page = '/* nfox 1 */\n/* drawing\n█\n*/\nink("█", t => { palette[1] = [t < 12000 ? 63 : 0, 0, 63]; return 1; })';
        writeFileSync(join(folder, "one.js"), page);
        writeFileSync(join(folder, "late.js"), '/* nfox 1 */\n/* drawing\n#\n*/\nshow("#", t => t > 4000 ? nowhere() : 1)');
        /** @param {...string} words */
        const run = (...words) =>
            spawnSync(process.execPath, [new URL("../src/terminal/main.js", import.meta.url).pathname, "gif", ...words], {
                cwd: folder,
                // No other program is needed.
                env: { ...process.env, PATH: folder },
                encoding: "utf8",
            });
        for (const name of ["one.gif", "one 2.gif"]) {
            assert.match(run("one", "--from", "1", "--to", "2").stdout, new RegExp(`/${name}\n$`));
            const { width, height, pictures } = readGif(readFileSync(join(folder, name)));
            // The smallest page, 40 columns and one line.
            assert.deepEqual([width, height], [320, 16]);
            assert.deepEqual(
                pictures.map(({ delay, pixels }) => [delay, pixels.readUIntBE(0, 3)]),
                [
                    [52, 0xff00ff],
                    [48, 0x0000ff],
                ],
            );
        }
        assert.match(run("late").stderr, /line 5: /);
        assert.ok(!existsSync(join(folder, "late.gif")));
        assert.match(run("one", "--size", "64x64").stderr, /no option --size/);
    });
});
