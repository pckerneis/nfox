import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseDocument } from "../src/parse.js";

describe("parseDocument - block parsing", () => {

    test("parses an empty document", () => {
        const ast = parseDocument("");
        assert.deepEqual(ast, { type: "document", model: {}, children: [] });
    });

    test("skips blank lines between blocks", () => {
        const ast = parseDocument("\n\n# Title\n\n\nSome text\n\n");
        assert.equal(ast.children.length, 2);
        assert.equal(ast.children[0].type, "heading");
        assert.equal(ast.children[1].type, "paragraph");
    });

    test("parses a heading", () => {
        const ast = parseDocument("# Hello");
        assert.deepEqual(ast.children[0], {
            type: "heading",
            level: 1,
            children: [{ type: "text", text: "Hello" }]
        });
    });

    test("trims heading content", () => {
        const ast = parseDocument("#   Padded   ");
        assert.equal(ast.children[0].children[0].text, "Padded");
    });

    test("parses headings from level 1 to 6", () => {
        const ast = parseDocument("# One\n\n## Two\n\n### Three\n\n#### Four\n\n##### Five\n\n###### Six");
        assert.deepEqual(ast.children.map(child => child.level), [1, 2, 3, 4, 5, 6]);
    });

    test("does not treat more than 6 #s as a heading", () => {
        const ast = parseDocument("####### Not a heading");
        assert.equal(ast.children[0].type, "paragraph");
    });

    test("parses a horizontal rule", () => {
        const ast = parseDocument("---");
        assert.deepEqual(ast.children[0], { type: "hr" });
    });

    test("parses a horizontal rule surrounded by whitespace", () => {
        const ast = parseDocument("  ---  ");
        assert.deepEqual(ast.children[0], { type: "hr" });
    });

    test("parses a code block preserving content verbatim", () => {
        const ast = parseDocument("```\nconsole.log(\"hi\");\nline2\n```");
        assert.deepEqual(ast.children[0], {
            type: "codeBlock",
            text: "console.log(\"hi\");\nline2"
        });
    });

    test("parses an empty code block", () => {
        const ast = parseDocument("```\n```");
        assert.deepEqual(ast.children[0], { type: "codeBlock", text: "" });
    });

    test("code block runs to end of document if unterminated", () => {
        const ast = parseDocument("```\nunterminated");
        assert.deepEqual(ast.children[0], { type: "codeBlock", text: "unterminated" });
    });

    test("parses a quote, wrapping its content in a paragraph", () => {
        const ast = parseDocument("> Hello world");
        assert.deepEqual(ast.children[0], {
            type: "quote",
            children: [{
                type: "paragraph",
                children: [{ type: "text", text: "Hello world" }]
            }]
        });
    });

    test("joins consecutive quote lines with a space into a single paragraph", () => {
        const ast = parseDocument("> Line one\n> Line two");
        assert.equal(ast.children.length, 1);
        assert.equal(ast.children[0].type, "quote");
        assert.equal(ast.children[0].children.length, 1);
        assert.equal(ast.children[0].children[0].type, "paragraph");
        assert.equal(ast.children[0].children[0].children[0].text, "Line one Line two");
    });

    test("strips a single space after the quote marker", () => {
        const ast = parseDocument(">  Padded");
        assert.equal(ast.children[0].children[0].children[0].text, " Padded");
    });

    test("parses inline formatting within a quote", () => {
        const ast = parseDocument("> *em* **strong** `code`");
        assert.deepEqual(ast.children[0].children[0].children, [
            { type: "emphasis", children: [{ type: "text", text: "em" }] },
            { type: "text", text: " " },
            { type: "strong", children: [{ type: "text", text: "strong" }] },
            { type: "text", text: " " },
            { type: "inlineCode", text: "code" }
        ]);
    });

    test("a blank quote line starts a new paragraph within the quote", () => {
        const ast = parseDocument("> First para\n>\n> Second para");
        assert.equal(ast.children.length, 1);
        assert.equal(ast.children[0].type, "quote");
        assert.deepEqual(ast.children[0].children.map(c => c.type), ["paragraph", "paragraph"]);
        assert.equal(ast.children[0].children[0].children[0].text, "First para");
        assert.equal(ast.children[0].children[1].children[0].text, "Second para");
    });

    test("parses a nested quote", () => {
        const ast = parseDocument("> outer\n>> inner");
        const quote = ast.children[0];
        assert.equal(quote.type, "quote");
        assert.equal(quote.children[0].type, "paragraph");
        assert.equal(quote.children[1].type, "quote");
        assert.equal(quote.children[1].children[0].type, "paragraph");
        assert.equal(quote.children[1].children[0].children[0].text, "inner");
    });

    test("parses a code block nested inside a quote", () => {
        const ast = parseDocument("> ```\n> code line\n> ```");
        const quote = ast.children[0];
        assert.deepEqual(quote.children, [{ type: "codeBlock", text: "code line" }]);
    });

    test("paragraph stops at a quote", () => {
        const ast = parseDocument("Para text\n> Quoted");
        assert.equal(ast.children.length, 2);
        assert.equal(ast.children[0].type, "paragraph");
        assert.equal(ast.children[1].type, "quote");
    });

    test("parses a paragraph as plain text", () => {
        const ast = parseDocument("Just some text.");
        assert.deepEqual(ast.children[0], {
            type: "paragraph",
            children: [{ type: "text", text: "Just some text." }]
        });
    });

    test("joins consecutive paragraph lines with a space", () => {
        const ast = parseDocument("Line one\nLine two");
        assert.equal(ast.children[0].children[0].text, "Line one Line two");
    });

    test("a line ending in two-or-more spaces inserts a lineBreak instead of joining with a space", () => {
        const ast = parseDocument("Line one  \nLine two");
        assert.deepEqual(ast.children[0].children, [
            { type: "text", text: "Line one" },
            { type: "lineBreak" },
            { type: "text", text: "Line two" }
        ]);
    });

    test("a single trailing space does not insert a lineBreak", () => {
        const ast = parseDocument("Line one \nLine two");
        assert.equal(ast.children[0].children[0].text, "Line one  Line two");
    });

    test("a trailing hard break at the end of a paragraph has no effect", () => {
        const ast = parseDocument("Just some text.  ");
        assert.deepEqual(ast.children[0].children, [{ type: "text", text: "Just some text." }]);
    });

    test("paragraph stops at a heading", () => {
        const ast = parseDocument("Para text\n# Heading");
        assert.equal(ast.children.length, 2);
        assert.equal(ast.children[0].type, "paragraph");
        assert.equal(ast.children[1].type, "heading");
    });

    test("paragraph stops at a code block fence", () => {
        const ast = parseDocument("Para text\n```\ncode\n```");
        assert.equal(ast.children.length, 2);
        assert.equal(ast.children[0].type, "paragraph");
        assert.equal(ast.children[1].type, "codeBlock");
    });

    test("paragraph stops at an hr", () => {
        const ast = parseDocument("Para text\n---");
        assert.equal(ast.children.length, 2);
        assert.equal(ast.children[0].type, "paragraph");
        assert.equal(ast.children[1].type, "hr");
    });

    test("paragraph stops at a blank line", () => {
        const ast = parseDocument("Para one\n\nPara two");
        assert.equal(ast.children.length, 2);
        assert.equal(ast.children[0].children[0].text, "Para one");
        assert.equal(ast.children[1].children[0].text, "Para two");
    });

    test("parses a full mixed document", () => {
        const ast = parseDocument(
            "# Hello\n\nThis is *simple*, **strong**, and `code`.\n\n---\n\n```\nconsole.log(\"Hello\");\n```"
        );
        assert.deepEqual(ast.children.map(c => c.type), [
            "heading",
            "paragraph",
            "hr",
            "codeBlock"
        ]);
    });

});

