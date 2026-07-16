import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { hitTest } from "../../src/terminal/hit-test.js";
import { buildLayout } from "../../src/terminal/layout.js";

function doc(children) {
    return { type: "document", children };
}

function text(str) {
    return { type: "text", text: str };
}

describe("hitTest - out of bounds", () => {

    const layout = buildLayout(doc([{ type: "paragraph", children: [text("hello")] }]), 80);

    test("returns null outside the viewport", () => {
        assert.equal(hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: -1, col: 0 }), null);
        assert.equal(hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 20, col: 0 }), null);
        assert.equal(hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 0, col: 81 }), null);
    });

    test("returns null past the last line", () => {
        assert.equal(hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 5, col: 0 }), null);
    });

});

describe("hitTest - vertical scrollbar", () => {

    test("hits the vertical scrollbar gutter column, classified thumb/before/after", () => {
        const lines = Array.from({ length: 100 }, (_, i) => paragraphNode(`line ${i}`));
        const layout = buildLayout(doc(lines), 80);
        const rows = 20;

        const atThumb = hitTest(layout, { scrollY: 0, rows, width: 80, row: 0, col: 80 });
        assert.deepEqual(atThumb, { kind: "vscrollbar", part: "thumb" });

        const atTrack = hitTest(layout, { scrollY: 0, rows, width: 80, row: 19, col: 80 });
        assert.deepEqual(atTrack, { kind: "vscrollbar", part: "after" });
    });

    test("returns null on the gutter column when there's nothing to scroll", () => {
        const layout = buildLayout(doc([{ type: "paragraph", children: [text("hi")] }]), 80);
        assert.equal(hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 0, col: 80 }), null);
    });

});

function paragraphNode(str) {
    return { type: "paragraph", children: [text(str)] };
}

describe("hitTest - horizontal scrollbar", () => {

    test("hits a block's horizontal scrollbar row", () => {
        const ast = doc([{ type: "codeBlock", text: "x".repeat(100) }]);
        const layout = buildLayout(ast, 20);
        const scrollbarLine = layout.lines.findIndex(l => l.horizontalScrollbarFor === 0);
        assert.ok(scrollbarLine !== -1);

        const hit = hitTest(layout, { scrollY: 0, scrollX: { 0: 0 }, rows: 20, width: 20, row: scrollbarLine, col: 0 });
        assert.deepEqual(hit, { kind: "hscrollbar", blockIndex: 0, part: "thumb" });
    });

});

describe("hitTest - focusables", () => {

    test("resolves a click on a link", () => {
        const linkNode = { type: "link", url: "/", external: false, children: [text("here")] };
        const ast = doc([{ type: "paragraph", children: [text("Click "), linkNode] }]);
        const layout = buildLayout(ast, 80);

        assert.deepEqual(
            hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 0, col: 7 }),
            { kind: "focusable", focusableIndex: 0, caretOffset: undefined }
        );
        // just left of the link's span: no target
        assert.equal(hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 0, col: 5 }), null);
    });

    test("resolves a click on an action button", () => {
        const ast = doc([{ type: "paragraph", children: [{ type: "action", id: "go", label: "press me" }] }]);
        const layout = buildLayout(ast, 80);
        assert.deepEqual(
            hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 0, col: 1 }),
            { kind: "focusable", focusableIndex: 0, caretOffset: undefined }
        );
    });

    test("resolves a click on an input to a flat caret offset within its value", () => {
        const ast = doc([{ type: "paragraph", children: [text("Name: "), { type: "input", name: "n" }] }]);
        const state = { n: "ab" };
        const layout = buildLayout(ast, 80, state);
        // line: "Name: [ab  ]" -> '[' at col 6, value starts at col 7
        assert.equal(hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 0, col: 7 }, state).caretOffset, 0);
        assert.equal(hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 0, col: 8 }, state).caretOffset, 1);
        // clicking in the trailing padding clamps to the value's actual length
        assert.equal(hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 0, col: 10 }, state).caretOffset, 2);
    });

    test("resolves a click on a textarea line to a flat offset across raw lines", () => {
        const ast = doc([{ type: "paragraph", children: [{ type: "textarea", name: "body" }] }]);
        const state = { body: "one\ntwo" };
        const layout = buildLayout(ast, 80, state);

        // first raw line ("one"): '[' at col 0, value starts at col 1
        assert.equal(hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 0, col: 1 }, state).caretOffset, 0);
        // second raw line ("two"), one char in -> flat offset is "one\n".length + 1 = 5
        assert.equal(hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 1, col: 2 }, state).caretOffset, 5);
    });

    test("falls back to the block's own \"scroll\" focusable when the click misses every inline region", () => {
        const ast = doc([{
            type: "table",
            align: [null],
            header: [{ children: [text("Column")] }],
            rows: [[{ children: [text("a value much wider than the viewport")] }]]
        }]);
        const layout = buildLayout(ast, 20);
        const scrollFocusableIndex = layout.focusables.findIndex(f => f.type === "scroll");
        assert.ok(scrollFocusableIndex !== -1);

        const hit = hitTest(layout, { scrollY: 0, scrollX: { 0: 0 }, rows: 20, width: 20, row: 1, col: 2 });
        assert.deepEqual(hit, { kind: "scroll", focusableIndex: scrollFocusableIndex, blockIndex: 0 });
    });

});

describe("hitTest - quote/scroll column translation", () => {

    test("a quote's embedded marker is already baked into content space, so no extra translation is needed", () => {
        const linkNode = { type: "link", url: "/", external: false, children: [text("home")] };
        const ast = doc([{ type: "quote", children: [{ type: "paragraph", children: [linkNode] }] }]);
        const layout = buildLayout(ast, 80);
        // line is "> home" -> link spans content cols [2, 6)
        assert.deepEqual(
            hitTest(layout, { scrollY: 0, rows: 20, width: 80, row: 0, col: 3 }),
            { kind: "focusable", focusableIndex: 0, caretOffset: undefined }
        );
    });

    test("adds the current horizontal scroll offset back in for a scrolled block", () => {
        const layout = {
            height: 1,
            lines: [{ text: "AAAAAAAAAA", prefix: "" }],
            lineBlocks: [0],
            blocks: [{ scrollable: true, contentWidth: 10, viewportWidth: 4, firstLine: 0, lastLine: 0 }],
            focusables: [{ type: "link", url: "/x", external: false }],
            regions: [{ focusableIndex: 0, lineIndex: 0, startCol: 8, endCol: 10, part: 0 }]
        };

        // scrolled 6 columns right: screen col 2 shows content col 8, the link
        const hit = hitTest(layout, { scrollY: 0, scrollX: { 0: 6 }, rows: 5, width: 4, row: 0, col: 2 });
        assert.deepEqual(hit, { kind: "focusable", focusableIndex: 0, caretOffset: undefined });

        // screen col 0 shows content col 6, before the link, and there's no
        // "scroll" focusable registered here, so nothing is hit at all
        assert.equal(hitTest(layout, { scrollY: 0, scrollX: { 0: 6 }, rows: 5, width: 4, row: 0, col: 0 }), null);
    });

});
