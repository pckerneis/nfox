// Makes a site of a folder of pages (T16): nfox as it is, with these pages in place of the examples.

import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readPage } from "../engine/page.js";
import { CELL, COLUMNS, SIZES } from "../shell/fit.js";
import { fromFileName, wrongName } from "../shell/names.js";
import { readText } from "./folder.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const HOME = "home";
const SETTINGS = "site.json";
const LICENCES = ["LICENSE", "vendor/quickjs/LICENSE"];

/** @param {string} text */
const toHtml = text => text.replace(/[&<>"]/g, char => `&#${char.charCodeAt(0)};`);

/** Replaces something that has to be there. @param {string} text @param {RegExp} what @param {string} by */
const replace = (text, what, by) => {
    if (!what.test(text)) throw new Error(`nfox has changed: no ${what} in its files`);
    return text.replace(what, () => by);
};

/**
 * What the author of a site chooses.
 * @typedef {object} Settings
 * @property {string} [title]
 * @property {number} [fontSize] How high characters are, in pixels of the browser (E21).
 * @property {number} [minColumns] How many columns every screen shows, at least (E21).
 */

/** Refuses what is not a whole number between two others. @param {unknown} value @param {string} what @param {{ least: number, most: number }} limits */
function checkNumber(value, what, { least, most }) {
    if (value === undefined) return undefined;
    if (typeof value !== "number" || !Number.isInteger(value) || value < least || value > most)
        throw new Error(`${what} is a whole number from ${least} to ${most}`);
    return value;
}

/** Refuses settings that are wrong. @param {Record<string, unknown>} settings @returns {Settings} */
function check({ title, fontSize, minColumns, ...others }) {
    const [other] = Object.keys(others);
    if (other !== undefined) throw new Error(`there is no setting "${other}": only "title", "fontSize" and "minColumns"`);
    if (title !== undefined && (typeof title !== "string" || title.trim() === "")) throw new Error("the title is a text");
    return {
        title,
        fontSize: checkNumber(fontSize, "the size of characters", SIZES),
        minColumns: checkNumber(minColumns, "the least number of columns", COLUMNS),
    };
}

/** The settings kept next to the pages (T16). @param {string} folder @returns {Settings} */
function readSettings(folder) {
    const path = join(folder, SETTINGS);
    if (!existsSync(path)) return {};
    try {
        const settings = JSON.parse(readText(path));
        if (typeof settings !== "object" || settings === null || Array.isArray(settings)) throw new Error("it has to be { … }");
        return check(settings);
    } catch (error) {
        throw new Error(`${SETTINGS}: ${/** @type {Error} */ (error).message}`);
    }
}

/**
 * @param {string} from The folder of pages.
 * @param {string} to The folder of the site. What else it holds stays.
 * @param {Settings} [told] What the command says, that wins over the file.
 * @returns {{ names: string[], title: string, fontSize: number, minColumns?: number }} The names of its pages, and the settings used.
 */
export function makeSite(from, to, told = {}) {
    const own = readSettings(from);
    const checked = check({ ...told });
    const title = checked.title ?? own.title ?? "nfox";
    const fontSize = checked.fontSize ?? own.fontSize ?? CELL.height;
    const minColumns = checked.minColumns ?? own.minColumns;
    const pages = readdirSync(from)
        .sort()
        .flatMap(file => {
            const name = fromFileName(file);
            if (name === null) return [];
            const text = readText(join(from, file));
            try {
                const wrong = wrongName(name);
                if (wrong) throw new Error(wrong);
                return [{ name, text, about: readPage(text).about }];
            } catch (error) {
                throw new Error(`${file}: ${/** @type {Error} */ (error).message}`);
            }
        });
    const home = pages.find(({ name }) => name === HOME);
    if (!home) throw new Error(`a site needs a page named "${HOME}": there is no ${HOME}.js in ${from}`);
    const all = [home, ...pages.filter(page => page !== home)];
    const names = all.map(({ name }) => name);
    const description = (home.about.description ?? title).replace(/\s+/g, " ");

    /** @param {string} file @param {string} text */
    const write = (file, text) => {
        const path = join(to, file);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, text);
    };

    const offline = readText(join(ROOT, "offline.js"));
    const kept = [...offline.matchAll(/^ {4}"(.*)",$/gm)].map(([, file]) => file);
    for (const file of [...kept, ...LICENCES]) {
        if (file === "./" || file === "manifest.json" || file.startsWith("pages/")) continue;
        mkdirSync(dirname(join(to, file)), { recursive: true });
        copyFileSync(join(ROOT, file), join(to, file));
    }

    // The pages may be there already: the folder of pages can be that of the site.
    for (const { name, text } of all) write(`pages/${name}.js`, text);
    write("pages/index.json", `${JSON.stringify(names)}\n`);
    const files = [...kept.filter(file => !/^pages\/.*\.js$/.test(file)), ...names.map(name => `pages/${encodeURIComponent(name)}.js`)];
    write("offline.js", replace(offline, /const FILES = \[[\s\S]*?\];/, `const FILES = ${JSON.stringify(files, null, 4)};`));
    write(
        "manifest.json",
        `${JSON.stringify({ ...JSON.parse(readText(join(ROOT, "manifest.json"))), name: title, short_name: title, description }, null, 2)}\n`,
    );
    let index = readText(join(ROOT, "index.html"));
    const metas = Object.entries({ home: HOME, "font-size": fontSize, "min-columns": minColumns })
        .flatMap(([name, value]) => (value === undefined ? [] : [`<meta name="nfox-${name}" content="${value}">`]))
        .join("\n");
    index = replace(index, /<title>.*<\/title>/, `<title>${toHtml(title)}</title>\n${metas}`);
    index = replace(index, /<meta name="description" content=".*">/, `<meta name="description" content="${toHtml(description)}">`);
    write("index.html", index);
    // GitHub Pages then gives the files as they are.
    write(".nojekyll", "");
    return { names, title, fontSize, minColumns };
}
