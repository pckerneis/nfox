import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { renderAsAnsi } from "../../src/terminal/render.js";

describe("renderAsAnsi", () => {

    test("wraps a heading in bold codes", () => {
        const ast = {
            type: "document",
            children: [{ type: "heading", level: 1, children: [{ type: "text", text: "Title" }] }]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[1m# Title\x1b[0m");
    });

    test("wraps emphasis, strong, and inline code in their own codes", () => {
        const ast = {
            type: "document",
            children: [{
                type: "paragraph",
                children: [
                    { type: "emphasis", children: [{ type: "text", text: "em" }] },
                    { type: "text", text: " " },
                    { type: "strong", children: [{ type: "text", text: "strong" }] },
                    { type: "text", text: " " },
                    { type: "inlineCode", text: "code" }
                ]
            }]
        };
        assert.equal(
            renderAsAnsi(ast),
            "\x1b[3mem\x1b[0m \x1b[1mstrong\x1b[0m \x1b[36mcode\x1b[0m"
        );
    });

    test("wraps a code block in accent codes and fences", () => {
        const ast = {
            type: "document",
            children: [{ type: "codeBlock", text: "console.log(1);" }]
        };
        assert.equal(
            renderAsAnsi(ast),
            "\x1b[36m```\nconsole.log(1);\n```\x1b[0m"
        );
    });

    test("preserves indentation and alignment inside a code block that fits", () => {
        const ast = {
            type: "document",
            children: [{ type: "codeBlock", text: "if (x) {\n    doSomething();\n}" }]
        };
        assert.equal(
            renderAsAnsi(ast),
            "\x1b[36m```\nif (x) {\n    doSomething();\n}\n```\x1b[0m"
        );
    });

    test("wraps an hr in gray codes", () => {
        const ast = { type: "document", children: [{ type: "hr" }] };
        assert.equal(renderAsAnsi(ast), "\x1b[90m---\x1b[0m");
    });

    test("wraps a paragraph at the given width, ignoring escape codes in width calculation", () => {
        const ast = {
            type: "document",
            children: [{
                type: "paragraph",
                children: [
                    { type: "text", text: "some words then " },
                    { type: "strong", children: [{ type: "text", text: "bold text" }] },
                    { type: "text", text: " continues on" }
                ]
            }]
        };
        const result = renderAsAnsi(ast, { width: 20 });
        const visibleLines = result.split("\n").map(line => line.replace(/\x1b\[[0-9;]*m/g, ""));
        for (const line of visibleLines) {
            assert.ok(line.length <= 20, `visible line too long: "${line}"`);
        }
        assert.equal(
            result.replace(/\n/g, " "),
            "some words then \x1b[1mbold text\x1b[0m continues on"
        );
    });

    test("throws on an unknown node type", () => {
        const ast = { type: "document", children: [{ type: "bogus" }] };
        assert.throws(() => renderAsAnsi(ast), /Unknown node type: bogus/);
    });

    test("renders a quote in gray italic codes", () => {
        const ast = {
            type: "document",
            children: [{
                type: "quote",
                children: [{ type: "paragraph", children: [{ type: "text", text: "Hello world" }] }]
            }]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[90m\x1b[3m> Hello world\x1b[0m");
    });

    test("wraps a quote at the given width, prefixing every line", () => {
        const ast = {
            type: "document",
            children: [{
                type: "quote",
                children: [{
                    type: "paragraph",
                    children: [{ type: "text", text: "one two three four five six seven eight" }]
                }]
            }]
        };
        const result = renderAsAnsi(ast, { width: 20 });
        const visibleLines = result.replace(/\x1b\[[0-9;]*m/g, "").split("\n");
        assert.deepEqual(visibleLines, ["> one two three four", "> five six seven", "> eight"]);
    });

    test("renders multiple paragraphs and a nested quote inside a quote", () => {
        const ast = {
            type: "document",
            children: [{
                type: "quote",
                children: [
                    { type: "paragraph", children: [{ type: "text", text: "first" }] },
                    { type: "paragraph", children: [{ type: "text", text: "second" }] },
                    {
                        type: "quote",
                        children: [{ type: "paragraph", children: [{ type: "text", text: "nested" }] }]
                    }
                ]
            }]
        };
        const result = renderAsAnsi(ast, { width: 80 });
        const visibleLines = result.replace(/\x1b\[[0-9;]*m/g, "").split("\n");
        assert.deepEqual(visibleLines, ["> first", "> ", "> second", "> ", "> > nested"]);
    });

    test("renders a code block nested inside a quote with its own accent color", () => {
        const ast = {
            type: "document",
            children: [{
                type: "quote",
                children: [{ type: "codeBlock", text: "const x = 1;" }]
            }]
        };
        const result = renderAsAnsi(ast, { width: 80 });
        const visibleLines = result.replace(/\x1b\[[0-9;]*m/g, "").split("\n");
        assert.deepEqual(visibleLines, ["> ```", "> const x = 1;", "> ```"]);
    });

});
