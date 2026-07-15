import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseDocument } from "../src/parse.js";

describe("parseDocument - frontmatter", () => {

    test("attaches an empty model when there is no frontmatter", () => {
        const ast = parseDocument("# Hello");
        assert.deepEqual(ast.model, {});
        assert.equal(ast.title, undefined);
    });

    test("attaches title and model from a frontmatter block", () => {
        const ast = parseDocument([
            "---",
            "title: demo",
            "model:",
            "  count: 1",
            "---",
            "# Hello"
        ].join("\n"));

        assert.equal(ast.title, "demo");
        assert.deepEqual(ast.model, { count: 1 });
        assert.equal(ast.children.length, 1);
        assert.equal(ast.children[0].type, "heading");
    });

});

describe("parseDocument - lists", () => {

    test("parses a simple list", () => {
        const ast = parseDocument("- one\n- two\n- three");
        assert.deepEqual(ast.children[0], {
            type: "list",
            items: [
                { children: [{ type: "text", text: "one" }] },
                { children: [{ type: "text", text: "two" }] },
                { children: [{ type: "text", text: "three" }] }
            ]
        });
    });

    test("supports * as a list marker", () => {
        const ast = parseDocument("* one\n* two");
        assert.equal(ast.children[0].items.length, 2);
    });

    test("joins a hanging-indent continuation line into the same item", () => {
        const ast = parseDocument("- a long item that\n  wraps onto a second line");
        assert.equal(ast.children[0].items.length, 1);
        assert.equal(ast.children[0].items[0].children[0].text, "a long item that wraps onto a second line");
    });

    test("a line ending in two-or-more spaces inserts a lineBreak within a list item", () => {
        const ast = parseDocument("- one  \n  two");
        assert.deepEqual(ast.children[0].items[0].children, [
            { type: "text", text: "one" },
            { type: "lineBreak" },
            { type: "text", text: "two" }
        ]);
    });

    test("parses inline formatting within a list item", () => {
        const ast = parseDocument("- **bold** item");
        assert.deepEqual(ast.children[0].items[0].children[0], {
            type: "strong",
            children: [{ type: "text", text: "bold" }]
        });
    });

    test("a list stops at a following heading", () => {
        const ast = parseDocument("- item\n\n## next");
        assert.equal(ast.children.length, 2);
        assert.equal(ast.children[0].type, "list");
        assert.equal(ast.children[1].type, "heading");
    });

});

describe("parseDocument - tables", () => {

    test("parses a header, alignment row, and body rows", () => {
        const ast = parseDocument(
            "| Name | Value |\n| --- | ---: |\n| rows | 2 |\n| presses | 0 |"
        );
        const table = ast.children[0];
        assert.equal(table.type, "table");
        assert.deepEqual(table.align, [null, "right"]);
        assert.equal(table.header[0].children[0].text, "Name");
        assert.equal(table.header[1].children[0].text, "Value");
        assert.equal(table.rows.length, 2);
        assert.equal(table.rows[0][0].children[0].text, "rows");
        assert.equal(table.rows[1][1].children[0].text, "0");
    });

    test("reads left/center/right alignment markers", () => {
        const ast = parseDocument("| A | B | C |\n| :-- | :-: | --: |\n| 1 | 2 | 3 |");
        assert.deepEqual(ast.children[0].align, ["left", "center", "right"]);
    });

    test("parses an expression inside a table cell", () => {
        const ast = parseDocument("| Metric | Value |\n| --- | --- |\n| rows | {rows * 2} |");
        const cell = ast.children[0].rows[0][1].children[0];
        assert.equal(cell.type, "expr");
        assert.equal(cell.source, "rows * 2");
    });

    test("a lone pipe line with no valid separator row falls back to a paragraph", () => {
        const ast = parseDocument("| not a table");
        assert.equal(ast.children[0].type, "paragraph");
        assert.equal(ast.children[0].children[0].text, "| not a table");
    });

});

describe("parseDocument - colour tags", () => {

    test("parses [fg:color]...[/fg]", () => {
        const ast = parseDocument("[fg:green]hello[/fg]");
        assert.deepEqual(ast.children[0].children[0], {
            type: "colorFg",
            color: "green",
            children: [{ type: "text", text: "hello" }]
        });
    });

    test("parses [bg:color]...[/bg]", () => {
        const ast = parseDocument("[bg:blue]hello[/bg]");
        assert.deepEqual(ast.children[0].children[0], {
            type: "colorBg",
            color: "blue",
            children: [{ type: "text", text: "hello" }]
        });
    });

    test("fg and bg tags compose when nested", () => {
        const ast = parseDocument("[fg:bright-yellow][bg:magenta]both[/bg][/fg]");
        assert.deepEqual(ast.children[0].children[0], {
            type: "colorFg",
            color: "bright-yellow",
            children: [{
                type: "colorBg",
                color: "magenta",
                children: [{ type: "text", text: "both" }]
            }]
        });
    });

    test("throws on an unterminated colour tag", () => {
        assert.throws(() => parseDocument("[fg:red]no closing"), /Missing closing \[\/fg\]/);
    });

});

