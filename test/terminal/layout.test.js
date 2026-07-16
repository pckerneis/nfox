import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { buildLayout } from "../../src/terminal/layout.js";
import { visibleLength } from "../../src/ansi.js";

function doc(children) {
    return { type: "document", children };
}

function text(str) {
    return { type: "text", text: str };
}

describe("buildLayout", () => {

    test("lays out an empty document", () => {
        const layout = buildLayout(doc([]), 80);
        assert.deepEqual(layout.lines, []);
        assert.equal(layout.height, 0);
    });

    test("wraps a paragraph to the given width", () => {
        const ast = doc([{ type: "paragraph", children: [text("one two three four five")] }]);
        const layout = buildLayout(ast, 10);
        assert.ok(layout.lines.length > 1);
        layout.lines.forEach(line => assert.ok(visibleLength(line.text) <= 10));
    });

    test("a lineBreak within a paragraph starts a new layout line", () => {
        const ast = doc([{
            type: "paragraph",
            children: [text("one"), { type: "lineBreak" }, text("two")]
        }]);
        const layout = buildLayout(ast, 80);
        assert.deepEqual(layout.lines.map(line => line.text), ["one", "two"]);
    });

    test("separates top-level blocks with one blank line", () => {
        const ast = doc([
            { type: "paragraph", children: [text("first")] },
            { type: "paragraph", children: [text("second")] }
        ]);
        const layout = buildLayout(ast, 80);
        assert.equal(layout.lines.length, 3);
        assert.equal(layout.lines[1].text, "");
        assert.deepEqual(layout.lineBlocks, [0, -1, 1]);
    });

    test("keeps a code block unwrapped and reports its content width", () => {
        const ast = doc([{ type: "codeBlock", text: "a line that is much wider than the viewport column count" }]);
        const layout = buildLayout(ast, 20);
        assert.equal(layout.blocks[0].scrollable, true);
        assert.equal(layout.blocks[0].contentWidth, visibleLength("a line that is much wider than the viewport column count"));
    });

    test("does not mark a code block scrollable when it fits", () => {
        const ast = doc([{ type: "codeBlock", text: "short" }]);
        const layout = buildLayout(ast, 80);
        assert.equal(layout.blocks[0].scrollable, false);
    });

    test("appends a horizontal-scrollbar placeholder line for an overflowing code block", () => {
        const ast = doc([{ type: "codeBlock", text: "x".repeat(100) }]);
        const layout = buildLayout(ast, 20);
        const marker = layout.lines.find(line => line.horizontalScrollbarFor === 0);
        assert.ok(marker, "expected a horizontalScrollbarFor line to be present");
    });

    test("every line survives on its own with a trailing RESET when styled", () => {
        const ast = doc([{ type: "heading", level: 1, children: [text("Title")] }]);
        const layout = buildLayout(ast, 80);
        assert.ok(layout.lines[0].text.endsWith("\x1b[0m"));
    });

    test("throws on an unknown node type", () => {
        assert.throws(() => buildLayout(doc([{ type: "mystery" }]), 80));
    });

});

function paragraph(str) {
    return { type: "paragraph", children: [text(str)] };
}

