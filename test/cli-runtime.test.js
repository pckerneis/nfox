import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli, TICK_INTERVAL_MS } from "../src/cli-runtime.js";

// Each runCli() call registers a SIGINT/SIGTERM listener that (by design)
// only ever gets cleaned up on shutdown — which these tests deliberately
// never trigger, since shutdown() calls process.exit() and would kill the
// test runner. Raise the cap so that leak doesn't spam a warning.
process.setMaxListeners(50);

let dir;

before(() => {
    dir = mkdtempSync(join(tmpdir(), "docshare-cli-test-"));
});

after(() => {
    rmSync(dir, { recursive: true, force: true });
});

function writeDoc(name, text) {
    const filePath = join(dir, name);
    writeFileSync(filePath, text);
    return filePath;
}

function createFakeScreen({ columns = 40, rows = 20 } = {}) {
    const keyListeners = [];
    let lastDrawLines = null;

    const screen = {
        isInteractive: () => true,
        size: () => ({ columns, rows }),
        open: () => {},
        close: () => {},
        draw: lines => { lastDrawLines = lines; },
        onKey: fn => { keyListeners.push(fn); },
        onResize: () => {}
    };

    return {
        screen,
        pressKey: key => keyListeners.forEach(fn => fn(key)),
        pressText: text => { for (const ch of text) keyListeners.forEach(fn => fn(ch)); },
        visibleText: () => lastDrawLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, "")).join("\n"),
        rawText: () => lastDrawLines.join("\n")
    };
}

describe("runCli - actions", () => {

    test("activating a focused action button runs its handler and re-renders", () => {
        const filePath = writeDoc("action.md", [
            "---",
            "model:",
            "  presses: 0",
            "---",
            "[action:demo|press me] Presses: {presses}",
            "",
            "@on action:demo",
            "presses += 1",
            "@end"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /Presses: 0/);

        fake.pressKey("enter");
        assert.match(fake.visibleText(), /Presses: 1/);

        fake.pressKey("enter");
        assert.match(fake.visibleText(), /Presses: 2/);
    });

    test("Tab cycles focus between two actions, and Enter only activates the focused one", () => {
        const filePath = writeDoc("actions-two.md", [
            "---",
            "model:",
            "  rows: 2",
            "---",
            "{rows} [action:more|add] [action:fewer|remove]",
            "",
            "@on action:more",
            "rows += 1",
            "@end",
            "",
            "@on action:fewer",
            "rows -= 1",
            "@end"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        // the first focusable ("more") is focused by default (focusPos starts at 0)
        fake.pressKey("enter");
        assert.match(fake.visibleText(), /^3 /m);

        fake.pressKey("tab");
        fake.pressKey("enter");
        assert.match(fake.visibleText(), /^2 /m);
    });

});

describe("runCli - input fields", () => {

    test("typing appends to the bound state field; backspace removes the last character", () => {
        const filePath = writeDoc("input.md", [
            "---",
            "model:",
            "  name: \"\"",
            "---",
            "Name: [input:name] live: {name}"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /Name: \[\] live: /);

        fake.pressText("abc");
        assert.match(fake.visibleText(), /Name: \[abc\] live: abc/);

        fake.pressKey("backspace");
        assert.match(fake.visibleText(), /Name: \[ab\] live: ab/);
    });

    test("the focused input is highlighted in reverse video", () => {
        const filePath = writeDoc("input-focus.md", "[input:x]");
        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });
        assert.match(fake.rawText(), /\x1b\[7m/);
    });

});

describe("runCli - conditionals", () => {

    test("a conditional's rendered branch switches live as bound state changes", () => {
        const filePath = writeDoc("conditional.md", [
            "---",
            "model:",
            "  presses: 0",
            "---",
            "[action:demo|press me]",
            "",
            "@on action:demo",
            "presses += 1",
            "@end",
            "",
            "@if presses > 0",
            "yes branch",
            "@else",
            "no branch",
            "@end"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /no branch/);
        assert.doesNotMatch(fake.visibleText(), /yes branch/);

        fake.pressKey("enter");

        assert.match(fake.visibleText(), /yes branch/);
        assert.doesNotMatch(fake.visibleText(), /no branch/);
    });

});

describe("runCli - the clock", () => {

    test("an @on tick handler starts a frame loop that advances frame/time and re-renders", (t) => {
        t.mock.timers.enable({ apis: ["setInterval"] });

        const filePath = writeDoc("clock.md", [
            "frame {frame}, {time}ms",
            "",
            "@on tick",
            "@end"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /frame 0, 0ms/);

        t.mock.timers.tick(TICK_INTERVAL_MS);
        assert.match(fake.visibleText(), new RegExp(`frame 1, ${TICK_INTERVAL_MS}ms`));

        t.mock.timers.tick(TICK_INTERVAL_MS);
        assert.match(fake.visibleText(), new RegExp(`frame 2, ${TICK_INTERVAL_MS * 2}ms`));
    });

    test("@on open runs its statements exactly once before the first render", () => {
        const filePath = writeDoc("open.md", [
            "---",
            "model:",
            "  greeting: \"\"",
            "---",
            "{greeting}",
            "",
            "@on open",
            "greeting = \"hello\"",
            "@end"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /^hello\s*$/m);
    });

});