describe("parseDocument - links", () => {

    test("parses an internal link", () => {
        const ast = parseDocument("[home](/)");
        assert.deepEqual(ast.children[0].children[0], {
            type: "link",
            url: "/",
            external: false,
            children: [{ type: "text", text: "home" }]
        });
    });

    test("parses an external link", () => {
        const ast = parseDocument("[site](https://example.com)");
        const link = ast.children[0].children[0];
        assert.equal(link.external, true);
        assert.equal(link.url, "https://example.com");
    });

    test("a bracketed word with no following (url) is left as plain text", () => {
        const ast = parseDocument("see [source] for details");
        assert.deepEqual(ast.children[0].children, [
            { type: "text", text: "see [source] for details" }
        ]);
    });

    test("a URL that's a single {expr} parses to urlExpr instead of a literal url, and is treated as internal", () => {
        const ast = parseDocument("[{doc.title}]({doc.path})");
        const link = ast.children[0].children[0];
        assert.equal(link.url, undefined);
        assert.deepEqual(link.urlExpr, {
            type: "member",
            object: { type: "ident", name: "doc" },
            property: "path"
        });
        assert.equal(link.external, false);
    });

});

describe("parseDocument - input and action widgets", () => {

    test("parses [input:name]", () => {
        const ast = parseDocument("[input:username]");
        assert.deepEqual(ast.children[0].children[0], { type: "input", name: "username" });
    });

    test("parses [textarea:name]", () => {
        const ast = parseDocument("[textarea:body]");
        assert.deepEqual(ast.children[0].children[0], { type: "textarea", name: "body" });
    });

    test("parses [action:id|label]", () => {
        const ast = parseDocument("[action:demo|press me]");
        assert.deepEqual(ast.children[0].children[0], { type: "action", id: "demo", label: "press me" });
    });

    test("throws when an action tag has no |label", () => {
        assert.throws(() => parseDocument("[action:demo]"), /Missing "\|label"/);
    });

});

describe("parseDocument - expressions", () => {

    test("parses a {expr} into an expr node with its AST", () => {
        const ast = parseDocument("{2 + 2}");
        const node = ast.children[0].children[0];
        assert.equal(node.type, "expr");
        assert.equal(node.source, "2 + 2");
        assert.deepEqual(node.node, { type: "binary", op: "+", left: { type: "num", value: 2 }, right: { type: "num", value: 2 } });
    });

    test("throws with a line reference on an invalid expression", () => {
        assert.throws(() => parseDocument("{1 +}"), /line 1/);
    });

});

describe("parseDocument - conditionals", () => {

    test("parses an @if/@end with no @else", () => {
        const ast = parseDocument("@if rows > 0\nshown\n@end");
        const cond = ast.children[0];
        assert.equal(cond.type, "conditional");
        assert.equal(cond.test.type, "binary");
        assert.equal(cond.consequent[0].type, "paragraph");
        assert.equal(cond.alternate, null);
    });

    test("parses an @if/@else/@end", () => {
        const ast = parseDocument("@if presses > 0\nyes branch\n@else\nno branch\n@end");
        const cond = ast.children[0];
        assert.equal(cond.consequent[0].children[0].text, "yes branch");
        assert.equal(cond.alternate[0].children[0].text, "no branch");
    });

    test("a nested @if's @else/@end does not terminate the outer block early", () => {
        const ast = parseDocument(
            "@if a\n@if b\ninner yes\n@else\ninner no\n@end\nouter tail\n@end"
        );
        const outer = ast.children[0];
        assert.equal(outer.alternate, null);
        assert.equal(outer.consequent.length, 2);
        assert.equal(outer.consequent[0].type, "conditional");
        assert.equal(outer.consequent[1].children[0].text, "outer tail");
    });

    test("throws on an unterminated conditional", () => {
        assert.throws(() => parseDocument("@if a\nno end"), /Unterminated block/);
    });

});