describe("buildLayout - quotes", () => {

    test("prefixes every quoted line with a dimmed marker", () => {
        const ast = doc([{ type: "quote", children: [paragraph("hello")] }]);
        const layout = buildLayout(ast, 80);
        assert.equal(layout.lines.length, 1);
        assert.match(layout.lines[0].text, /^\x1b\[38;5;8m\x1b\[3m> \x1b\[0mhello$/);
    });

    test("separates multiple paragraphs within a quote with a marker-only blank line", () => {
        const ast = doc([{
            type: "quote",
            children: [paragraph("first"), paragraph("second")]
        }]);
        const layout = buildLayout(ast, 80);
        assert.equal(layout.lines.length, 3);
        assert.match(layout.lines[1].text, /^\x1b\[38;5;8m\x1b\[3m> \x1b\[0m$/);
        assert.equal(layout.lineBlocks[1], -1);
    });

    test("stacks markers for a nested quote", () => {
        const ast = doc([{
            type: "quote",
            children: [{ type: "quote", children: [paragraph("inner")] }]
        }]);
        const layout = buildLayout(ast, 80);
        assert.equal(layout.lines.length, 1);
        assert.match(layout.lines[0].text, /^\x1b\[38;5;8m\x1b\[3m> > \x1b\[0minner$/);
    });

    test("gives a code block nested in a quote its own reduced viewport width", () => {
        const ast = doc([{
            type: "quote",
            children: [{ type: "codeBlock", text: "const x = 1;" }]
        }]);
        const layout = buildLayout(ast, 20);
        assert.equal(layout.blocks.length, 1);
        assert.equal(layout.blocks[0].type, "code");
        assert.equal(layout.blocks[0].viewportWidth, 18);
        assert.equal(layout.blocks[0].scrollable, false);
    });

    test("marks a nested code block scrollable against its reduced width, and prefixes its lines", () => {
        const ast = doc([{
            type: "quote",
            children: [{ type: "codeBlock", text: "x".repeat(30) }]
        }]);
        const layout = buildLayout(ast, 20);
        assert.equal(layout.blocks[0].scrollable, true);
        assert.equal(layout.blocks[0].viewportWidth, 18);

        const codeLine = layout.lines.find(l => l.horizontalScrollbarFor === undefined && l.prefix !== undefined);
        assert.ok(codeLine, "expected a code line carrying a quote prefix");
        assert.match(codeLine.prefix, /^\x1b\[38;5;8m\x1b\[3m> \x1b\[0m$/);

        const scrollbarLine = layout.lines.find(l => l.horizontalScrollbarFor === 0);
        assert.ok(scrollbarLine, "expected a horizontalScrollbarFor line for the nested code block");
        assert.match(scrollbarLine.prefix, /^\x1b\[38;5;8m\x1b\[3m> \x1b\[0m$/);
    });

    test("flattens blocks in document order, including ones nested inside a quote", () => {
        const ast = doc([
            paragraph("before"),
            { type: "quote", children: [paragraph("quoted"), { type: "codeBlock", text: "code" }] },
            paragraph("after")
        ]);
        const layout = buildLayout(ast, 80);
        assert.equal(layout.blocks.length, 4);
        assert.deepEqual(layout.blocks.map(b => b.type), ["text", "text", "code", "text"]);
    });

});

describe("buildLayout - lists", () => {

    test("gives each item a marker on the first line and hanging indent on wraps", () => {
        const ast = doc([{ type: "list", items: [
            { children: [text("one two three four five")] },
            { children: [text("short")] }
        ] }]);
        const layout = buildLayout(ast, 12);
        assert.deepEqual(layout.lines.map(l => l.text), [
            "- one two",
            "  three four",
            "  five",
            "- short"
        ]);
    });

});

describe("buildLayout - tables", () => {

    test("lays out a table as box-drawn rows sized to content", () => {
        const ast = doc([{
            type: "table",
            align: [null, "right"],
            header: [{ children: [text("Name")] }, { children: [text("Value")] }],
            rows: [[{ children: [text("rows")] }, { children: [text("2")] }]]
        }]);
        const layout = buildLayout(ast, 80);
        const visible = layout.lines.map(l => l.text.replace(/\x1b\[[0-9;]*m/g, ""));
        assert.deepEqual(visible, [
            "┌──────┬───────┐",
            "│ Name │ Value │",
            "├──────┼───────┤",
            "│ rows │     2 │",
            "└──────┴───────┘"
        ]);
    });

    function wideTable() {
        return {
            type: "table",
            align: [null],
            header: [{ children: [text("Column")] }],
            rows: [[{ children: [text("a value much wider than the viewport")] }]]
        };
    }

    test("marks a table scrollable and reports its content width when it overflows", () => {
        const layout = buildLayout(doc([wideTable()]), 20);
        assert.equal(layout.blocks[0].scrollable, true);
        assert.ok(layout.blocks[0].contentWidth > 20);
    });

    test("does not mark a table scrollable when it fits", () => {
        const ast = doc([{
            type: "table",
            align: [null],
            header: [{ children: [text("Name")] }],
            rows: [[{ children: [text("rows")] }]]
        }]);
        const layout = buildLayout(ast, 80);
        assert.equal(layout.blocks[0].scrollable, false);
    });

    test("appends a horizontal-scrollbar placeholder line for an overflowing table", () => {
        const layout = buildLayout(doc([wideTable()]), 20);
        const marker = layout.lines.find(line => line.horizontalScrollbarFor === 0);
        assert.ok(marker, "expected a horizontalScrollbarFor line to be present");
    });

    test("registers an overflowing table as a focusable scroll target", () => {
        const layout = buildLayout(doc([wideTable()]), 20);
        assert.deepEqual(layout.focusables, [{ type: "scroll", blockIndex: 0 }]);
    });

});

describe("buildLayout - conditionals", () => {

    test("lays out only the branch that matches state, flattened like a quote's children", () => {
        const ast = doc([{
            type: "conditional",
            test: { type: "ident", name: "on" },
            consequent: [paragraph("yes")],
            alternate: [paragraph("no")]
        }]);
        const truthy = buildLayout(ast, 80, { on: true });
        const falsy = buildLayout(ast, 80, { on: false });
        assert.deepEqual(truthy.lines.map(l => l.text), ["yes"]);
        assert.deepEqual(falsy.lines.map(l => l.text), ["no"]);
    });

    test("a conditional with no matching alternate contributes no lines", () => {
        const ast = doc([
            paragraph("before"),
            { type: "conditional", test: { type: "bool", value: false }, consequent: [paragraph("hidden")], alternate: null },
            paragraph("after")
        ]);
        const layout = buildLayout(ast, 80);
        assert.deepEqual(layout.lines.map(l => l.text), ["before", "", "after"]);
    });

});

describe("buildLayout - loops", () => {

    test("renders the body once per array item, with itemName bound in a child scope, packed with no separator between iterations", () => {
        const ast = doc([{
            type: "loop",
            itemName: "n",
            iterable: { type: "ident", name: "items" },
            children: [{ type: "paragraph", children: [{ type: "expr", node: { type: "ident", name: "n" } }] }]
        }]);
        const layout = buildLayout(ast, 80, { items: ["a", "b", "c"] });
        assert.deepEqual(layout.lines.map(l => l.text), ["a", "b", "c"]);
    });

    test("an empty/missing iterable contributes no lines", () => {
        const ast = doc([
            paragraph("before"),
            { type: "loop", itemName: "n", iterable: { type: "ident", name: "items" }, children: [paragraph("item")] },
            paragraph("after")
        ]);
        const layout = buildLayout(ast, 80, { items: [] });
        assert.deepEqual(layout.lines.map(l => l.text), ["before", "", "after"]);
    });

    test("a nested conditional inside the loop body sees the per-item state", () => {
        const ast = doc([{
            type: "loop",
            itemName: "n",
            iterable: { type: "ident", name: "items" },
            children: [{
                type: "conditional",
                test: { type: "binary", op: ">", left: { type: "ident", name: "n" }, right: { type: "num", value: 1 } },
                consequent: [paragraph("big")],
                alternate: [paragraph("small")]
            }]
        }]);
        const layout = buildLayout(ast, 80, { items: [1, 2] });
        assert.deepEqual(layout.lines.map(l => l.text), ["small", "big"]);
    });

    test("collects a computed link's target, resolved against state, into focusables", () => {
        const ast = doc([{
            type: "loop",
            itemName: "doc",
            iterable: { type: "ident", name: "docs" },
            children: [{
                type: "paragraph",
                children: [{
                    type: "link",
                    urlExpr: { type: "member", object: { type: "ident", name: "doc" }, property: "path" },
                    external: false,
                    children: [text("go")]
                }]
            }]
        }]);
        const layout = buildLayout(ast, 80, { docs: [{ path: "/a" }, { path: "/b" }] });
        assert.deepEqual(layout.focusables.map(f => f.url), ["/a", "/b"]);
    });

});

describe("buildLayout - canvas", () => {

    test("lays out one line per row, evaluating char/fg per cell", () => {
        const ast = doc([{
            type: "canvas",
            width: 2,
            height: 2,
            char: { type: "str", value: "#" },
            fg: null,
            bg: null
        }]);
        const layout = buildLayout(ast, 80);
        assert.deepEqual(layout.lines.map(l => l.text), ["##", "##"]);
    });

});

describe("buildLayout - palette", () => {

    test("a palette declaration and a usePalette node contribute no lines or blocks", () => {
        const ast = doc([
            { type: "palette", name: "custom", colors: { 3: "#FFFFFF" } },
            { type: "usePalette", name: "custom" },
            paragraph("after")
        ]);
        const layout = buildLayout(ast, 80);
        assert.deepEqual(layout.lines.map(l => l.text), ["after"]);
        assert.equal(layout.blocks.length, 1);
    });

    test("a canvas after @use palette resolves its fg through the palette's nearest 256-colour match", () => {
        const ast = doc([
            { type: "palette", name: "custom", colors: { 3: "#FFFFFF" } },
            { type: "usePalette", name: "custom" },
            { type: "canvas", width: 1, height: 1, char: { type: "str", value: "#" }, fg: { type: "num", value: 3 }, bg: null }
        ]);
        const layout = buildLayout(ast, 80);
        assert.deepEqual(layout.lines.map(l => l.text), ["\x1b[38;5;15m#\x1b[0m"]);
    });

    test("throws when @use palette names an undeclared palette", () => {
        const ast = doc([{ type: "usePalette", name: "nope" }]);
        assert.throws(() => buildLayout(ast, 80), /Unknown palette "nope"/);
    });

});

const NONE_STYLE = { fg: null, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false };

describe("buildLayout - theme", () => {

    test("a theme declaration and a useTheme node contribute no lines or blocks", () => {
        const ast = doc([
            { type: "theme", name: "custom", roles: { hr: { ...NONE_STYLE, fg: 1 } } },
            { type: "useTheme", name: "custom" },
            paragraph("after")
        ]);
        const layout = buildLayout(ast, 80);
        assert.deepEqual(layout.lines.map(l => l.text), ["after"]);
        assert.equal(layout.blocks.length, 1);
    });

    test("an hr after @use theme resolves through the active theme's hr role", () => {
        const ast = doc([
            { type: "theme", name: "custom", roles: { hr: { ...NONE_STYLE, fg: 1 } } },
            { type: "useTheme", name: "custom" },
            { type: "hr" }
        ]);
        const layout = buildLayout(ast, 3);
        assert.equal(layout.lines[0].text, "\x1b[38;5;1m───\x1b[0m");
    });

    test("a role the active theme doesn't define falls back to the builtin default", () => {
        const ast = doc([
            { type: "theme", name: "custom", roles: {} },
            { type: "useTheme", name: "custom" },
            { type: "hr" }
        ]);
        const layout = buildLayout(ast, 3);
        // default theme's hr role is "fg 8"
        assert.equal(layout.lines[0].text, "\x1b[38;5;8m───\x1b[0m");
    });

    test("throws when @use theme names an undeclared theme", () => {
        const ast = doc([{ type: "useTheme", name: "nope" }]);
        assert.throws(() => buildLayout(ast, 80), /Unknown theme "nope"/);
    });

});

describe("buildLayout - handlers", () => {

    test("a handler node contributes no lines or blocks", () => {
        const ast = doc([
            paragraph("before"),
            { type: "handler", event: "tick", statements: [] },
            paragraph("after")
        ]);
        const layout = buildLayout(ast, 80);
        assert.deepEqual(layout.lines.map(l => l.text), ["before", "", "after"]);
        assert.equal(layout.blocks.length, 2);
    });

});

describe("buildLayout - focusables", () => {

    test("collects an input field in document order", () => {
        const ast = doc([paragraph("")]);
        ast.children[0].children = [{ type: "text", text: "Name: " }, { type: "input", name: "username" }];
        const layout = buildLayout(ast, 80);
        assert.deepEqual(layout.focusables, [{ type: "input", name: "username", blockIndex: 0 }]);
    });

    test("collects a textarea field in document order", () => {
        const ast = doc([{ type: "paragraph", children: [{ type: "textarea", name: "body" }] }]);
        const layout = buildLayout(ast, 80);
        assert.deepEqual(layout.focusables, [{ type: "textarea", name: "body", blockIndex: 0 }]);
    });

    test("collects an action button", () => {
        const ast = doc([{ type: "paragraph", children: [{ type: "action", id: "demo", label: "press me" }] }]);
        const layout = buildLayout(ast, 80);
        assert.deepEqual(layout.focusables, [{ type: "action", id: "demo", label: "press me", blockIndex: 0 }]);
    });

    test("collects a scrollable code block, but not a code block that fits", () => {
        const wide = doc([{ type: "codeBlock", text: "x".repeat(100) }]);
        const narrow = doc([{ type: "codeBlock", text: "short" }]);
        assert.deepEqual(buildLayout(wide, 20).focusables, [{ type: "scroll", blockIndex: 0 }]);
        assert.deepEqual(buildLayout(narrow, 80).focusables, []);
    });

    test("collects a link", () => {
        const linkNode = { type: "link", url: "/", external: false, children: [text("home")] };
        const ast = doc([{ type: "paragraph", children: [linkNode] }]);
        const layout = buildLayout(ast, 80);
        assert.deepEqual(layout.focusables, [{ type: "link", url: "/", external: false, blockIndex: 0, node: linkNode }]);
    });

    test("collects input/action inside table cells and list items", () => {
        const ast = doc([
            { type: "list", items: [{ children: [{ type: "action", id: "more", label: "add" }] }] },
            { type: "table", align: [null], header: [{ children: [{ type: "input", name: "x" }] }], rows: [] }
        ]);
        const layout = buildLayout(ast, 80);
        assert.deepEqual(layout.focusables, [
            { type: "action", id: "more", label: "add", blockIndex: 0 },
            { type: "input", name: "x", blockIndex: 1 }
        ]);
    });

    // The default theme's "field-focus"/"link-focus" roles both resolve to
    // fg 0 bg 6 — what a focused field's brackets (and, while the caret
    // blinks on, its caret column) or a focused link switch to, in place of
    // the old reverse-video attribute.
    const FOCUS_STYLE = "\x1b[38;5;0m\x1b[48;5;6m";

    test("highlights the focused input/action with the field-focus theme colour", () => {
        const ast = doc([{ type: "paragraph", children: [{ type: "input", name: "n" }] }]);
        const plain = buildLayout(ast, 80, { n: "hi" });
        const focused = buildLayout(ast, 80, { n: "hi" }, { input: "n" });
        assert.ok(!plain.lines[0].text.includes(FOCUS_STYLE));
        assert.ok(focused.lines[0].text.includes(FOCUS_STYLE));
    });

    test("highlights the focused textarea with the field-focus theme colour, once per line of its value", () => {
        const ast = doc([{ type: "paragraph", children: [{ type: "textarea", name: "body" }] }]);
        const plain = buildLayout(ast, 80, { body: "one\ntwo" });
        const focused = buildLayout(ast, 80, { body: "one\ntwo" }, { textarea: "body" });
        assert.equal(plain.lines.length, 2);
        assert.ok(!plain.lines[0].text.includes(FOCUS_STYLE) && !plain.lines[1].text.includes(FOCUS_STYLE));
        assert.ok(focused.lines[0].text.includes(FOCUS_STYLE) && focused.lines[1].text.includes(FOCUS_STYLE));
    });

    // The brackets of a focused field always carry the field-focus colour (2
    // occurrences: one per bracket) regardless of the caret's blink phase; a
    // 3rd occurrence shows up only while `caretVisible` is true, at the
    // caret's own column — that's the blink, driven by the CLI runtime's
    // redraw timer rather than the terminal's own (often-disabled) blink
    // attribute.
    function countFocusStyle(text) {
        return text.split(FOCUS_STYLE).length - 1;
    }

    test("an input's caret blinks independently of its (always field-focus-coloured) brackets", () => {
        const ast = doc([{ type: "paragraph", children: [{ type: "input", name: "n" }] }]);
        const caretOn = buildLayout(ast, 80, { n: "hi" }, { input: "n", caretVisible: true });
        const caretOff = buildLayout(ast, 80, { n: "hi" }, { input: "n", caretVisible: false });
        assert.equal(countFocusStyle(caretOn.lines[0].text), 3);
        assert.equal(countFocusStyle(caretOff.lines[0].text), 2);
    });

    // The default theme's "field-selection" role resolves to fg 15 bg 4 — a
    // mouse drag-selection's highlight, distinct from the field-focus colour
    // used by the brackets/caret.
    const SELECTION_STYLE = "\x1b[38;5;15m\x1b[48;5;4m";

    test("highlights a non-empty selection range in an input instead of the caret", () => {
        const ast = doc([{ type: "paragraph", children: [{ type: "input", name: "n" }] }]);
        const focus = { input: "n", caretVisible: true, caretPos: 2, selection: { start: 0, end: 2 } };
        const layout = buildLayout(ast, 80, { n: "abcd" }, focus);
        assert.ok(layout.lines[0].text.includes(SELECTION_STYLE));
        // the caret's own highlight is suppressed while a selection is shown
        assert.equal(countFocusStyle(layout.lines[0].text), 2);
    });

    test("an empty selection (anchor == caret) shows the caret as usual, not a selection", () => {
        const ast = doc([{ type: "paragraph", children: [{ type: "input", name: "n" }] }]);
        const focus = { input: "n", caretVisible: true, caretPos: 1, selection: { start: 1, end: 1 } };
        const layout = buildLayout(ast, 80, { n: "abcd" }, focus);
        assert.ok(!layout.lines[0].text.includes(SELECTION_STYLE));
        assert.equal(countFocusStyle(layout.lines[0].text), 3);
    });

    test("splits a textarea selection across raw lines, translating the flat range to each line's own columns", () => {
        const ast = doc([{ type: "paragraph", children: [{ type: "textarea", name: "body" }] }]);
        // value: "one\ntwo" (indices: o0 n1 e2 \n3 t4 w5 o6) -> selection [2, 5) spans "e" (end of line 0) through "tw" (start of line 1)
        const focus = { textarea: "body", caretVisible: true, caretPos: 5, selection: { start: 2, end: 5 } };
        const layout = buildLayout(ast, 80, { body: "one\ntwo" }, focus);
        assert.ok(layout.lines[0].text.includes(SELECTION_STYLE));
        assert.ok(layout.lines[1].text.includes(SELECTION_STYLE));
    });

    test("an unfocused input's minimum width always reserves one blank column past the value", () => {
        const ast = doc([{ type: "paragraph", children: [{ type: "input", name: "n" }] }]);
        const short = buildLayout(ast, 80, { n: "ab" });
        const long = buildLayout(ast, 80, { n: "abcd" });
        assert.equal(visibleLength(short.lines[0].text), "[ab  ]".length); // padded to the 4-char minimum
        assert.equal(visibleLength(long.lines[0].text), "[abcd ]".length); // minimum already met, +1 blank column
    });

    test("highlights the focused link with the link-focus theme colour", () => {
        const linkNode = { type: "link", url: "/", external: false, children: [text("home")] };
        const ast = doc([{ type: "paragraph", children: [linkNode] }]);
        const plain = buildLayout(ast, 80);
        const focused = buildLayout(ast, 80, {}, { link: { blockIndex: 0, node: linkNode } });
        assert.ok(!plain.lines[0].text.includes(FOCUS_STYLE));
        assert.ok(focused.lines[0].text.includes(FOCUS_STYLE));
    });

    test("focusing one link does not highlight another link sharing the same target", () => {
        const firstLink = { type: "link", url: "/", external: false, children: [text("home")] };
        const secondLink = { type: "link", url: "/", external: false, children: [text("also home")] };
        const ast = doc([
            { type: "paragraph", children: [firstLink] },
            { type: "paragraph", children: [secondLink] }
        ]);
        const focused = buildLayout(ast, 80, {}, { link: { blockIndex: 0, node: firstLink } });
        assert.ok(focused.lines[0].text.includes(FOCUS_STYLE));
        assert.ok(!focused.lines[1].text.includes(FOCUS_STYLE));
    });

    // A `@for` loop re-renders the very same link AST node once per
    // iteration — node identity alone can't tell those iterations apart, so
    // focus must also key off blockIndex (fresh per iteration).
    test("focusing one loop iteration's link does not highlight another iteration's link, even though both share the same AST node", () => {
        const linkNode = { type: "link", url: "/", external: false, children: [text("home")] };
        const ast = doc([{
            type: "loop",
            itemName: "item",
            iterable: { type: "ident", name: "items" },
            children: [{ type: "paragraph", children: [linkNode] }]
        }]);
        const focused = buildLayout(ast, 80, { items: [1, 2] }, { link: { blockIndex: 0, node: linkNode } });
        assert.ok(focused.lines[0].text.includes(FOCUS_STYLE));
        assert.ok(!focused.lines[1].text.includes(FOCUS_STYLE));
    });

});

// `layout.regions` is what lets a mouse click be resolved to a specific
// focusable (not just "the block it landed in") — see findHitRegions in
// layout.js. Columns are asserted against the plain (ANSI-stripped) line
// text, in the same "content space" clip()/scrollX already use.
describe("buildLayout - hit regions", () => {

    function stripped(layout, lineIndex) {
        return layout.lines[lineIndex].text.replace(/\x1b\[[0-9;]*m/g, "");
    }

    test("locates a single link's column span within its line", () => {
        const linkNode = { type: "link", url: "/", external: false, children: [text("here")] };
        const ast = doc([{ type: "paragraph", children: [text("Click "), linkNode] }]);
        const layout = buildLayout(ast, 80);

        assert.equal(stripped(layout, 0), "Click here");
        assert.deepEqual(layout.regions, [{ focusableIndex: 0, lineIndex: 0, startCol: 6, endCol: 10, part: 0 }]);
    });

    test("distinguishes two same-labelled links in one paragraph via a forward-only search cursor", () => {
        const first = { type: "link", url: "/a", external: false, children: [text("here")] };
        const second = { type: "link", url: "/b", external: false, children: [text("here")] };
        const ast = doc([{ type: "paragraph", children: [text("Click "), first, text(" or click "), second] }]);
        const layout = buildLayout(ast, 80);

        assert.equal(layout.regions.length, 2);
        const [r1, r2] = layout.regions;
        assert.equal(r1.startCol, 6);
        assert.ok(r2.startCol > r1.endCol);
    });

    test("locates an action button's bracketed label", () => {
        const ast = doc([{ type: "paragraph", children: [text("Go: "), { type: "action", id: "go", label: "press me" }] }]);
        const layout = buildLayout(ast, 80);

        const text0 = stripped(layout, 0);
        const region = layout.regions[0];
        assert.equal(text0.slice(region.startCol, region.endCol), "[press me]");
    });

    test("locates an input's bracketed, padded value", () => {
        const ast = doc([{ type: "paragraph", children: [text("Name: "), { type: "input", name: "n" }] }]);
        const layout = buildLayout(ast, 80, { n: "ab" });

        const text0 = stripped(layout, 0);
        const region = layout.regions[0];
        assert.equal(text0.slice(region.startCol, region.endCol), "[ab  ]"); // padded to the 4-char minimum
        assert.equal(region.part, 0);
    });

    test("gives a textarea one region per raw line of its value, in line order", () => {
        const ast = doc([{ type: "paragraph", children: [{ type: "textarea", name: "body" }] }]);
        const layout = buildLayout(ast, 80, { body: "one\ntwo\nthree" });

        assert.equal(layout.regions.length, 3);
        assert.deepEqual(layout.regions.map(r => r.part), [0, 1, 2]);
        assert.deepEqual(layout.regions.map(r => r.lineIndex), [0, 1, 2]);
        layout.regions.forEach((region, i) => {
            const value = ["one", "two", "three"][i];
            const width = Math.max(4, value.length + 1); // MIN_FIELD_WIDTH is 4
            assert.equal(stripped(layout, region.lineIndex).slice(region.startCol, region.endCol), "[" + value.padEnd(width, " ") + "]");
        });
    });

    test("locates a link nested inside a table cell", () => {
        const linkNode = { type: "link", url: "/x", external: false, children: [text("open")] };
        const ast = doc([{
            type: "table",
            align: [null],
            header: [{ children: [text("Doc")] }],
            rows: [[{ children: [linkNode] }]]
        }]);
        const layout = buildLayout(ast, 80);

        assert.equal(layout.regions.length, 1);
        const region = layout.regions[0];
        assert.equal(stripped(layout, region.lineIndex).slice(region.startCol, region.endCol), "open");
    });

    test("accounts for a quote's embedded marker when locating a nested link", () => {
        const linkNode = { type: "link", url: "/", external: false, children: [text("home")] };
        const ast = doc([{ type: "quote", children: [{ type: "paragraph", children: [linkNode] }] }]);
        const layout = buildLayout(ast, 80);

        assert.equal(stripped(layout, 0), "> home");
        assert.deepEqual(layout.regions, [{ focusableIndex: 0, lineIndex: 0, startCol: 2, endCol: 6, part: 0 }]);
    });

    test("does not generate a region for a scroll-type focusable (it has no inline span)", () => {
        const layout = buildLayout(doc([{ type: "codeBlock", text: "x".repeat(100) }]), 20);
        assert.deepEqual(layout.focusables, [{ type: "scroll", blockIndex: 0 }]);
        assert.deepEqual(layout.regions, []);
    });

});
