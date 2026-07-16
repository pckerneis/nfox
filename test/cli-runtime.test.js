import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runCli, TICK_INTERVAL_MS, TOAST_DURATION_MS, CARET_BLINK_INTERVAL_MS } from "../src/cli-runtime.js";

// Each runCli() call registers a SIGINT/SIGTERM listener that (by design)
// only ever gets cleaned up on shutdown — which these tests deliberately
// never trigger, since shutdown() calls process.exit() and would kill the
// test runner. Raise the cap so that leak doesn't spam a warning.
process.setMaxListeners(50);

let dir;

before(() => {
    dir = mkdtempSync(join(tmpdir(), "nfox-cli-test-"));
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
    const mouseListeners = [];
    const resizeListeners = [];
    let size = { columns, rows };
    let lastDrawLines = null;

    const screen = {
        isInteractive: () => true,
        size: () => size,
        open: () => {},
        close: () => {},
        draw: lines => { lastDrawLines = lines; },
        onKey: fn => { keyListeners.push(fn); },
        onMouse: fn => { mouseListeners.push(fn); },
        onResize: fn => { resizeListeners.push(fn); }
    };

    return {
        screen,
        pressKey: key => keyListeners.forEach(fn => fn(key)),
        pressText: text => { for (const ch of text) keyListeners.forEach(fn => fn(ch)); },
        // `x`/`y` are 0-based, same space as decodeMouse's decoded events
        // (already converted from the terminal's own 1-based SGR coordinates).
        pressMouse: (action, x, y, button = "left") => mouseListeners.forEach(fn => fn({ x, y, button, action })),
        resize: next => { size = { ...size, ...next }; resizeListeners.forEach(fn => fn()); },
        visibleText: () => lastDrawLines.map(line => line.replace(/\x1b\[[0-9;]*m/g, "")).join("\n"),
        rawText: () => lastDrawLines.join("\n")
    };
}

describe("runCli - actions", () => {

    test("activating a focused action button runs its handler and re-renders", () => {
        const filePath = writeDoc("action.nfox", [
            "---",
            "presses: 0",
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
        const filePath = writeDoc("actions-two.nfox", [
            "---",
            "rows: 2",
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

describe("runCli - focus and viewport", () => {

    test("scrolling the focused element out of view resets focus, so Enter no longer activates it", () => {
        const filler = Array.from({ length: 20 }, (_, i) => `filler ${i}`).join("\n\n");
        const filePath = writeDoc("scroll-reset.nfox", [
            "---",
            "presses: 0",
            "---",
            "[action:demo|press me] Presses: {presses}",
            "",
            filler,
            "",
            "@on action:demo",
            "presses += 1",
            "@end"
        ].join("\n"));

        const fake = createFakeScreen({ rows: 5 });
        runCli(filePath, { screen: fake.screen });

        // focused by default: the button's button-focus theme colour is on screen
        assert.match(fake.rawText(), /\x1b\[38;5;0m\x1b\[48;5;6m/);

        fake.pressKey("end");
        assert.doesNotMatch(fake.rawText(), /\x1b\[38;5;0m\x1b\[48;5;6m/); // scrolled away -> focus reset

        fake.pressKey("enter"); // nothing focused, so this must not fire the handler
        fake.pressKey("home");
        assert.match(fake.visibleText(), /Presses: 0/);
    });

    test("resizing the viewport so the focused element no longer fits resets focus", () => {
        const filler = n => Array.from({ length: n }, (_, i) => `filler ${i}`).join("\n\n");
        const filePath = writeDoc("resize-reset.nfox", [
            "---",
            "presses: 0",
            "---",
            filler(4),
            "",
            "[action:demo|press me] Presses: {presses}",
            "",
            filler(6),
            "",
            "@on action:demo",
            "presses += 1",
            "@end"
        ].join("\n"));

        // The button sits on line 8. With rows=10, scrolling down 6 lines
        // still keeps it (barely) on screen: window [6, 16).
        const fake = createFakeScreen({ rows: 10 });
        runCli(filePath, { screen: fake.screen });

        for (let i = 0; i < 6; i++) fake.pressKey("down");
        assert.match(fake.rawText(), /\x1b\[38;5;0m\x1b\[48;5;6m/);

        fake.resize({ rows: 2 }); // window shrinks to [6, 8) -> the button (line 8) falls out of view
        assert.doesNotMatch(fake.rawText(), /\x1b\[38;5;0m\x1b\[48;5;6m/);

        fake.pressKey("enter"); // nothing focused, so this must not fire the handler

        fake.resize({ rows: 10 }); // grow back so the button (and its state) is visible again
        assert.doesNotMatch(fake.rawText(), /\x1b\[38;5;0m\x1b\[48;5;6m/); // still not refocused merely by resizing
        assert.match(fake.visibleText(), /Presses: 0/);
    });

    test("after a reset, Tab/Shift-Tab jump to the first/last focusable that's currently visible (not the document's first/last)", () => {
        const filler = i => `filler ${i}`;
        const filePath = writeDoc("visible-jump.nfox", [
            "---",
            "lastFired: \"\"",
            "---",
            "Last: {lastFired}",
            "",
            "[action:a0|a0]",
            "",
            filler(0),
            "",
            "[action:a1|a1]",
            "",
            filler(1),
            "",
            "[action:a2|a2]",
            "",
            filler(2),
            "",
            "[action:a3|a3]",
            "",
            filler(3),
            "",
            "[action:a4|a4]",
            "",
            filler(4),
            "",
            "@on action:a0",
            "lastFired = \"a0\"",
            "@end",
            "@on action:a1",
            "lastFired = \"a1\"",
            "@end",
            "@on action:a2",
            "lastFired = \"a2\"",
            "@end",
            "@on action:a3",
            "lastFired = \"a3\"",
            "@end",
            "@on action:a4",
            "lastFired = \"a4\"",
            "@end"
        ].join("\n"));

        // Document layout puts one focusable action every other line (each
        // paragraph is separated by a blank line): a0 at line 2, a1 at 6,
        // a2 at 10, a3 at 14, a4 at 18. A 5-row viewport scrolled to line 10
        // shows exactly a2 and a3 — not a0, a1, or a4.
        const fake = createFakeScreen({ rows: 5 });
        runCli(filePath, { screen: fake.screen });

        fake.pressKey("pagedown");
        fake.pressKey("pagedown");
        assert.doesNotMatch(fake.rawText(), /\x1b\[38;5;0m\x1b\[48;5;6m/); // a0 scrolled away -> focus reset
        assert.match(fake.visibleText(), /a2/);
        assert.match(fake.visibleText(), /a3/);
        assert.doesNotMatch(fake.visibleText(), /a1/);
        assert.doesNotMatch(fake.visibleText(), /a4/);

        fake.pressKey("tab"); // should land on a2 (top-most visible), not a0
        fake.pressKey("enter");
        fake.pressKey("home");
        assert.match(fake.visibleText(), /Last: a2/);

        // scroll back to the same a2/a3 window; Home scrolled a2 out of view,
        // which resets focus again on its own
        fake.pressKey("pagedown");
        fake.pressKey("pagedown");
        assert.doesNotMatch(fake.rawText(), /\x1b\[38;5;0m\x1b\[48;5;6m/);

        fake.pressKey("shift-tab"); // should land on a3 (bottom-most visible), not a4
        fake.pressKey("enter");
        fake.pressKey("home");
        assert.match(fake.visibleText(), /Last: a3/);
    });

    test("Tab auto-scrolls to keep the newly focused element visible", () => {
        const filler = Array.from({ length: 10 }, (_, i) => `filler ${i}`).join("\n\n");
        const filePath = writeDoc("tab-autoscroll.nfox", [
            "[action:more|add] top button",
            "",
            filler,
            "",
            "[action:fewer|remove] bottom button"
        ].join("\n"));

        const fake = createFakeScreen({ rows: 3 });
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /top button/);
        assert.doesNotMatch(fake.visibleText(), /bottom button/);

        fake.pressKey("tab");

        assert.match(fake.visibleText(), /bottom button/);
    });

    test("the vertical scrollbar's thumb is a background-filled cell, not a block glyph", () => {
        const filler = Array.from({ length: 20 }, (_, i) => `filler ${i}`).join("\n\n");
        const filePath = writeDoc("scrollbar-thumb.nfox", filler);

        const fake = createFakeScreen({ rows: 5 });
        runCli(filePath, { screen: fake.screen });

        // A background fill (not the "█" glyph) so a terminal with line
        // spacing doesn't show a seam between stacked thumb rows.
        assert.match(fake.rawText(), /\x1b\[100m \x1b\[0m/);
        assert.doesNotMatch(fake.rawText(), /█/);
    });

    test("an overflowing block's horizontal scrollbar switches to the theme's focus colour as Tab moves between blocks", () => {
        const filePath = writeDoc("scrollbar-focus.nfox", [
            "```",
            "one two three four five six seven eight nine ten eleven twelve",
            "```",
            "",
            "```",
            "aaa bbb ccc ddd eee fff ggg hhh iii jjj kkk lll mmm nnn ooo ppp",
            "```"
        ].join("\n"));

        const fake = createFakeScreen({ columns: 20, rows: 20 });
        runCli(filePath, { screen: fake.screen });

        // The first focusable is focused from the start (focusPos starts at
        // 0), so its scrollbar already reads in the focus colour, while the
        // second block's is still the plain "scrollbar" role.
        const lines = () => fake.rawText().split("\n");
        assert.match(lines()[3], /^\x1b\[38;5;6m[━─]+\x1b\[0m/);
        assert.match(lines()[8], /^\x1b\[38;5;8m[━─]+\x1b\[0m/);

        fake.pressKey("tab");

        assert.match(lines()[3], /^\x1b\[38;5;8m[━─]+\x1b\[0m/);
        assert.match(lines()[8], /^\x1b\[38;5;6m[━─]+\x1b\[0m/);
    });

});

describe("runCli - links", () => {

    test("pressing Enter on a focused external link delegates it to the host, without changing the document", () => {
        const filePath = writeDoc("external-link.nfox", "[example](https://example.com/x)");

        const opened = [];
        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen, openExternal: url => opened.push(url) });

        assert.match(fake.rawText(), /\x1b\[38;5;0m\x1b\[48;5;8m/); // the external link is focused by default (link-external-focus)

        fake.pressKey("enter");
        assert.deepEqual(opened, ["https://example.com/x"]);
        assert.match(fake.visibleText(), /example/);
    });

    test("pressing Enter on a focused internal link loads that document in the same terminal", () => {
        writeDoc("other.nfox", "the other page");
        const filePath = writeDoc("internal-link.nfox", "[go](other.nfox)");

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /go/);

        fake.pressKey("enter");
        assert.match(fake.visibleText(), /the other page/);
    });

    test("a relative link may omit its .nfox extension", () => {
        writeDoc("no-ext-target.nfox", "target page");
        const filePath = writeDoc("no-ext-source.nfox", "[go](no-ext-target)");

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressKey("enter");
        assert.match(fake.visibleText(), /target page/);
    });

    test("opening a folder loads its index.nfox, and a root-relative link (\"/\") navigates back to it from elsewhere in the folder", () => {
        const siteDir = join(dir, "site-root");
        mkdirSync(siteDir);
        writeFileSync(join(siteDir, "index.nfox"), "home [next](away)");
        writeFileSync(join(siteDir, "away.nfox"), "away page [back](/)");

        const fake = createFakeScreen();
        runCli(siteDir, { screen: fake.screen });
        assert.match(fake.visibleText(), /home/);

        fake.pressKey("enter"); // home -> "away" (extension omitted)
        assert.match(fake.visibleText(), /away page/);

        fake.pressKey("enter"); // away -> "/" (this folder's index.nfox)
        assert.match(fake.visibleText(), /home/);
    });

    test("opening a folder without an index.nfox reports a fatal error instead of opening the screen", () => {
        const emptyDir = join(dir, "empty-root");
        mkdirSync(emptyDir);

        const errors = [];
        const fake = createFakeScreen();
        runCli(emptyDir, { screen: fake.screen, reportFatalError: message => errors.push(message) });

        assert.equal(errors.length, 1);
        assert.match(errors[0], /index\.nfox/);
    });

    test("pressing Enter on a link to a document that doesn't exist shows a toast instead of navigating", (t) => {
        t.mock.timers.enable({ apis: ["setTimeout"] });

        const filePath = writeDoc("broken-link.nfox", "[go](missing.nfox)");

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressKey("enter");
        assert.match(fake.visibleText(), /Can't find "missing\.nfox"/);
        assert.match(fake.visibleText(), /go/); // stayed on the same document

        t.mock.timers.tick(TOAST_DURATION_MS);
        assert.doesNotMatch(fake.visibleText(), /Can't find/); // toast clears itself after a while
    });

    test("navigating to a new document resets scroll and focus state", () => {
        const filler = Array.from({ length: 10 }, (_, i) => `filler ${i}`).join("\n\n");
        writeDoc("target.nfox", "target page");
        const filePath = writeDoc("nav-reset.nfox", [
            "[go](target.nfox)",
            "",
            filler
        ].join("\n"));

        const fake = createFakeScreen({ rows: 3 });
        runCli(filePath, { screen: fake.screen });

        fake.pressKey("pagedown"); // scroll away from the link
        fake.pressKey("home"); // scroll back so the link is focusable again... actually focus was reset by scrolling
        fake.pressKey("tab"); // refocus the link (only focusable) and Enter it
        fake.pressKey("enter");

        assert.match(fake.visibleText(), /target page/);
    });

});

describe("runCli - input fields", () => {

    test("typing appends to the bound state field; backspace removes the last character", () => {
        const filePath = writeDoc("input.nfox", [
            "---",
            "name: \"\"",
            "---",
            "Name: [input:name] live: {name}"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /Name: \[    \] live: /);

        fake.pressText("abc");
        assert.match(fake.visibleText(), /Name: \[abc \] live: abc/);

        fake.pressKey("backspace");
        assert.match(fake.visibleText(), /Name: \[ab  \] live: ab/);
    });

    test("the focused input is highlighted with the field-focus theme colour", () => {
        const filePath = writeDoc("input-focus.nfox", "[input:x]");
        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });
        assert.match(fake.rawText(), /\x1b\[38;5;0m\x1b\[48;5;6m/);
    });

    test("Left/Right move the caret so typing and backspace act at that position, not always the end", () => {
        const filePath = writeDoc("input-caret.nfox", [
            "---",
            "name: \"ac\"",
            "---",
            "Name: [input:name] live: {name}"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressKey("left"); // caret between "a" and "c"
        fake.pressText("b");
        assert.match(fake.visibleText(), /Name: \[abc \] live: abc/);

        fake.pressKey("left"); // caret back between "a" and "b"
        fake.pressKey("backspace"); // removes "a", not the last character
        assert.match(fake.visibleText(), /Name: \[bc  \] live: bc/);
    });

    test("refocusing a field resets its caret to the end", () => {
        const filePath = writeDoc("input-refocus.nfox", [
            "---",
            "a: \"xy\"",
            "b: \"\"",
            "---",
            "[input:a] [input:b] live a: {a}"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressKey("left"); // caret into the middle of "a"'s value
        fake.pressKey("tab"); // focus -> b
        fake.pressKey("shift-tab"); // focus back -> a, caret should reset to the end
        fake.pressText("z");
        assert.match(fake.visibleText(), /live a: xyz/);
    });

    test("typing, erasing, or moving the caret forces it solid again instead of leaving it mid-blink", (t) => {
        t.mock.timers.enable({ apis: ["setInterval"] });

        const filePath = writeDoc("input-caret-blink.nfox", [
            "---",
            "name: \"ab\"",
            "---",
            "[input:name]"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        // The brackets are always reverse-video (2 occurrences) while
        // focused; a 3rd occurrence is the caret itself, only while it's in
        // its "on" blink phase.
        const countReverse = () => (fake.rawText().match(/\x1b\[38;5;0m\x1b\[48;5;6m/g) || []).length;

        t.mock.timers.tick(CARET_BLINK_INTERVAL_MS); // caret blinks off
        assert.equal(countReverse(), 2);

        fake.pressText("c"); // typing
        assert.equal(countReverse(), 3);

        t.mock.timers.tick(CARET_BLINK_INTERVAL_MS); // blinks off again
        assert.equal(countReverse(), 2);

        fake.pressKey("backspace"); // erasing
        assert.equal(countReverse(), 3);

        t.mock.timers.tick(CARET_BLINK_INTERVAL_MS); // blinks off again
        assert.equal(countReverse(), 2);

        fake.pressKey("left"); // moving
        assert.equal(countReverse(), 3);
    });

});

describe("runCli - textarea fields", () => {

    test("typing appends to the bound state field; Enter inserts a newline; backspace removes the last character", () => {
        const filePath = writeDoc("textarea.nfox", [
            "---",
            "body: \"\"",
            "---",
            "[textarea:body]"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressText("ab");
        fake.pressKey("enter");
        fake.pressText("c");
        assert.match(fake.visibleText(), /\[ab  \]/);
        assert.match(fake.visibleText(), /\[c   \]/);

        fake.pressKey("backspace");
        assert.match(fake.visibleText(), /\[ab  \]/);
        assert.doesNotMatch(fake.visibleText(), /\[c/); // last (now empty) line
    });

    test("the focused textarea is highlighted with the field-focus theme colour", () => {
        const filePath = writeDoc("textarea-focus.nfox", "[textarea:x]");
        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });
        assert.match(fake.rawText(), /\x1b\[38;5;0m\x1b\[48;5;6m/);
    });

    test("Left crosses a line break, landing the caret at the end of the previous line", () => {
        const filePath = writeDoc("textarea-caret.nfox", [
            "---",
            "body: \"\"",
            "---",
            "[textarea:body]"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressText("one");
        fake.pressKey("enter");
        fake.pressText("two");
        // caret is after "two"; walk it left across the newline to just after "one"
        for (let i = 0; i < 4; i++) fake.pressKey("left");
        fake.pressText("X");

        assert.match(fake.visibleText(), /\[oneX \]/);
        assert.match(fake.visibleText(), /\[two \]/);
    });

});

describe("runCli - create action", () => {

    test("an action calling create(path, content) writes the file and navigates to it", () => {
        const filePath = writeDoc("form.nfox", [
            "[action:make|make it]",
            "",
            "@on action:make",
            'create("new-doc", "the new page")',
            "@end"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressKey("enter");

        assert.match(fake.visibleText(), /the new page/);
        assert.equal(readFileSync(join(dir, "new-doc.nfox"), "utf8"), "the new page");
    });

    test("create refuses to overwrite an existing file and shows a toast instead", () => {
        writeDoc("existing.nfox", "already here");
        const filePath = writeDoc("form-existing.nfox", [
            "[action:make|make it]",
            "",
            "@on action:make",
            'create("existing", "overwritten?")',
            "@end"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressKey("enter");

        assert.match(fake.visibleText(), /Already exists: "existing"/);
        assert.equal(readFileSync(join(dir, "existing.nfox"), "utf8"), "already here");
    });

});

describe("runCli - save/load actions", () => {

    test("save writes <key>=<value> to a .nfos file next to the document", () => {
        const filePath = writeDoc("prefs.nfox", [
            "[action:go|go]",
            "",
            "@on action:go",
            'save("count", 123)',
            "@end"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressKey("enter");

        assert.equal(readFileSync(join(dir, "prefs.nfos"), "utf8"), "count=123\n");
    });

    test("load reads back a value saved in an earlier session", () => {
        writeFileSync(join(dir, "restore.nfos"), "count=41\n");
        const filePath = writeDoc("restore.nfox", [
            "---",
            "count: 0",
            "---",
            "@on open",
            "count = load(\"count\", 0)",
            "@end",
            "",
            "{count}"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /41/);
    });

    test("load falls back to its default when the key hasn't been saved", () => {
        const filePath = writeDoc("no-store.nfox", [
            "---",
            "count: 0",
            "---",
            "@on open",
            "count = load(\"count\", 42)",
            "@end",
            "",
            "{count}"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /42/);
    });

    test("save then load round-trips through the same .nfos file", () => {
        const filePath = writeDoc("roundtrip.nfox", [
            "---",
            "count: 0",
            "---",
            "[action:save-it|save] [action:load-it|load]",
            "",
            "@on action:save-it",
            'save("count", 7)',
            "@end",
            "",
            "@on action:load-it",
            'count = load("count", 0)',
            "@end",
            "",
            "{count}"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressKey("enter"); // save-it
        fake.pressKey("tab");
        fake.pressKey("enter"); // load-it

        assert.match(fake.visibleText(), /7/);
    });

    test("save preserves other keys already in the store", () => {
        writeFileSync(join(dir, "merge.nfos"), "other=1\n");
        const filePath = writeDoc("merge.nfox", [
            "[action:go|go]",
            "",
            "@on action:go",
            'save("count", 123)',
            "@end"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressKey("enter");

        const lines = readFileSync(join(dir, "merge.nfos"), "utf8").trim().split("\n").sort();
        assert.deepEqual(lines, ["count=123", "other=1"]);
    });

});

describe("runCli - list action used as a search box", () => {

    function writeSearchSite() {
        const siteDir = join(dir, "search-site");
        mkdirSync(siteDir, { recursive: true });
        writeFileSync(join(siteDir, "apple.nfox"), [
            "---",
            "title: Apple Pie",
            "---",
            "the apple page"
        ].join("\n"));
        writeFileSync(join(siteDir, "banana.nfox"), "the banana page"); // no title -> falls back to filename
        writeFileSync(join(siteDir, "index.nfox"), [
            "---",
            "text: \"\"",
            "---",
            "[input:text] [action:search|Search]",
            "",
            "@on open",
            'docs = list(filterBy(query(), "title", "contains", ""))',
            "@end",
            "",
            "@on action:search",
            'docs = list(filterBy(query(), "title", "contains", text))',
            "@end",
            "",
            "@if docs.length == 0",
            "No matches.",
            "@else",
            "@for doc in docs",
            "[{doc.title}]({doc.path})",
            "@end",
            "@end"
        ].join("\n"));
        return siteDir;
    }

    test("filtering title by \"contains\" with an empty needle matches every document, including one falling back to its filename", () => {
        const fake = createFakeScreen();
        runCli(writeSearchSite(), { screen: fake.screen });

        assert.match(fake.visibleText(), /Apple Pie/);
        assert.match(fake.visibleText(), /banana/);
    });

    test("typing a query and pressing Search narrows the results", () => {
        const fake = createFakeScreen();
        runCli(writeSearchSite(), { screen: fake.screen });

        fake.pressText("Apple"); // text input is focused by default
        fake.pressKey("tab"); // -> the Search button
        fake.pressKey("enter");

        assert.match(fake.visibleText(), /Apple Pie/);
        assert.doesNotMatch(fake.visibleText(), /banana/);
    });

    test("a query matching nothing shows the empty state", () => {
        const fake = createFakeScreen();
        runCli(writeSearchSite(), { screen: fake.screen });

        fake.pressText("no-such-title");
        fake.pressKey("tab");
        fake.pressKey("enter");

        assert.match(fake.visibleText(), /No matches\./);
    });

    test("pressing Enter on a result link navigates to that document", () => {
        const fake = createFakeScreen();
        runCli(writeSearchSite(), { screen: fake.screen });

        fake.pressText("Apple");
        fake.pressKey("tab"); // -> Search button
        fake.pressKey("enter"); // narrows to just apple.nfox
        fake.pressKey("tab"); // -> the one result link
        fake.pressKey("enter"); // follow it

        assert.match(fake.visibleText(), /the apple page/);
    });

});

describe("runCli - list action (query plans)", () => {

    function writeQuerySite() {
        const siteDir = join(dir, "query-site");
        mkdirSync(siteDir, { recursive: true });
        writeFileSync(join(siteDir, "a.nfox"), [
            "---",
            "title: Verified Bug",
            "status: verified",
            "tag: [bug, ui]",
            "updated: 3",
            "---",
            "a"
        ].join("\n"));
        writeFileSync(join(siteDir, "b.nfox"), [
            "---",
            "title: Verified Feature",
            "status: verified",
            "tag: [feature]",
            "updated: 1",
            "---",
            "b"
        ].join("\n"));
        writeFileSync(join(siteDir, "c.nfox"), [
            "---",
            "title: Draft Doc",
            "status: draft",
            "tag: [bug]",
            "updated: 2",
            "---",
            "c"
        ].join("\n"));
        writeFileSync(join(siteDir, "d.nfox"), [
            "---",
            "title: No Status Doc",
            "---",
            "d"
        ].join("\n"));
        return siteDir;
    }

    // This document is itself one of `list()`'s candidates (it lives under
    // the same site dir), so it gets its own frontmatter — distinct from
    // every fixture doc's `status`/`tag`/`updated` — to avoid quietly
    // matching a plan under test and skewing the results.
    function writeQueryDoc(siteDir, name, statements) {
        writeFileSync(join(siteDir, name), [
            "---",
            "title: Query Runner",
            "status: system",
            "tag: []",
            "updated: 99",
            "result: []",
            "---",
            "[action:run|run]",
            "",
            "@on action:run",
            ...statements,
            "@end",
            "",
            "@for doc in result",
            "{doc.title}",
            "@end"
        ].join("\n"));
        return join(siteDir, name);
    }

    test("filterBy narrows to documents matching a frontmatter field", () => {
        const siteDir = writeQuerySite();
        const filePath = writeQueryDoc(siteDir, "run.nfox", [
            'result = list(filterBy(query(), "status", "==", "verified"))'
        ]);

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });
        fake.pressKey("enter");

        assert.match(fake.visibleText(), /Verified Bug/);
        assert.match(fake.visibleText(), /Verified Feature/);
        assert.doesNotMatch(fake.visibleText(), /Draft Doc/);
        assert.doesNotMatch(fake.visibleText(), /No Status Doc/);
    });

    test("chaining filterBy is AND", () => {
        const siteDir = writeQuerySite();
        const filePath = writeQueryDoc(siteDir, "run.nfox", [
            "q = filterBy(query(), \"status\", \"==\", \"verified\")",
            'q = filterBy(q, "tag", "includes", "bug")',
            "result = list(q)"
        ]);

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });
        fake.pressKey("enter");

        assert.match(fake.visibleText(), /Verified Bug/);
        assert.doesNotMatch(fake.visibleText(), /Verified Feature/);
        assert.doesNotMatch(fake.visibleText(), /Draft Doc/);
    });

    test("union combines two plans as OR, deduping by path", () => {
        const siteDir = writeQuerySite();
        const filePath = writeQueryDoc(siteDir, "run.nfox", [
            'verified = filterBy(query(), "status", "==", "verified")',
            'buggy = filterBy(query(), "tag", "includes", "bug")',
            "result = list(union(verified, buggy))"
        ]);

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });
        fake.pressKey("enter");

        const text = fake.visibleText();
        assert.match(text, /Verified Bug/);
        assert.match(text, /Verified Feature/);
        assert.match(text, /Draft Doc/);
        assert.doesNotMatch(text, /No Status Doc/);
        // "Verified Bug" matches both branches but must appear once.
        assert.equal(text.match(/Verified Bug/g).length, 1);
    });

    test("sortBy orders by a frontmatter field, and only the last sort/limit/offset wins", () => {
        const siteDir = writeQuerySite();
        const filePath = writeQueryDoc(siteDir, "run.nfox", [
            'q = filterBy(query(), "status", "==", "verified")',
            'q = sortBy(q, "updated", "asc")',
            'q = sortBy(q, "updated", "desc")', // only this one should take effect
            "result = list(q)"
        ]);

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });
        fake.pressKey("enter");

        const text = fake.visibleText();
        assert.ok(text.indexOf("Verified Bug") < text.indexOf("Verified Feature"));
    });

    test("limit/offset apply after sorting, against the whole union not each branch", () => {
        const siteDir = writeQuerySite();
        // updated ascending across all 5 docs (d has none -> null -> sorts
        // first): d, b(1), c(2), a(3), run.nfox itself(99).
        const filePath = writeQueryDoc(siteDir, "run.nfox", [
            "q = union(query(), query())", // matches every document
            'q = sortBy(q, "updated", "asc")',
            "q = offset(q, 1)",
            "q = limit(q, 2)",
            "result = list(q)"
        ]);

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });
        fake.pressKey("enter");

        const resultLines = fake.visibleText().split("\n").map(l => l.trim()).filter(l => l !== "" && l !== "[run]");
        assert.deepEqual(resultLines, ["Verified Feature", "Draft Doc"]);
    });

    test("filterBy against null matches documents where the field is absent", () => {
        const siteDir = writeQuerySite();
        const filePath = writeQueryDoc(siteDir, "run.nfox", [
            'result = list(filterBy(query(), "status", "==", null))'
        ]);

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });
        fake.pressKey("enter");

        assert.match(fake.visibleText(), /No Status Doc/);
        assert.doesNotMatch(fake.visibleText(), /Verified Bug/);
    });

    test("list(query()) — the empty plan — matches every document", () => {
        const siteDir = writeQuerySite();
        const filePath = writeQueryDoc(siteDir, "run.nfox", [
            "result = list(query())"
        ]);

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });
        fake.pressKey("enter");

        const text = fake.visibleText();
        for (const title of ["Verified Bug", "Verified Feature", "Draft Doc", "No Status Doc"])
            assert.match(text, new RegExp(title));
    });

    test("list() with no argument is the same as list(query()) — matches every document", () => {
        const siteDir = writeQuerySite();
        const filePath = writeQueryDoc(siteDir, "run.nfox", [
            "result = list()"
        ]);

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });
        fake.pressKey("enter");

        const text = fake.visibleText();
        for (const title of ["Verified Bug", "Verified Feature", "Draft Doc", "No Status Doc"])
            assert.match(text, new RegExp(title));
    });

    test("using \"==\" against an array-shaped field throws a defined mismatch, not a silent false", () => {
        const siteDir = writeQuerySite();
        const filePath = writeQueryDoc(siteDir, "run.nfox", [
            'result = list(filterBy(query(), "tag", "==", "bug"))'
        ]);

        const fake = createFakeScreen({});
        runCli(filePath, { screen: fake.screen, reportFatalError: () => {} });

        assert.throws(() => fake.pressKey("enter"), /not defined for array field|includes/);
    });

});

describe("runCli - classic .nfo files", () => {

    function writeNfo(name, bytes) {
        const filePath = join(dir, name);
        writeFileSync(filePath, Buffer.from(bytes));
        return filePath;
    }

    test("displays a .nfo file's raw content verbatim, with no markdown/widget parsing", () => {
        const filePath = writeNfo("plain.nfo", Buffer.from(
            "# not a heading\r\n[input:x] not a field\r\n**not bold**\r\n",
            "latin1"
        ));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /# not a heading/);
        assert.match(fake.visibleText(), /\[input:x\] not a field/);
        assert.match(fake.visibleText(), /\*\*not bold\*\*/);
    });

    test("CP437-decodes high bytes (box drawing / accented characters) instead of showing raw bytes", () => {
        const filePath = writeNfo("art.nfo", [0xC9, 0xCD, 0xCD, 0xBB, 0x0D, 0x0A, 0xBA, 0x20, 0xBA, 0x0D, 0x0A, 0xC8, 0xCD, 0xBC]);

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /╔══╗/);
        assert.match(fake.visibleText(), /║ ║/);
        assert.match(fake.visibleText(), /╚═╝/);
    });

    test("Up/Down scroll the viewport without needing Tab focus first", () => {
        const lines = Array.from({ length: 10 }, (_, i) => `line ${i}`).join("\r\n");
        const filePath = writeNfo("scroll.nfo", Buffer.from(lines, "latin1"));

        const fake = createFakeScreen({ rows: 3 });
        runCli(filePath, { screen: fake.screen });

        assert.match(fake.visibleText(), /line 0/);
        assert.doesNotMatch(fake.visibleText(), /line 9/);

        for (let i = 0; i < 9; i++) fake.pressKey("down");
        assert.match(fake.visibleText(), /line 9/);
        assert.doesNotMatch(fake.visibleText(), /line 0/);
    });

    test("Left/Right scroll an overflowing line horizontally", () => {
        const filePath = writeNfo("wide.nfo", Buffer.from("x".repeat(60) + "MARKER", "latin1"));

        const fake = createFakeScreen({ columns: 40, rows: 5 });
        runCli(filePath, { screen: fake.screen });

        assert.doesNotMatch(fake.visibleText(), /MARKER/);

        for (let i = 0; i < 10; i++) fake.pressKey("right");
        assert.match(fake.visibleText(), /MARKER/);
    });

    test("no fields/actions/links are focusable — Tab does nothing and Enter has no widget to activate", () => {
        const filePath = writeNfo("no-widgets.nfo", Buffer.from("[action:x|label] [input:y]", "latin1"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        assert.doesNotMatch(fake.rawText(), /\x1b\[38;5;0m\x1b\[48;5;6m/); // nothing focused/highlighted

        fake.pressKey("tab");
        fake.pressKey("enter");
        assert.match(fake.visibleText(), /\[action:x\|label\] \[input:y\]/); // unchanged, literal text
    });

    test("a non-interactive (piped) session prints the raw decoded lines once", () => {
        const filePath = writeNfo("static.nfo", Buffer.from("hello\r\nworld", "latin1"));

        const written = [];
        const screen = {
            isInteractive: () => false,
            size: () => ({ columns: 80, rows: 24 }),
            open: () => {}, close: () => {}, draw: () => {}, onKey: () => {}, onResize: () => {}
        };
        const originalWrite = process.stdout.write;
        process.stdout.write = chunk => { written.push(chunk); return true; };
        try {
            runCli(filePath, { screen });
        } finally {
            process.stdout.write = originalWrite;
        }

        assert.equal(written.join(""), "hello\nworld\n");
    });

});

describe("runCli - conditionals", () => {

    test("a conditional's rendered branch switches live as bound state changes", () => {
        const filePath = writeDoc("conditional.nfox", [
            "---",
            "presses: 0",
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

        const filePath = writeDoc("clock.nfox", [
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
        const filePath = writeDoc("open.nfox", [
            "---",
            "greeting: \"\"",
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

describe("runCli - mouse interaction", () => {

    test("clicking a link focuses and follows it", () => {
        writeDoc("mouse-target.nfox", "target page");
        const filePath = writeDoc("mouse-link.nfox", "[go](mouse-target.nfox)");

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressMouse("down", 0, 0);
        fake.pressMouse("up", 0, 0);
        assert.match(fake.visibleText(), /target page/);
    });

    test("a press that drags away and releases elsewhere cancels the click instead of following the link", () => {
        writeDoc("mouse-target2.nfox", "target page");
        const filePath = writeDoc("mouse-link-cancel.nfox", "[go](mouse-target2.nfox)");

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressMouse("down", 0, 0);
        fake.pressMouse("up", 30, 10); // released far away, off the link entirely
        assert.match(fake.visibleText(), /go/); // stayed on the same document
    });

    test("clicking an action button activates it", () => {
        const filePath = writeDoc("mouse-action.nfox", [
            "---",
            "presses: 0",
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

        fake.pressMouse("down", 1, 0); // inside "[press me]"
        fake.pressMouse("up", 1, 0);
        assert.match(fake.visibleText(), /Presses: 1/);
    });

    test("clicking an input places the caret at the clicked column", () => {
        const filePath = writeDoc("mouse-input.nfox", [
            "---",
            "name: \"ab\"",
            "---",
            "Name: [input:name] live: {name}"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });
        assert.match(fake.visibleText(), /Name: \[ab  \]/);

        // "Name: [ab  ]" -> value starts at col 7 ('a'=7, 'b'=8); clicking at
        // col 8 lands the caret between "a" and "b".
        fake.pressMouse("down", 8, 0);
        fake.pressMouse("up", 8, 0);
        fake.pressText("X");
        assert.match(fake.visibleText(), /Name: \[aXb \] live: aXb/);
    });

    test("clicking on non-interactive text clears focus", () => {
        const filePath = writeDoc("mouse-blank.nfox", [
            "---",
            "presses: 0",
            "---",
            "[action:demo|press me] Presses: {presses}",
            "",
            "@on action:demo",
            "presses += 1",
            "@end"
        ].join("\n"));

        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen });

        fake.pressMouse("down", 15, 0); // inside the plain " Presses: 0" text
        fake.pressMouse("up", 15, 0);
        fake.pressKey("enter"); // nothing focused, so this must be a no-op
        assert.match(fake.visibleText(), /Presses: 0/);
    });

    test("drag-selecting text in an input highlights it and copies it to the clipboard on release", () => {
        const filePath = writeDoc("mouse-select.nfox", [
            "---",
            "name: \"abcd\"",
            "---",
            "Name: [input:name]"
        ].join("\n"));

        const copied = [];
        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen, writeClipboard: text => copied.push(text) });

        // "Name: [abcd ]" -> value starts at col 7; dragging from col 7 to
        // col 9 selects "ab".
        fake.pressMouse("down", 7, 0);
        fake.pressMouse("drag", 9, 0);
        assert.match(fake.rawText(), /\x1b\[38;5;15m\x1b\[48;5;4m/); // field-selection colour while dragging

        fake.pressMouse("up", 9, 0);
        assert.deepEqual(copied, ["ab"]);
    });

    test("a plain click without dragging leaves no selection and copies nothing", () => {
        const filePath = writeDoc("mouse-click-only.nfox", [
            "---",
            "name: \"abcd\"",
            "---",
            "Name: [input:name]"
        ].join("\n"));

        const copied = [];
        const fake = createFakeScreen();
        runCli(filePath, { screen: fake.screen, writeClipboard: text => copied.push(text) });

        fake.pressMouse("down", 7, 0);
        fake.pressMouse("up", 7, 0);
        assert.doesNotMatch(fake.rawText(), /\x1b\[38;5;15m\x1b\[48;5;4m/);
        assert.deepEqual(copied, []);
    });

    test("dragging the vertical scrollbar thumb scrolls the document", () => {
        const filler = Array.from({ length: 100 }, (_, i) => `line ${i}`).join("\n\n");
        const filePath = writeDoc("mouse-vscroll.nfox", filler);

        const fake = createFakeScreen({ rows: 10 });
        runCli(filePath, { screen: fake.screen });
        assert.match(fake.visibleText(), /line 0\b/);

        fake.pressMouse("down", 39, 0); // top of the vertical scrollbar thumb (col 39 = the gutter column)
        fake.pressMouse("drag", 39, 8);
        fake.pressMouse("up", 39, 8);

        assert.doesNotMatch(fake.visibleText(), /line 0\b/);
    });

    test("dragging a code block's horizontal scrollbar scrolls its content", () => {
        const filePath = writeDoc("mouse-hscroll.nfox", "```\nstart" + ".".repeat(40) + "end\n```");

        const fake = createFakeScreen({ columns: 20, rows: 20 });
        runCli(filePath, { screen: fake.screen });
        assert.match(fake.visibleText(), /start/);
        assert.doesNotMatch(fake.visibleText(), /end/);

        // fence, content, fence, then the horizontal-scrollbar row -> row 3
        fake.pressMouse("down", 0, 3);
        fake.pressMouse("drag", 19, 3); // drag far enough right to hit the max scroll offset
        fake.pressMouse("up", 19, 3);

        assert.doesNotMatch(fake.visibleText(), /start/);
        assert.match(fake.visibleText(), /end/);
    });

    test("the mouse wheel scrolls the document vertically", () => {
        const filler = Array.from({ length: 50 }, (_, i) => `line ${i}`).join("\n\n");
        const filePath = writeDoc("mouse-wheel.nfox", filler);

        const fake = createFakeScreen({ rows: 5 });
        runCli(filePath, { screen: fake.screen });
        assert.match(fake.visibleText(), /line 0\b/);

        fake.pressMouse("wheel", 0, 0, "wheel-down");
        assert.doesNotMatch(fake.visibleText(), /line 0\b/);
    });

});
