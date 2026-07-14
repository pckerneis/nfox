import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { renderAsText, renderAsAnsi, renderAsHtml } from "../src/render.js";

describe("renderAsText", () => {

    test("renders an empty document", () => {
        const ast = { type: "document", children: [] };
        assert.equal(renderAsText(ast), "");
    });

    test("renders a heading", () => {
        const ast = {
            type: "document",
            children: [{ type: "heading", level: 2, children: [{ type: "text", text: "Title" }] }]
        };
        assert.equal(renderAsText(ast), "## Title");
    });

    test("renders a paragraph", () => {
        const ast = {
            type: "document",
            children: [{ type: "paragraph", children: [{ type: "text", text: "Hello world" }] }]
        };
        assert.equal(renderAsText(ast), "Hello world");
    });

    test("renders emphasis, strong, and inline code", () => {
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
        assert.equal(renderAsText(ast), "*em* **strong** `code`");
    });

    test("renders a code block verbatim", () => {
        const ast = {
            type: "document",
            children: [{ type: "codeBlock", text: "line one\nline two" }]
        };
        assert.equal(renderAsText(ast), "```\nline one\nline two\n```");
    });

    test("renders an hr", () => {
        const ast = { type: "document", children: [{ type: "hr" }] };
        assert.equal(renderAsText(ast), "---");
    });

    test("joins top-level blocks with a blank line", () => {
        const ast = {
            type: "document",
            children: [
                { type: "paragraph", children: [{ type: "text", text: "One" }] },
                { type: "paragraph", children: [{ type: "text", text: "Two" }] }
            ]
        };
        assert.equal(renderAsText(ast), "One\n\nTwo");
    });

    test("wraps a paragraph at the given width", () => {
        const ast = {
            type: "document",
            children: [{
                type: "paragraph",
                children: [{ type: "text", text: "one two three four five six seven eight" }]
            }]
        };
        assert.equal(
            renderAsText(ast, { width: 15 }),
            "one two three\nfour five six\nseven eight"
        );
    });

    test("wraps a paragraph without splitting inline formatting markers", () => {
        const ast = {
            type: "document",
            children: [{
                type: "paragraph",
                children: [
                    { type: "text", text: "some words then " },
                    { type: "strong", children: [{ type: "text", text: "bold text" }] },
                    { type: "text", text: " continues" }
                ]
            }]
        };
        const result = renderAsText(ast, { width: 20 });
        for (const line of result.split("\n")) {
            assert.ok(line.length <= 20, `line too long: "${line}"`);
        }
        assert.equal(result.replace(/\n/g, " "), "some words then **bold text** continues");
    });

    test("indents wrapped lines with the given indent", () => {
        const ast = {
            type: "document",
            children: [{
                type: "paragraph",
                children: [{ type: "text", text: "one two three four" }]
            }]
        };
        const result = renderAsText(ast, { indent: 2, width: 10 });
        for (const line of result.split("\n")) {
            assert.ok(line.startsWith("  "), `line not indented: "${line}"`);
        }
    });

    test("wraps a code block at the given width", () => {
        const ast = {
            type: "document",
            children: [{ type: "codeBlock", text: "one two three four five six" }]
        };
        assert.equal(
            renderAsText(ast, { width: 15 }),
            "```\none two three\nfour five six\n```"
        );
    });

    test("throws on an unknown node type", () => {
        const ast = { type: "document", children: [{ type: "bogus" }] };
        assert.throws(() => renderAsText(ast), /Unknown node type: bogus/);
    });

    test("renders a quote", () => {
        const ast = {
            type: "document",
            children: [{ type: "quote", children: [{ type: "text", text: "Hello world" }] }]
        };
        assert.equal(renderAsText(ast), "> Hello world");
    });

    test("does not split quote siblings onto separate lines", () => {
        const ast = {
            type: "document",
            children: [{
                type: "quote",
                children: [
                    { type: "text", text: "well " },
                    { type: "emphasis", children: [{ type: "text", text: "actually" }] },
                    { type: "text", text: " this is fine" }
                ]
            }]
        };
        assert.equal(renderAsText(ast), "> well *actually* this is fine");
    });

    test("wraps a quote at the given width, prefixing every line", () => {
        const ast = {
            type: "document",
            children: [{
                type: "quote",
                children: [{ type: "text", text: "one two three four five six seven eight" }]
            }]
        };
        assert.equal(
            renderAsText(ast, { width: 20 }),
            "> one two three four\n> five six seven\n> eight"
        );
    });

    test("indents a wrapped quote with the given indent, before the marker", () => {
        const ast = {
            type: "document",
            children: [{
                type: "quote",
                children: [{ type: "text", text: "one two three four" }]
            }]
        };
        const result = renderAsText(ast, { indent: 2, width: 15 });
        for (const line of result.split("\n")) {
            assert.ok(line.startsWith("  > "), `line missing indent+marker: "${line}"`);
        }
    });

});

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
            children: [{ type: "quote", children: [{ type: "text", text: "Hello world" }] }]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[90m\x1b[3m> Hello world\x1b[0m");
    });

    test("wraps a quote at the given width, prefixing every line", () => {
        const ast = {
            type: "document",
            children: [{
                type: "quote",
                children: [{ type: "text", text: "one two three four five six seven eight" }]
            }]
        };
        const result = renderAsAnsi(ast, { width: 20 });
        const visibleLines = result.replace(/\x1b\[[0-9;]*m/g, "").split("\n");
        assert.deepEqual(visibleLines, ["> one two three four", "> five six seven", "> eight"]);
    });

});

