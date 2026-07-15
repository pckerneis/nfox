import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { decodeClassicNfo, buildNfoLayout } from "../../src/terminal/nfo.js";

describe("decodeClassicNfo", () => {

    test("splits on CRLF line endings and CP437-decodes each line", () => {
        const buffer = Buffer.concat([
            Buffer.from("Release Info", "latin1"),
            Buffer.from([0x0D, 0x0A]),
            Buffer.from([0x80, 0xDB, 0x0D, 0x0A]),
            Buffer.from("done", "latin1")
        ]);

        assert.deepEqual(decodeClassicNfo(buffer), ["Release Info", "Ç█", "done"]);
    });

    test("splits on bare LF line endings too", () => {
        const buffer = Buffer.from("one\ntwo\nthree", "latin1");
        assert.deepEqual(decodeClassicNfo(buffer), ["one", "two", "three"]);
    });

    test("does not emit a trailing empty line for a file ending in a newline", () => {
        const buffer = Buffer.from("one\ntwo\r\n", "latin1");
        assert.deepEqual(decodeClassicNfo(buffer), ["one", "two"]);
    });

    test("does not treat CR/LF byte values as CP437 glyphs", () => {
        // bytes 10 and 13 fall inside CP437's control-glyph range (◙ and ♪)
        // but must be consumed as line structure, never rendered as text.
        const buffer = Buffer.from([0x41, 0x0D, 0x0A, 0x42]); // "A\r\nB"
        assert.deepEqual(decodeClassicNfo(buffer), ["A", "B"]);
    });

    test("an empty buffer decodes to no lines", () => {
        assert.deepEqual(decodeClassicNfo(Buffer.alloc(0)), []);
    });

});

describe("buildNfoLayout", () => {

    test("produces one line per input line, in a single non-scrollable block when everything fits", () => {
        const layout = buildNfoLayout(["short", "lines"], 80);

        assert.deepEqual(layout.lines, [{ text: "short" }, { text: "lines" }]);
        assert.deepEqual(layout.lineBlocks, [0, 0]);
        assert.equal(layout.height, 2);
        assert.equal(layout.blocks[0].scrollable, false);
        assert.deepEqual(layout.focusables, []);
    });

    test("marks the block scrollable, with a scroll focusable, when a line overflows the viewport", () => {
        const layout = buildNfoLayout(["x".repeat(100)], 80);

        assert.equal(layout.blocks[0].scrollable, true);
        assert.equal(layout.blocks[0].contentWidth, 100);
        assert.equal(layout.blocks[0].viewportWidth, 80);
        assert.deepEqual(layout.focusables, [{ type: "scroll", blockIndex: 0 }]);
    });

    test("does not wrap long lines — they stay intact for the caller's own horizontal scrolling", () => {
        const longLine = "x".repeat(200);
        const layout = buildNfoLayout([longLine], 80);

        assert.equal(layout.lines.length, 1);
        assert.equal(layout.lines[0].text, longLine);
    });

    test("firstLine/lastLine span the whole document, matching a single flat block", () => {
        const layout = buildNfoLayout(["a", "b", "c"], 80);
        assert.equal(layout.blocks[0].firstLine, 0);
        assert.equal(layout.blocks[0].lastLine, 2);
    });

    test("handles an empty document without throwing", () => {
        const layout = buildNfoLayout([], 80);
        assert.equal(layout.height, 0);
        assert.equal(layout.blocks[0].lastLine, 0);
        assert.equal(layout.blocks[0].scrollable, false);
    });

});
