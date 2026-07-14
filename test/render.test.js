import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { renderAsHtml } from "../src/render.js";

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

    test("renders a lineBreak as a <br />", () => {
        const ast = {
            type: "document",
            children: [{
                type: "paragraph",
                children: [
                    { type: "text", text: "Line one" },
                    { type: "lineBreak" },
                    { type: "text", text: "Line two" }
                ]
            }]
        };
        assert.equal(renderAsHtml(ast), "<p>Line one<br />Line two</p>");
    });

    test("renders emphasis, strong, underline, strikethrough, and inline code", () => {
        const ast = {
            type: "document",
            children: [{
                type: "paragraph",
                children: [
                    { type: "emphasis", children: [{ type: "text", text: "em" }] },
                    { type: "text", text: " " },
                    { type: "strong", children: [{ type: "text", text: "strong" }] },
                    { type: "text", text: " " },
                    { type: "underline", children: [{ type: "text", text: "under" }] },
                    { type: "text", text: " " },
                    { type: "strikethrough", children: [{ type: "text", text: "gone" }] },
                    { type: "text", text: " " },
                    { type: "inlineCode", text: "code" }
                ]
            }]
        };
        assert.equal(
            renderAsHtml(ast),
            "<p><em>em</em> <strong>strong</strong> <u>under</u> <s>gone</s> <code>code</code></p>"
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