describe("parseDocument - inline parsing", () => {

    test("parses plain text with no formatting", () => {
        const ast = parseDocument("plain text");
        assert.deepEqual(ast.children[0].children, [
            { type: "text", text: "plain text" }
        ]);
    });

    test("parses emphasis", () => {
        const ast = parseDocument("*emphasis*");
        assert.deepEqual(ast.children[0].children[0], {
            type: "emphasis",
            children: [{ type: "text", text: "emphasis" }]
        });
    });

    test("parses strong", () => {
        const ast = parseDocument("**strong**");
        assert.deepEqual(ast.children[0].children[0], {
            type: "strong",
            children: [{ type: "text", text: "strong" }]
        });
    });

    test("parses underline", () => {
        const ast = parseDocument("_underline_");
        assert.deepEqual(ast.children[0].children[0], {
            type: "underline",
            children: [{ type: "text", text: "underline" }]
        });
    });

    test("parses strikethrough", () => {
        const ast = parseDocument("~strikethrough~");
        assert.deepEqual(ast.children[0].children[0], {
            type: "strikethrough",
            children: [{ type: "text", text: "strikethrough" }]
        });
    });

    test("parses inline code", () => {
        const ast = parseDocument("`code`");
        assert.deepEqual(ast.children[0].children[0], {
            type: "inlineCode",
            text: "code"
        });
    });

    test("parses combined inline styles in sequence", () => {
        const ast = parseDocument("This is *simple*, **strong**, and `code`.");
        assert.deepEqual(ast.children[0].children, [
            { type: "text", text: "This is " },
            { type: "emphasis", children: [{ type: "text", text: "simple" }] },
            { type: "text", text: ", " },
            { type: "strong", children: [{ type: "text", text: "strong" }] },
            { type: "text", text: ", and " },
            { type: "inlineCode", text: "code" },
            { type: "text", text: "." }
        ]);
    });

    test("parses nested emphasis inside strong", () => {
        const ast = parseDocument("**a *b* c**");
        assert.deepEqual(ast.children[0].children[0], {
            type: "strong",
            children: [
                { type: "text", text: "a " },
                { type: "emphasis", children: [{ type: "text", text: "b" }] },
                { type: "text", text: " c" }
            ]
        });
    });

    test("throws on unterminated strong", () => {
        assert.throws(() => parseDocument("**no closing"), /Missing closing \*\*/);
    });

    test("throws on unterminated emphasis", () => {
        assert.throws(() => parseDocument("*no closing"), /Missing closing \*/);
    });

    test("throws on unterminated underline", () => {
        assert.throws(() => parseDocument("_no closing"), /Missing closing _/);
    });

    test("throws on unterminated strikethrough", () => {
        assert.throws(() => parseDocument("~no closing"), /Missing closing ~/);
    });

    test("throws on unterminated inline code", () => {
        assert.throws(() => parseDocument("`no closing"), /Missing closing `/);
    });

});

describe("parseDocument - escape sequences", () => {

    test("escapes an asterisk so it does not start emphasis", () => {
        const ast = parseDocument("\\*not emphasis\\*");
        assert.deepEqual(ast.children[0].children, [
            { type: "text", text: "*" },
            { type: "text", text: "not emphasis" },
            { type: "text", text: "*" }
        ]);
    });

    test("escapes a double asterisk so it does not start strong", () => {
        const ast = parseDocument("\\*\\*not strong\\*\\*");
        assert.deepEqual(ast.children[0].children, [
            { type: "text", text: "*" },
            { type: "text", text: "*" },
            { type: "text", text: "not strong" },
            { type: "text", text: "*" },
            { type: "text", text: "*" }
        ]);
    });

    test("escapes an underscore so it does not start underline", () => {
        const ast = parseDocument("\\_not underline\\_");
        assert.deepEqual(ast.children[0].children, [
            { type: "text", text: "_" },
            { type: "text", text: "not underline" },
            { type: "text", text: "_" }
        ]);
    });

    test("escapes a tilde so it does not start strikethrough", () => {
        const ast = parseDocument("\\~not strikethrough\\~");
        assert.deepEqual(ast.children[0].children, [
            { type: "text", text: "~" },
            { type: "text", text: "not strikethrough" },
            { type: "text", text: "~" }
        ]);
    });

    test("escapes a backtick so it does not start inline code", () => {
        const ast = parseDocument("\\`not code\\`");
        assert.deepEqual(ast.children[0].children, [
            { type: "text", text: "`" },
            { type: "text", text: "not code" },
            { type: "text", text: "`" }
        ]);
    });

    test("escapes a backslash into a single literal backslash", () => {
        const ast = parseDocument("a\\\\b");
        assert.deepEqual(ast.children[0].children, [
            { type: "text", text: "a" },
            { type: "text", text: "\\" },
            { type: "text", text: "b" }
        ]);
    });

    test("a trailing lone backslash is kept as a literal backslash", () => {
        const ast = parseDocument("end with\\");
        assert.deepEqual(ast.children[0].children, [
            { type: "text", text: "end with" },
            { type: "text", text: "\\" }
        ]);
    });

    test("an escaped character that has no special meaning is kept as plain text", () => {
        const ast = parseDocument("\\a\\b");
        assert.deepEqual(ast.children[0].children, [
            { type: "text", text: "a" },
            { type: "text", text: "b" }
        ]);
    });

    test("escape sequences work inside emphasis", () => {
        const ast = parseDocument("*\\`escaped\\`*");
        assert.deepEqual(ast.children[0].children[0], {
            type: "emphasis",
            children: [
                { type: "text", text: "`" },
                { type: "text", text: "escaped" },
                { type: "text", text: "`" }
            ]
        });
    });

});
