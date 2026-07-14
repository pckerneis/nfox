import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
    clampScroll,
    computeScrollbar,
    renderVerticalScrollbar,
    renderHorizontalScrollbar
} from "../../src/terminal/viewport.js";

describe("clampScroll", () => {

    test("keeps offset within [0, contentSize - viewportSize]", () => {
        assert.equal(clampScroll({ contentSize: 100, viewportSize: 20, offset: 50 }), 50);
        assert.equal(clampScroll({ contentSize: 100, viewportSize: 20, offset: -5 }), 0);
        assert.equal(clampScroll({ contentSize: 100, viewportSize: 20, offset: 999 }), 80);
    });

    test("clamps to 0 when content fits in the viewport", () => {
        assert.equal(clampScroll({ contentSize: 10, viewportSize: 20, offset: 5 }), 0);
    });

});

describe("computeScrollbar", () => {

    test("returns null when content fits within the viewport", () => {
        assert.equal(computeScrollbar({ contentSize: 10, viewportSize: 20, offset: 0 }), null);
        assert.equal(computeScrollbar({ contentSize: 20, viewportSize: 20, offset: 0 }), null);
    });

    test("returns null for a zero-size viewport", () => {
        assert.equal(computeScrollbar({ contentSize: 10, viewportSize: 0, offset: 0 }), null);
    });

    test("places the thumb at the top when scrolled to the start", () => {
        const bar = computeScrollbar({ contentSize: 100, viewportSize: 20, offset: 0 });
        assert.equal(bar.thumbStart, 0);
        assert.equal(bar.trackSize, 20);
    });

    test("places the thumb at the bottom when scrolled to the end", () => {
        const bar = computeScrollbar({ contentSize: 100, viewportSize: 20, offset: 80 });
        assert.equal(bar.thumbStart + bar.thumbSize, bar.trackSize);
    });

    test("sizes the thumb proportionally to the visible fraction", () => {
        const bar = computeScrollbar({ contentSize: 200, viewportSize: 20, offset: 0 });
        assert.equal(bar.thumbSize, 2);
    });

    test("never sizes the thumb below 1 even for huge overflow", () => {
        const bar = computeScrollbar({ contentSize: 100000, viewportSize: 10, offset: 0 });
        assert.equal(bar.thumbSize, 1);
    });

    test("clamps an out-of-range offset before computing the thumb", () => {
        const bar = computeScrollbar({ contentSize: 100, viewportSize: 20, offset: 999 });
        assert.equal(bar.offset, 80);
        assert.equal(bar.thumbStart + bar.thumbSize, bar.trackSize);
    });

});

describe("renderVerticalScrollbar", () => {

    test("returns null when there is no scrollbar", () => {
        assert.equal(renderVerticalScrollbar(null), null);
    });

    test("renders a track of thumb/track characters matching thumb position", () => {
        const bar = computeScrollbar({ contentSize: 40, viewportSize: 10, offset: 0 });
        const chars = renderVerticalScrollbar(bar);
        assert.equal(chars.length, 10);
        assert.equal(chars.slice(0, bar.thumbSize).every(c => c === "█"), true);
        assert.equal(chars.slice(bar.thumbSize).every(c => c === "│"), true);
    });

});

describe("renderHorizontalScrollbar", () => {

    test("returns null when there is no scrollbar", () => {
        assert.equal(renderHorizontalScrollbar(null), null);
    });

    test("renders a single string track", () => {
        const bar = computeScrollbar({ contentSize: 40, viewportSize: 10, offset: 0 });
        const line = renderHorizontalScrollbar(bar);
        assert.equal(line.length, 10);
        assert.equal(line.startsWith("━"), true);
    });

});