describe("renderAsHtml", () => {

    test("renders an empty document", () => {
        const ast = { type: "document", children: [] };
        assert.equal(renderAsHtml(ast), "");
    });

    test("renders a heading", () => {
        const ast = {
            type: "document",
            children: [{ type: "heading", level: 2, children: [{ type: "text", text: "Title" }] }]
        };
        assert.equal(renderAsHtml(ast), "<h2>Title</h2>");
    });

    test("renders a paragraph", () => {
        const ast = {
            type: "document",
            children: [{ type: "paragraph", children: [{ type: "text", text: "Hello world" }] }]
        };
        assert.equal(renderAsHtml(ast), "<p>Hello world</p>");
    });

    test("renders emphasis, strong, and inline code", () => {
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
            renderAsHtml(ast),
            "<p><em>em</em> <strong>strong</strong> <code>code</code></p>"
        );
    });

    test("renders a code block verbatim", () => {
        const ast = {
            type: "document",
            children: [{ type: "codeBlock", text: "line one\nline two" }]
        };
        assert.equal(renderAsHtml(ast), "<pre><code>line one\nline two</code></pre>");
    });

    test("renders an hr", () => {
        const ast = { type: "document", children: [{ type: "hr" }] };
        assert.equal(renderAsHtml(ast), "<hr />");
    });

    test("joins top-level blocks with a newline", () => {
        const ast = {
            type: "document",
            children: [
                { type: "paragraph", children: [{ type: "text", text: "One" }] },
                { type: "paragraph", children: [{ type: "text", text: "Two" }] }
            ]
        };
        assert.equal(renderAsHtml(ast), "<p>One</p>\n<p>Two</p>");
    });

    test("indents a heading and paragraph with the given indent", () => {
        const ast = {
            type: "document",
            children: [{ type: "heading", level: 1, children: [{ type: "text", text: "Title" }] }]
        };
        assert.equal(renderAsHtml(ast, { indent: 2 }), "  <h1>Title</h1>");
    });

    test("throws on an unknown node type", () => {
        const ast = { type: "document", children: [{ type: "bogus" }] };
        assert.throws(() => renderAsHtml(ast), /Unknown node type: bogus/);
    });

    test("renders a quote", () => {
        const ast = {
            type: "document",
            children: [{ type: "quote", children: [{ type: "text", text: "Hello world" }] }]
        };
        assert.equal(renderAsHtml(ast), "<blockquote>\nHello world\n</blockquote>");
    });

    test("renders inline formatting inside a quote", () => {
        const ast = {
            type: "document",
            children: [{
                type: "quote",
                children: [
                    { type: "text", text: "well " },
                    { type: "emphasis", children: [{ type: "text", text: "actually" }] },
                    { type: "text", text: " this is " },
                    { type: "strong", children: [{ type: "text", text: "fine" }] }
                ]
            }]
        };
        assert.equal(
            renderAsHtml(ast),
            "<blockquote>\nwell \n<em>actually</em>\n this is \n<strong>fine</strong>\n</blockquote>"
        );
    });

    test("indents the blockquote tags with the given indent", () => {
        const ast = {
            type: "document",
            children: [{ type: "quote", children: [{ type: "text", text: "Hello world" }] }]
        };
        assert.equal(
            renderAsHtml(ast, { indent: 2 }),
            "  <blockquote>\nHello world\n  </blockquote>"
        );
    });

});