describe("parseDocument - loops", () => {

    test("parses an @for name in expr / @end", () => {
        const ast = parseDocument("@for doc in docs\n[{doc.title}]({doc.path})\n@end");
        const loop = ast.children[0];
        assert.equal(loop.type, "loop");
        assert.equal(loop.itemName, "doc");
        assert.deepEqual(loop.iterable, { type: "ident", name: "docs" });
        assert.equal(loop.children[0].type, "paragraph");
    });

    test("a conditional nested inside a loop body still finds its own @end", () => {
        const ast = parseDocument("@for doc in docs\n@if doc.title\nshown\n@end\n@end");
        const loop = ast.children[0];
        assert.equal(loop.children[0].type, "conditional");
    });

    test("throws on an invalid @for line", () => {
        assert.throws(() => parseDocument("@for docs\nx\n@end"), /Invalid "@for name in expr"/);
    });

    test("throws on an unterminated loop", () => {
        assert.throws(() => parseDocument("@for doc in docs\nno end"), /Unterminated block/);
    });

});

describe("parseDocument - handlers", () => {

    test("parses an @on action:id handler with its statements", () => {
        const ast = parseDocument("@on action:demo\npresses += 1\n@end");
        assert.deepEqual(ast.children[0], {
            type: "handler",
            event: "action:demo",
            statements: [{ type: "assign", name: "presses", op: "+=", expr: { type: "num", value: 1 } }]
        });
    });

    test("parses an empty @on tick handler", () => {
        const ast = parseDocument("@on tick\n@end");
        assert.deepEqual(ast.children[0], { type: "handler", event: "tick", statements: [] });
    });

    test("parses an @on key:<key> handler", () => {
        const ast = parseDocument("@on key:enter\nrows += 1\n@end");
        assert.equal(ast.children[0].event, "key:enter");
    });

    test("a handler contributes no visible block of its own besides itself", () => {
        const ast = parseDocument("paragraph text\n\n@on action:demo\npresses += 1\n@end");
        assert.deepEqual(ast.children.map(c => c.type), ["paragraph", "handler"]);
    });

});

describe("parseDocument - canvas", () => {

    test("parses a @canvas WxH block with char/fg/bg expressions", () => {
        const ast = parseDocument(
            "@canvas 20x4\nchar: (x + y) % 4 == 0 ? \"#\" : \".\"\nfg: floor(x / 4 + frame / 10)\n@end"
        );
        const canvas = ast.children[0];
        assert.equal(canvas.type, "canvas");
        assert.equal(canvas.width, 20);
        assert.equal(canvas.height, 4);
        assert.equal(canvas.char.type, "ternary");
        assert.equal(canvas.fg.type, "call");
        assert.equal(canvas.bg, null);
    });

    test("throws when @canvas is missing a char: line", () => {
        assert.throws(() => parseDocument("@canvas 4x4\nfg: 1\n@end"), /missing a "char:" line/);
    });

    test("throws on an unrecognized line inside @canvas", () => {
        assert.throws(() => parseDocument("@canvas 4x4\nchar: \".\"\nbogus: 1\n@end"), /Unexpected line in @canvas/);
    });

});

describe("parseDocument - canvas literal mode", () => {

    test("parses a literal-mode canvas's rows verbatim, padded to width", () => {
        const ast = parseDocument("@canvas 10x2 mode=literal\n#####\n#DEMO#\n@end");
        const canvas = ast.children[0];
        assert.equal(canvas.type, "canvas");
        assert.equal(canvas.mode, "literal");
        assert.equal(canvas.width, 10);
        assert.equal(canvas.height, 2);
        assert.deepEqual(canvas.rows, ["#####     ", "#DEMO#    "]);
        assert.deepEqual(canvas.styles, []);
    });

    test("parses a trailing @style sub-block into rectangle overlays", () => {
        const ast = parseDocument([
            "@canvas 10x2 mode=literal",
            "##########",
            "#  DEMO  #",
            "@style",
            "0,0,10,1: fg=1",
            "2,1,6,1: fg=3 bold",
            "@end",
            "@end"
        ].join("\n"));
        const canvas = ast.children[0];
        assert.deepEqual(canvas.rows, ["##########", "#  DEMO  #"]);
        assert.deepEqual(canvas.styles, [
            { x: 0, y: 0, w: 10, h: 1, fg: 1, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false },
            { x: 2, y: 1, w: 6, h: 1, fg: 3, bg: null, bold: true, italic: false, underline: false, strikethrough: false, reverse: false }
        ]);
    });

    test("throws on an unrecognized line inside @style", () => {
        assert.throws(
            () => parseDocument("@canvas 4x1 mode=literal\n####\n@style\nbogus\n@end\n@end"),
            /Unexpected line in @style block/
        );
    });

    test("throws on an unknown format modifier", () => {
        assert.throws(
            () => parseDocument("@canvas 4x1 mode=literal\n####\n@style\n0,0,4,1: sparkle\n@end\n@end"),
            /Unknown format modifier "sparkle"/
        );
    });

    test("throws when the literal grid has more rows than the declared height", () => {
        assert.throws(
            () => parseDocument("@canvas 4x1 mode=literal\n####\n####\n@end"),
            /more rows than its declared height/
        );
    });

    test("throws on an unknown @canvas mode", () => {
        assert.throws(() => parseDocument("@canvas 4x1 mode=bogus\n####\n@end"), /Unknown @canvas mode "bogus"/);
    });

});

