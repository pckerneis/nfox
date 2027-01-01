// The pages of this computer: a folder, with one file per page (F29), and what pages keep in it.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isMarked } from "../engine/page.js";
import { fromFileName, toFileName } from "../shell/names.js";

/** @import { Store } from "../shell/shell.js" */

/** @param {string | URL} path @returns {string} */
export const readText = path => readFileSync(path, "utf8");

/** It changes when the file does. @param {string} path */
export const stampOf = path => {
    const stats = statSync(path, { throwIfNoEntry: false });
    return stats ? stats.mtimeMs + stats.size / 1e9 : null;
};

/** What editors read in the folder (T14). */
const SETTINGS = {
    compilerOptions: {
        checkJs: true,
        noEmit: true,
        strict: false,
        target: "es2023",
        lib: ["es2023"],
        types: [],
        module: "esnext",
        moduleDetection: "force",
    },
    include: ["*.js", "nfox.d.ts"],
};

/** Runs something that the disk may refuse. @param {() => void} run */
const attempt = run => {
    try {
        run();
        return true;
    } catch {
        return false;
    }
};

/** Writes a file whole, or not at all. @param {string} path @param {string} text */
const writeWhole = (path, text) => {
    const draft = `${path}.${process.pid}.tmp`;
    writeFileSync(draft, text, { flush: true });
    renameSync(draft, path);
};

/** @param {string} folder It has to exist. @returns {Store} */
export function openFolder(folder) {
    const kept = join(folder, ".memory");
    let isReady = false;
    /** Writes what editors read (T14). */
    const helpEditors = () => {
        if (isReady) return;
        isReady = true;
        const types = readText(new URL("../../types/nfox.d.ts", import.meta.url));
        const typesHere = join(folder, "nfox.d.ts");
        attempt(() => {
            if (!existsSync(typesHere) || readText(typesHere) !== types) writeFileSync(typesHere, types);
        });
        const settings = join(folder, "jsconfig.json");
        if (!existsSync(settings)) attempt(() => writeFileSync(settings, `${JSON.stringify(SETTINGS, null, 2)}\n`));
    };
    // nfox can be opened anywhere: a folder that has no page stays as it is.
    attempt(() => {
        if (readdirSync(folder).some(file => fromFileName(file) !== null && isMarked(readText(join(folder, file))))) helpEditors();
    });

    /** @param {string} name */
    const pathOf = name => join(folder, toFileName(name));
    /** @param {string} key */
    const memoryOf = key => join(kept, `${createHash("sha256").update(key).digest("hex").slice(0, 32)}.json`);

    return {
        list: () =>
            readdirSync(folder).flatMap(file => {
                const name = fromFileName(file);
                const stats = statSync(join(folder, file), { throwIfNoEntry: false });
                return name === null || !stats?.isFile() ? [] : [{ name, changed: stats.mtimeMs }];
            }),
        read: name => (existsSync(pathOf(name)) ? readText(pathOf(name)) : null),
        write(name, text) {
            const isWritten = attempt(() => writeWhole(pathOf(name), text));
            if (isWritten) helpEditors();
            return isWritten;
        },
        has: name => existsSync(pathOf(name)),
        rename(name, to) {
            renameSync(pathOf(name), pathOf(to));
            rmSync(memoryOf(`page:${to}`), { force: true });
            const memory = memoryOf(`page:${name}`);
            if (existsSync(memory)) renameSync(memory, memoryOf(`page:${to}`));
        },
        remove(name) {
            rmSync(pathOf(name), { force: true });
            rmSync(memoryOf(`page:${name}`), { force: true });
        },
        stamp: name => stampOf(pathOf(name)),
        memory: key => (existsSync(memoryOf(key)) ? readText(memoryOf(key)) : null),
        remember: (key, text) =>
            attempt(() => {
                if (text === null) return rmSync(memoryOf(key), { force: true });
                mkdirSync(kept, { recursive: true });
                writeWhole(memoryOf(key), text);
            }),
    };
}
