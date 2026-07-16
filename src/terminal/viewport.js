// Pure scroll math, shared between the vertical (whole-document) scrollbar
// and the horizontal (per-code-block) scrollbar. No terminal/DOM knowledge
// lives here — it just turns { content size, viewport size, offset } into
// a clamped offset and a thumb position, so it's usable from either host
// and testable without a real screen.

export function clampScroll({ contentSize, viewportSize, offset }) {
    const maxOffset = Math.max(0, contentSize - viewportSize);
    return Math.max(0, Math.min(offset, maxOffset));
}

// Returns null when the content fits entirely within the viewport — callers
// use that to decide whether to draw a scrollbar at all.
export function computeScrollbar({ contentSize, viewportSize, offset }) {
    if (contentSize <= viewportSize || viewportSize <= 0) {
        return null;
    }

    const maxOffset = contentSize - viewportSize;
    const clampedOffset = clampScroll({ contentSize, viewportSize, offset });
    const thumbSize = Math.max(1, Math.round((viewportSize / contentSize) * viewportSize));
    const travel = viewportSize - thumbSize;
    const thumbStart = maxOffset === 0 ? 0 : Math.round((clampedOffset / maxOffset) * travel);

    return { thumbStart, thumbSize, trackSize: viewportSize, offset: clampedOffset };
}

// Classifies a track-relative coordinate (0-based cell along the track,
// e.g. a clicked row for the vertical bar or column for a horizontal one)
// against a computed scrollbar's thumb — the three-way split a mousedown
// handler needs to decide "start dragging the thumb" vs "page toward the
// click". Returns null when there's nothing to hit (no scrollbar, or the
// coordinate falls outside the track entirely).
export function hitScrollbar(bar, coord) {
    if (!bar || coord < 0 || coord >= bar.trackSize) return null;
    if (coord < bar.thumbStart) return "before";
    if (coord >= bar.thumbStart + bar.thumbSize) return "after";
    return "thumb";
}

// Inverse of computeScrollbar's thumbStart math: given how many track cells
// the mouse has moved since a thumb-drag began (deltaCells, track space,
// same sign as the drag direction) and the offset the drag started from,
// returns the new (clamped) content offset. Mouse movement maps 1:1 to
// thumb movement, so a `travel`-cell drag covers `maxOffset` content units —
// the same ratio computeScrollbar uses to place the thumb in the first place,
// just solved for offset instead of thumbStart.
export function offsetForDrag({ contentSize, viewportSize, startOffset, deltaCells }) {
    const maxOffset = Math.max(0, contentSize - viewportSize);
    const thumbSize = Math.max(1, Math.round((viewportSize / contentSize) * viewportSize));
    const travel = viewportSize - thumbSize;

    if (travel <= 0) return 0;

    return clampScroll({ contentSize, viewportSize, offset: startOffset + (deltaCells * maxOffset) / travel });
}

export function renderScrollbarTrack(scrollbar, { thumbChar, trackChar }) {
    const chars = new Array(scrollbar.trackSize).fill(trackChar);

    for (let i = scrollbar.thumbStart; i < scrollbar.thumbStart + scrollbar.thumbSize; i++) {
        chars[i] = thumbChar;
    }

    return chars;
}

export function renderVerticalScrollbar(scrollbar, chars = { thumbChar: "█", trackChar: "│" }) {
    return scrollbar ? renderScrollbarTrack(scrollbar, chars) : null;
}

export function renderHorizontalScrollbar(scrollbar, chars = { thumbChar: "━", trackChar: "─" }) {
    return scrollbar ? renderScrollbarTrack(scrollbar, chars).join("") : null;
}
