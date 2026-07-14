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

function paragraph(str) {
    return { type: "paragraph", children: [text(str)] };
}

describe("buildLayout - quotes", () => {

    test("prefixes every quoted line with a dimmed marker", () => {
        const ast = doc([{ type: "quote", children: [paragraph("hello")] }]);
        const layout = buildLayout(ast, 80);
        assert.equal(layout.lines.length, 1);
        assert.match(layout.lines[0].text, /^\x1b\[90m\x1b\[3m> \x1b\[0mhello$/);
    });

    test("separates multiple paragraphs within a quote with a marker-only blank line", () => {
        const ast = doc([{
            type: "quote",
            children: [paragraph("first"), paragraph("second")]
        }]);
        const layout = buildLayout(ast, 80);
        assert.equal(layout.lines.length, 3);
        assert.match(layout.lines[1].text, /^\x1b\[90m\x1b\[3m> \x1b\[0m$/);
        assert.equal(layout.lineBlocks[1], -1);
    });

    test("stacks markers for a nested quote", () => {
        const ast = doc([{
            type: "quote",
            children: [{ type: "quote", children: [paragraph("inner")] }]
        }]);
        const layout = buildLayout(ast, 80);
        assert.equal(layout.lines.length, 1);
        assert.match(layout.lines[0].text, /^\x1b\[90m\x1b\[3m> > \x1b\[0minner$/);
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
        assert.match(codeLine.prefix, /^\x1b\[90m\x1b\[3m> \x1b\[0m$/);

        const scrollbarLine = layout.lines.find(l => l.horizontalScrollbarFor === 0);
        assert.ok(scrollbarLine, "expected a horizontalScrollbarFor line for the nested code block");
        assert.match(scrollbarLine.prefix, /^\x1b\[90m\x1b\[3m> \x1b\[0m$/);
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
