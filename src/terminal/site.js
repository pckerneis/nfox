// Makes a site of a folder of pages (T16): nfox as it is, with these pages in place of the examples.

import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readPage } from "../engine/page.js";
import { CELL, COLUMNS, SIZES } from "../shell/fit.js";
import { fromFileName, toFileName, wrongName } from "../shell/names.js";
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

/** Whether a file of the folder of pages counts for the site. @param {string} file */
export const isOfSite = file => file === SETTINGS || fromFileName(file) !== null;

/**
 * A site, before its files are made.
 * @typedef {object} Site
 * @property {string} title
 * @property {number} fontSize
 * @property {number} [minColumns]
 * @property {{ name: string, text: string }[]} pages At least one. The first one is `home`, if there is one.
 */

/**
 * Reads a folder of pages. Their text can have mistakes, and none may be `home`.
 * @param {string} from
 * @returns {Site}
 */
export function readSite(from) {
    const own = readSettings(from);
    const pages = readdirSync(from)
        .sort()
        .flatMap(file => {
            const name = fromFileName(file);
            if (name === null) return [];
            const wrong = wrongName(name);
            if (wrong) throw new Error(`${file}: ${wrong}`);
            return [{ name, text: readText(join(from, file)) }];
        });
    const home = pages.find(({ name }) => name === HOME);
    if (pages.length === 0) throw new Error(`there is no page in ${from}`);
    return {
        title: own.title ?? "nfox",
        fontSize: own.fontSize ?? CELL.height,
        minColumns: own.minColumns,
        pages: home ? [home, ...pages.filter(page => page !== home)] : pages,
    };
}

/** What a page says of itself, if it can be read. @param {string} text */
function describe(text) {
    try {
        return readPage(text).about.description;
    } catch {
        return undefined;
    }
}

/**
 * The files of a site, by their path in it.
 * @param {Site} site
 * @param {[name: string, value: string][]} [others] What else its `index.html` says.
 * @returns {{ texts: Map<string, string>, copied: string[] }} Those that are made, and those of nfox that stay as they are.
 */
export function siteFiles({ title, fontSize, minColumns, pages }, others = []) {
    const names = pages.map(({ name }) => name);
    const description = (describe(pages[0].text) ?? title).replace(/\s+/g, " ");
    /** @type {Map<string, string>} */
    const texts = new Map();

    const offline = readText(join(ROOT, "offline.js"));
    const kept = [...offline.matchAll(/^ {4}"(.*)",$/gm)].map(([, file]) => file);
    const copied = [...kept.filter(file => file !== "./" && file !== "manifest.json" && !file.startsWith("pages/")), ...LICENCES];

    for (const { name, text } of pages) texts.set(`pages/${name}.js`, text);
    texts.set("pages/index.json", `${JSON.stringify(names)}\n`);
    const files = [...kept.filter(file => !/^pages\/.*\.js$/.test(file)), ...names.map(name => `pages/${encodeURIComponent(name)}.js`)];
    texts.set("offline.js", replace(offline, /const FILES = \[[\s\S]*?\];/, `const FILES = ${JSON.stringify(files, null, 4)};`));
    texts.set(
        "manifest.json",
        `${JSON.stringify({ ...JSON.parse(readText(join(ROOT, "manifest.json"))), name: title, short_name: title, description }, null, 2)}\n`,
    );
    let index = readText(join(ROOT, "index.html"));
    const metas = [
        ...Object.entries({
            "nfox-home": names[0] === HOME ? HOME : undefined,
            "nfox-font-size": fontSize,
            "nfox-min-columns": minColumns,
        }),
        ...others,
    ]
        .flatMap(([name, value]) => (value === undefined ? [] : [`<meta name="${name}" content="${value}">`]))
        .join("\n");
    index = replace(index, /<title>.*<\/title>/, `<title>${toHtml(title)}</title>\n${metas}`);
    index = replace(index, /<meta name="description" content=".*">/, `<meta name="description" content="${toHtml(description)}">`);
    texts.set("index.html", index);
    // GitHub Pages then gives the files as they are.
    texts.set(".nojekyll", "");
    return { texts, copied };
}

/**
 * @param {string} from The folder of pages.
 * @param {string} to The folder of the site. What else it holds stays.
 * @returns {{ names: string[], title: string, fontSize: number, minColumns?: number }} The names of its pages, and the settings used.
 */
export function makeSite(from, to) {
    // Its own files would be taken for pages the next time.
    if (resolve(from) === resolve(to)) throw new Error("the site cannot be in the folder of its pages: choose another one");
    const site = readSite(from);
    if (site.pages[0].name !== HOME) throw new Error(`a site needs a page named "${HOME}": there is no ${HOME}.js in ${from}`);
    for (const { name, text } of site.pages) {
        try {
            readPage(text);
        } catch (error) {
            throw new Error(`${toFileName(name)}: ${/** @type {Error} */ (error).message}`);
        }
    }
    const { texts, copied } = siteFiles(site);
    for (const file of [...copied, ...texts.keys()]) mkdirSync(dirname(join(to, file)), { recursive: true });
    for (const file of copied) copyFileSync(join(ROOT, file), join(to, file));
    // The pages may be there already: the folder of pages can be that of the site.
    for (const [file, text] of texts) writeFileSync(join(to, file), text);
    const { pages, ...used } = site;
    return { names: pages.map(({ name }) => name), ...used };
}
