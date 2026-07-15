import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PALETTE, collectPalettes, nearestPaletteIndex, normalizePaletteIndex, resolvePaletteIndex } from "../src/palette.js";

describe("normalizePaletteIndex", () => {

    test("passes through an in-range integer", () => {
        assert.equal(normalizePaletteIndex(42), 42);
    });

    test("wraps a value above 255", () => {
        assert.equal(normalizePaletteIndex(256), 0);
        assert.equal(normalizePaletteIndex(300), 44);
    });

    test("wraps a negative value", () => {
        assert.equal(normalizePaletteIndex(-1), 255);
    });

    test("truncates a non-integer", () => {
        assert.equal(normalizePaletteIndex(4.9), 4);
    });

});

describe("nearestPaletteIndex", () => {

    test("maps every DEFAULT_PALETTE hex back to its own index", () => {
        for (const [index, hex] of Object.entries(DEFAULT_PALETTE)) {
            assert.equal(nearestPaletteIndex(hex), Number(index));
        }
    });

    test("maps pure white and black to their standard 256-colour indices", () => {
        assert.equal(nearestPaletteIndex("#FFFFFF"), 15);
        assert.equal(nearestPaletteIndex("#000000"), 0);
    });

    test("is case-insensitive", () => {
        assert.equal(nearestPaletteIndex("#ffffff"), nearestPaletteIndex("#FFFFFF"));
    });

});

describe("resolvePaletteIndex", () => {

    test("passes an index through unchanged when there is no active palette", () => {
        assert.equal(resolvePaletteIndex(208, undefined), 208);
    });

    test("passes an index through unchanged when the palette has no entry for it", () => {
        assert.equal(resolvePaletteIndex(208, { 0: "#123456" }), 208);
    });

    test("resolves an index defined in the palette to its nearest 256-colour equivalent", () => {
        assert.equal(resolvePaletteIndex(0, { 0: "#FFFFFF" }), 15);
    });

    test("normalizes the index before looking it up", () => {
        assert.equal(resolvePaletteIndex(256, { 0: "#FFFFFF" }), 15);
    });

});

describe("collectPalettes", () => {

    test("seeds a fresh registry with the builtin default palette", () => {
        const palettes = collectPalettes([]);
        assert.deepEqual(palettes, { default: DEFAULT_PALETTE });
    });

    test("collects a top-level @palette declaration", () => {
        const palettes = collectPalettes([{ type: "palette", name: "ansi", colors: { 0: "#000000" } }]);
        assert.deepEqual(palettes.ansi, { 0: "#000000" });
    });

    test("an override of \"default\" replaces the builtin table entirely", () => {
        const palettes = collectPalettes([{ type: "palette", name: "default", colors: { 1: "#123456" } }]);
        assert.deepEqual(palettes.default, { 1: "#123456" });
    });

    test("collects a @palette nested inside a quote", () => {
        const palettes = collectPalettes([{
            type: "quote",
            children: [{ type: "palette", name: "nested", colors: { 0: "#111111" } }]
        }]);
        assert.deepEqual(palettes.nested, { 0: "#111111" });
    });

    test("collects a @palette nested inside a conditional's consequent and alternate", () => {
        const palettes = collectPalettes([{
            type: "conditional",
            test: {},
            consequent: [{ type: "palette", name: "yes", colors: { 0: "#111111" } }],
            alternate: [{ type: "palette", name: "no", colors: { 0: "#222222" } }]
        }]);
        assert.deepEqual(palettes.yes, { 0: "#111111" });
        assert.deepEqual(palettes.no, { 0: "#222222" });
    });

    test("does not mutate DEFAULT_PALETTE across calls", () => {
        collectPalettes([{ type: "palette", name: "default", colors: { 1: "#123456" } }]);
        assert.deepEqual(DEFAULT_PALETTE[1], "#AA0000");
    });

});
