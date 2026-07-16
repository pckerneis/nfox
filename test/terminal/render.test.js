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

    test("wraps emphasis, strong, underline, strikethrough, and inline code in their own codes", () => {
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
            renderAsAnsi(ast),
            "\x1b[3mem\x1b[0m \x1b[1mstrong\x1b[0m \x1b[4munder\x1b[0m \x1b[9mgone\x1b[0m \x1b[38;5;6mcode\x1b[0m"
        );
    });

    test("wraps a code block in the theme's code colour and fences", () => {
        const ast = {
            type: "document",
            children: [{ type: "codeBlock", text: "console.log(1);" }]
        };
        assert.equal(
            renderAsAnsi(ast),
            "\x1b[38;5;6m```\nconsole.log(1);\n```\x1b[0m"
        );
    });

    test("preserves indentation and alignment inside a code block that fits", () => {
        const ast = {
            type: "document",
            children: [{ type: "codeBlock", text: "if (x) {\n    doSomething();\n}" }]
        };
        assert.equal(
            renderAsAnsi(ast),
            "\x1b[38;5;6m```\nif (x) {\n    doSomething();\n}\n```\x1b[0m"
        );
    });

    test("wraps an hr in the theme's hr colour", () => {
        const ast = { type: "document", children: [{ type: "hr" }] };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;8m---\x1b[0m");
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
            "some words then \x1b[1mbold\x1b[0m \x1b[1mtext\x1b[0m continues on"
        );
    });

    test("a lineBreak forces a new line regardless of remaining width", () => {
        const ast = {
            type: "document",
            children: [{
                type: "paragraph",
                children: [
                    { type: "text", text: "one" },
                    { type: "lineBreak" },
                    { type: "text", text: "two" }
                ]
            }]
        };
        assert.equal(renderAsAnsi(ast, { width: 20 }), "one\ntwo");
    });

    test("throws on an unknown node type", () => {
        const ast = { type: "document", children: [{ type: "bogus" }] };
        assert.throws(() => renderAsAnsi(ast), /Unknown node type: bogus/);
    });

    test("renders a quote in the theme's quote colour, italicized", () => {
        const ast = {
            type: "document",
            children: [{
                type: "quote",
                children: [{ type: "paragraph", children: [{ type: "text", text: "Hello world" }] }]
            }]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;8m\x1b[3m> Hello world\x1b[0m");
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

    test("wraps a colour tag in its ANSI colour code", () => {
        const ast = {
            type: "document",
            children: [{ type: "paragraph", children: [{ type: "colorFg", color: "green", children: [{ type: "text", text: "hi" }] }] }]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[32mhi\x1b[0m");
    });

    test("wraps a numeric colour tag in its raw 256-palette ANSI code", () => {
        const ast = {
            type: "document",
            children: [{ type: "paragraph", children: [{ type: "colorBg", color: "208", children: [{ type: "text", text: "hi" }] }] }]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[48;5;208mhi\x1b[0m");
    });

    test("underlines a link, styled differently for internal vs external", () => {
        const internal = { type: "document", children: [{ type: "paragraph", children: [{ type: "link", url: "/", external: false, children: [{ type: "text", text: "home" }] }] }] };
        const external = { type: "document", children: [{ type: "paragraph", children: [{ type: "link", url: "https://x.test", external: true, children: [{ type: "text", text: "x" }] }] }] };
        assert.equal(renderAsAnsi(internal), "\x1b[38;5;6m\x1b[4mhome\x1b[0m");
        assert.equal(renderAsAnsi(external), "\x1b[38;5;8m\x1b[4mx\x1b[0m");
    });

    test("renders an input showing its bound state value, padded with a subtle background and a trailing blank column", () => {
        const ast = { type: "document", model: { name: "you" }, children: [{ type: "paragraph", children: [{ type: "input", name: "name" }] }] };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;6m\x1b[48;5;236m[\x1b[0m\x1b[38;5;6m\x1b[48;5;236myou \x1b[0m\x1b[38;5;6m\x1b[48;5;236m]\x1b[0m");
    });

    test("an input past the minimum width still gets one trailing blank column", () => {
        const ast = { type: "document", model: { name: "abcdef" }, children: [{ type: "paragraph", children: [{ type: "input", name: "name" }] }] };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;6m\x1b[48;5;236m[\x1b[0m\x1b[38;5;6m\x1b[48;5;236mabcdef \x1b[0m\x1b[38;5;6m\x1b[48;5;236m]\x1b[0m");
    });

    test("renders a textarea as one bracket pair per line of its bound state value", () => {
        const single = { type: "document", model: { body: "hi" }, children: [{ type: "paragraph", children: [{ type: "textarea", name: "body" }] }] };
        const multi = { type: "document", model: { body: "one\ntwo" }, children: [{ type: "paragraph", children: [{ type: "textarea", name: "body" }] }] };
        assert.equal(renderAsAnsi(single), "\x1b[38;5;6m\x1b[48;5;236m[\x1b[0m\x1b[38;5;6m\x1b[48;5;236mhi  \x1b[0m\x1b[38;5;6m\x1b[48;5;236m]\x1b[0m");
        assert.equal(renderAsAnsi(multi), "\x1b[38;5;6m\x1b[48;5;236m[\x1b[0m\x1b[38;5;6m\x1b[48;5;236mone \x1b[0m\x1b[38;5;6m\x1b[48;5;236m]\x1b[0m\n\x1b[38;5;6m\x1b[48;5;236m[\x1b[0m\x1b[38;5;6m\x1b[48;5;236mtwo \x1b[0m\x1b[38;5;6m\x1b[48;5;236m]\x1b[0m");
    });

    test("renders an action as its label", () => {
        const ast = { type: "document", children: [{ type: "paragraph", children: [{ type: "action", id: "demo", label: "press me" }] }] };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;6m\x1b[1m[press me]\x1b[0m");
    });

    test("evaluates an expr node against the document model", () => {
        const ast = {
            type: "document",
            model: { presses: 3 },
            children: [{ type: "paragraph", children: [{ type: "expr", node: { type: "ident", name: "presses" } }] }]
        };
        assert.equal(renderAsAnsi(ast), "3");
    });

    test("renders a list with a hanging indent for wrapped items", () => {
        const ast = {
            type: "document",
            children: [{ type: "list", items: [
                { children: [{ type: "text", text: "one two three four five six" }] },
                { children: [{ type: "text", text: "short" }] }
            ] }]
        };
        const result = renderAsAnsi(ast, { width: 12 });
        assert.deepEqual(result.split("\n"), [
            "- one two",
            "  three four",
            "  five six",
            "- short"
        ]);
    });

    test("renders a table with box-drawing characters, sized to content", () => {
        const ast = {
            type: "document",
            children: [{
                type: "table",
                align: [null, "right"],
                header: [{ children: [{ type: "text", text: "Name" }] }, { children: [{ type: "text", text: "Value" }] }],
                rows: [[{ children: [{ type: "text", text: "rows" }] }, { children: [{ type: "text", text: "2" }] }]]
            }]
        };
        const result = renderAsAnsi(ast).replace(/\x1b\[[0-9;]*m/g, "");
        assert.deepEqual(result.split("\n"), [
            "┌──────┬───────┐",
            "│ Name │ Value │",
            "├──────┼───────┤",
            "│ rows │     2 │",
            "└──────┴───────┘"
        ]);
    });

    test("evaluates a conditional's matching branch only", () => {
        const consequent = [{ type: "paragraph", children: [{ type: "text", text: "yes" }] }];
        const alternate = [{ type: "paragraph", children: [{ type: "text", text: "no" }] }];
        const truthy = { type: "document", children: [{ type: "conditional", test: { type: "bool", value: true }, consequent, alternate }] };
        const falsy = { type: "document", children: [{ type: "conditional", test: { type: "bool", value: false }, consequent, alternate }] };
        assert.equal(renderAsAnsi(truthy), "yes");
        assert.equal(renderAsAnsi(falsy), "no");
    });

    test("a conditional with no matching alternate renders nothing", () => {
        const ast = { type: "document", children: [{ type: "conditional", test: { type: "bool", value: false }, consequent: [{ type: "paragraph", children: [{ type: "text", text: "yes" }] }], alternate: null }] };
        assert.equal(renderAsAnsi(ast), "");
    });

    test("renders a loop body once per array item, with itemName bound in a child scope", () => {
        const ast = {
            type: "document",
            model: { items: ["a", "b"] },
            children: [{
                type: "loop",
                itemName: "n",
                iterable: { type: "ident", name: "items" },
                children: [{ type: "paragraph", children: [{ type: "expr", node: { type: "ident", name: "n" } }] }]
            }]
        };
        assert.equal(renderAsAnsi(ast), "a\n\nb");
    });

    test("resolves a computed link target (urlExpr) against state", () => {
        const ast = {
            type: "document",
            model: { doc: { path: "/x" } },
            children: [{ type: "paragraph", children: [{ type: "link", urlExpr: { type: "member", object: { type: "ident", name: "doc" }, property: "path" }, external: false, children: [{ type: "text", text: "go" }] }] }]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;6m\x1b[4mgo\x1b[0m");
    });

    test("renders a canvas cell grid using x/y in scope, with 256-colour fg", () => {
        const ast = {
            type: "document",
            children: [{
                type: "canvas",
                width: 2,
                height: 2,
                char: { type: "str", value: "#" },
                fg: { type: "binary", op: "+", left: { type: "ident", name: "x" }, right: { type: "ident", name: "y" } },
                bg: null
            }]
        };
        const result = renderAsAnsi(ast);
        assert.deepEqual(result.split("\n"), [
            "\x1b[38;5;0m#\x1b[0m\x1b[38;5;1m#\x1b[0m",
            "\x1b[38;5;1m#\x1b[0m\x1b[38;5;2m#\x1b[0m"
        ]);
    });

    test("renders a literal-mode canvas verbatim with @style rectangle overlays", () => {
        const ast = {
            type: "document",
            children: [{
                type: "canvas",
                mode: "literal",
                width: 4,
                height: 2,
                rows: ["####", "#AB#"],
                styles: [
                    { x: 0, y: 0, w: 4, h: 1, fg: 1, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false },
                    { x: 1, y: 1, w: 2, h: 1, fg: null, bg: null, bold: true, italic: false, underline: false, strikethrough: false, reverse: false }
                ]
            }]
        };
        const result = renderAsAnsi(ast);
        assert.deepEqual(result.split("\n"), [
            "\x1b[38;5;1m#\x1b[0m\x1b[38;5;1m#\x1b[0m\x1b[38;5;1m#\x1b[0m\x1b[38;5;1m#\x1b[0m",
            "#\x1b[1mA\x1b[0m\x1b[1mB\x1b[0m#"
        ]);
    });

    test("a canvas fg/bg index passes through raw when no palette is active", () => {
        const ast = {
            type: "document",
            children: [{ type: "canvas", width: 1, height: 1, char: { type: "str", value: "#" }, fg: { type: "num", value: 3 }, bg: null }]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;3m#\x1b[0m");
    });

    test("@use palette switches a later canvas's fg/bg to resolve through the palette's nearest 256-colour match", () => {
        const ast = {
            type: "document",
            children: [
                { type: "palette", name: "custom", colors: { 3: "#FFFFFF" } },
                { type: "usePalette", name: "custom" },
                { type: "canvas", width: 1, height: 1, char: { type: "str", value: "#" }, fg: { type: "num", value: 3 }, bg: null }
            ]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;15m#\x1b[0m");
    });

    test("an index the active palette doesn't define still passes through raw", () => {
        const ast = {
            type: "document",
            children: [
                { type: "palette", name: "custom", colors: { 3: "#FFFFFF" } },
                { type: "usePalette", name: "custom" },
                { type: "canvas", width: 1, height: 1, char: { type: "str", value: "#" }, fg: { type: "num", value: 208 }, bg: null }
            ]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;208m#\x1b[0m");
    });

    test("@use palette default switches back to the default (or its document override)", () => {
        const ast = {
            type: "document",
            children: [
                { type: "palette", name: "custom", colors: { 0: "#FFFFFF" } },
                { type: "usePalette", name: "custom" },
                { type: "usePalette", name: "default" },
                { type: "canvas", width: 1, height: 1, char: { type: "str", value: "#" }, fg: { type: "num", value: 0 }, bg: null }
            ]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;0m#\x1b[0m");
    });

    test("throws when @use palette names an undeclared palette", () => {
        const ast = { type: "document", children: [{ type: "usePalette", name: "nope" }] };
        assert.throws(() => renderAsAnsi(ast), /Unknown palette "nope"/);
    });

    test("a numeric colour tag resolves through the active palette", () => {
        const ast = {
            type: "document",
            children: [
                { type: "palette", name: "custom", colors: { 1: "#FFFFFF" } },
                { type: "usePalette", name: "custom" },
                { type: "paragraph", children: [{ type: "colorFg", color: "1", children: [{ type: "text", text: "hi" }] }] }
            ]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;15mhi\x1b[0m");
    });

    test("a named colour tag is unaffected by the active palette", () => {
        const ast = {
            type: "document",
            children: [
                { type: "palette", name: "custom", colors: { 1: "#FFFFFF" } },
                { type: "usePalette", name: "custom" },
                { type: "paragraph", children: [{ type: "colorFg", color: "red", children: [{ type: "text", text: "hi" }] }] }
            ]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[31mhi\x1b[0m");
    });

    test("a literal canvas's @style fg/bg resolves through the active palette", () => {
        const ast = {
            type: "document",
            children: [
                { type: "palette", name: "custom", colors: { 1: "#FFFFFF" } },
                { type: "usePalette", name: "custom" },
                {
                    type: "canvas",
                    mode: "literal",
                    width: 1,
                    height: 1,
                    rows: ["#"],
                    styles: [{ x: 0, y: 0, w: 1, h: 1, fg: 1, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false }]
                }
            ]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;15m#\x1b[0m");
    });

    test("a handler node renders nothing and does not leave a stray blank section", () => {
        const ast = {
            type: "document",
            children: [
                { type: "paragraph", children: [{ type: "text", text: "one" }] },
                { type: "handler", event: "tick", statements: [] },
                { type: "paragraph", children: [{ type: "text", text: "two" }] }
            ]
        };
        assert.equal(renderAsAnsi(ast), "one\n\ntwo");
    });

    test("a theme declaration and a useTheme node render nothing", () => {
        const ast = {
            type: "document",
            children: [
                { type: "theme", name: "custom", roles: { hr: { fg: 1, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false } } },
                { type: "useTheme", name: "custom" },
                { type: "paragraph", children: [{ type: "text", text: "after" }] }
            ]
        };
        assert.equal(renderAsAnsi(ast), "after");
    });

    test("@use theme switches a later hr to resolve through the theme's hr role", () => {
        const ast = {
            type: "document",
            children: [
                { type: "theme", name: "custom", roles: { hr: { fg: 1, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false } } },
                { type: "useTheme", name: "custom" },
                { type: "hr" }
            ]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;1m---\x1b[0m");
    });

    test("a role the active theme doesn't define falls back to the builtin default theme", () => {
        const ast = {
            type: "document",
            children: [
                { type: "theme", name: "custom", roles: {} },
                { type: "useTheme", name: "custom" },
                { type: "hr" }
            ]
        };
        // default theme's hr role is "fg 8"
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;8m---\x1b[0m");
    });

    test("@use theme default switches back to the default (or its document override)", () => {
        const ast = {
            type: "document",
            children: [
                { type: "theme", name: "default", roles: { hr: { fg: 2, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false } } },
                { type: "theme", name: "custom", roles: {} },
                { type: "useTheme", name: "custom" },
                { type: "useTheme", name: "default" },
                { type: "hr" }
            ]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;2m---\x1b[0m");
    });

    test("throws when @use theme names an undeclared theme", () => {
        const ast = { type: "document", children: [{ type: "useTheme", name: "nope" }] };
        assert.throws(() => renderAsAnsi(ast), /Unknown theme "nope"/);
    });

    test("a theme's fg/bg indices resolve through the active palette", () => {
        const ast = {
            type: "document",
            children: [
                { type: "palette", name: "custom", colors: { 1: "#FFFFFF" } },
                { type: "usePalette", name: "custom" },
                { type: "theme", name: "bright", roles: { hr: { fg: 1, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false } } },
                { type: "useTheme", name: "bright" },
                { type: "hr" }
            ]
        };
        assert.equal(renderAsAnsi(ast), "\x1b[38;5;15m---\x1b[0m");
    });

});
