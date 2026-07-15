import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { decodeCp437 } from "../src/cp437.js";

describe("decodeCp437", () => {

    test("maps ASCII bytes to themselves", () => {
        assert.equal(decodeCp437(Buffer.from("Hello, world!", "latin1")), "Hello, world!");
    });

    test("maps extended (high) bytes to their CP437 accented/box-drawing glyphs", () => {
        assert.equal(decodeCp437(Buffer.from([0x80, 0x81, 0xB3])), "Çü│");
        assert.equal(decodeCp437(Buffer.from([0xDB])), "█");
    });

    test("maps low control-range bytes to their OEM display glyphs rather than control codes", () => {
        assert.equal(decodeCp437(Buffer.from([0x01])), "☺");
        assert.equal(decodeCp437(Buffer.from([0x03])), "♥");
        assert.equal(decodeCp437(Buffer.from([0x1a])), "→");
        assert.equal(decodeCp437(Buffer.from([0x1b])), "←");
    });

    test("maps byte 127 to the house glyph, not DEL", () => {
        assert.equal(decodeCp437(Buffer.from([0x7f])), "⌂");
    });

});
