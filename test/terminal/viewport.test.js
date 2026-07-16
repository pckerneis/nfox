import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
    clampScroll,
    computeScrollbar,
    renderVerticalScrollbar,
    renderHorizontalScrollbar,
    hitScrollbar,
    offsetForDrag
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

describe("hitScrollbar", () => {

    test("returns null when there is no scrollbar", () => {
        assert.equal(hitScrollbar(null, 0), null);
    });

    test("returns null for a coordinate outside the track", () => {
        const bar = computeScrollbar({ contentSize: 100, viewportSize: 20, offset: 0 });
        assert.equal(hitScrollbar(bar, -1), null);
        assert.equal(hitScrollbar(bar, bar.trackSize), null);
    });

    test("classifies a coordinate on the thumb", () => {
        const bar = computeScrollbar({ contentSize: 100, viewportSize: 20, offset: 40 });
        assert.equal(hitScrollbar(bar, bar.thumbStart), "thumb");
        assert.equal(hitScrollbar(bar, bar.thumbStart + bar.thumbSize - 1), "thumb");
    });

    test("classifies a coordinate before/after the thumb", () => {
        const bar = computeScrollbar({ contentSize: 100, viewportSize: 20, offset: 40 });
        if (bar.thumbStart > 0) assert.equal(hitScrollbar(bar, bar.thumbStart - 1), "before");
        if (bar.thumbStart + bar.thumbSize < bar.trackSize) assert.equal(hitScrollbar(bar, bar.thumbStart + bar.thumbSize), "after");
    });

});

describe("offsetForDrag", () => {

    test("moves the offset proportionally to the drag distance", () => {
        const contentSize = 100, viewportSize = 20;
        const startOffset = 0;
        const dragged = offsetForDrag({ contentSize, viewportSize, startOffset, deltaCells: 4 });
        assert.ok(dragged > startOffset);

        // Round-tripping the same drag distance back should land close to
        // where it started (within rounding of the thumb-size math).
        const back = offsetForDrag({ contentSize, viewportSize, startOffset: dragged, deltaCells: -4 });
        assert.ok(Math.abs(back - startOffset) <= 1);
    });

    test("clamps to the valid offset range", () => {
        const result = offsetForDrag({ contentSize: 100, viewportSize: 20, startOffset: 0, deltaCells: 1000 });
        assert.equal(result, 80);

        const negative = offsetForDrag({ contentSize: 100, viewportSize: 20, startOffset: 80, deltaCells: -1000 });
        assert.equal(negative, 0);
    });

    test("returns 0 when there is no room for the thumb to travel", () => {
        assert.equal(offsetForDrag({ contentSize: 10, viewportSize: 20, startOffset: 0, deltaCells: 5 }), 0);
    });

});
