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