describe("parseDocument - palette", () => {

    test("parses a @palette block into a name and an {index: hex} colour map", () => {
        const ast = parseDocument("@palette ansi\n0 = #000000\n1 = #AA0000\n15 = #FFFFFF\n@end");
        assert.deepEqual(ast.children[0], {
            type: "palette",
            name: "ansi",
            colors: { 0: "#000000", 1: "#AA0000", 15: "#FFFFFF" }
        });
    });

    test("uppercases hex colours", () => {
        const ast = parseDocument("@palette lower\n0 = #a1b2c3\n@end");
        assert.equal(ast.children[0].colors[0], "#A1B2C3");
    });

    test("skips blank lines inside a @palette block", () => {
        const ast = parseDocument("@palette gap\n0 = #000000\n\n1 = #AA0000\n@end");
        assert.deepEqual(ast.children[0].colors, { 0: "#000000", 1: "#AA0000" });
    });

    test("throws on an unrecognized line inside @palette", () => {
        assert.throws(() => parseDocument("@palette bad\nbogus\n@end"), /Unexpected line in @palette block/);
    });

    test("throws on a palette index out of range", () => {
        assert.throws(() => parseDocument("@palette bad\n256 = #000000\n@end"), /Palette index out of range/);
    });

    test("throws on a malformed hex colour", () => {
        assert.throws(() => parseDocument("@palette bad\n0 = red\n@end"), /Unexpected line in @palette block/);
    });

});

describe("parseDocument - use palette", () => {

    test("parses @use palette <name>", () => {
        const ast = parseDocument("@use palette ansi");
        assert.deepEqual(ast.children[0], { type: "usePalette", name: "ansi" });
    });

    test("parses @use palette default", () => {
        const ast = parseDocument("@use palette default");
        assert.deepEqual(ast.children[0], { type: "usePalette", name: "default" });
    });

});

const NONE_STYLE = { fg: null, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false };

describe("parseDocument - theme", () => {

    test("parses a @theme block into a name and a {role: style} map", () => {
        const ast = parseDocument("@theme foo\nbutton = fg 15 bg 4\nlink = fg 11 underline\n@end");
        assert.deepEqual(ast.children[0], {
            type: "theme",
            name: "foo",
            roles: {
                button: { ...NONE_STYLE, fg: 15, bg: 4 },
                link: { ...NONE_STYLE, fg: 11, underline: true }
            }
        });
    });

    test("parses \"none\" as a fully unstyled spec", () => {
        const ast = parseDocument("@theme foo\ntext = none\n@end");
        assert.deepEqual(ast.children[0].roles.text, NONE_STYLE);
    });

    test("parses multiple style flags on one role", () => {
        const ast = parseDocument("@theme foo\nquote = fg 8 italic bold\n@end");
        assert.deepEqual(ast.children[0].roles.quote, { ...NONE_STYLE, fg: 8, italic: true, bold: true });
    });

    test("skips blank lines inside a @theme block", () => {
        const ast = parseDocument("@theme foo\ntext = fg 7\n\nheading = bold\n@end");
        assert.deepEqual(Object.keys(ast.children[0].roles), ["text", "heading"]);
    });

    test("allows a hyphenated role name", () => {
        const ast = parseDocument("@theme foo\nbutton-focus = fg 0 bg 11\n@end");
        assert.deepEqual(ast.children[0].roles["button-focus"], { ...NONE_STYLE, fg: 0, bg: 11 });
    });

    test("throws on an unrecognized line inside @theme", () => {
        assert.throws(() => parseDocument("@theme bad\nbogus\n@end"), /Unexpected line in @theme block/);
    });

    test("throws on an unknown style token", () => {
        assert.throws(() => parseDocument("@theme bad\ntext = sparkly\n@end"), /Unknown theme style token "sparkly"/);
    });

    test("throws when fg/bg is missing its colour index", () => {
        assert.throws(() => parseDocument("@theme bad\ntext = fg\n@end"), /Expected a colour index after "fg"/);
    });

    test("throws on a theme colour index out of range", () => {
        assert.throws(() => parseDocument("@theme bad\ntext = fg 256\n@end"), /Theme colour index out of range/);
    });

});

describe("parseDocument - use theme", () => {

    test("parses @use theme <name>", () => {
        const ast = parseDocument("@use theme foo");
        assert.deepEqual(ast.children[0], { type: "useTheme", name: "foo" });
    });

    test("parses @use theme default", () => {
        const ast = parseDocument("@use theme default");
        assert.deepEqual(ast.children[0], { type: "useTheme", name: "default" });
    });

});
