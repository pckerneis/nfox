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
