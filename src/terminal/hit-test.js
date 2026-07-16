import { visibleLength } from "../ansi.js";
import { computeScrollbar, hitScrollbar } from "./viewport.js";

// Resolves a mouse click/drag to whatever it landed on: the vertical
// scrollbar gutter, a block's horizontal scrollbar, a specific
// link/action/input/textarea (via `layout.regions`, see layout.js), the
// whole-block "scroll" focusable Tab already reaches for an overflowing
// code/table block with nothing more specific under the click, or nothing
// at all (plain prose/background). Pure: no terminal/IO knowledge, just the
// same layout + scroll state the renderer already has, so it's usable from
// a real mouse handler or a test without either owning a TTY.
//
// `row`/`col` are 0-based, already relative to the visible viewport (row 0
// is the frame's top line, col 0 its left edge) — the same space `render()`
// draws into. `col === width` is the reserved vertical-scrollbar column.
export function hitTest(layout, { scrollY, scrollX = {}, rows, width, row, col }, state = {}) {
    if (row < 0 || row >= rows || col < 0 || col > width) return null;

    if (col === width) {
        const bar = computeScrollbar({ contentSize: layout.height, viewportSize: rows, offset: scrollY });
        const part = hitScrollbar(bar, row);
        return part ? { kind: "vscrollbar", part } : null;
    }

    const lineIndex = scrollY + row;
    const line = layout.lines[lineIndex];
    if (!line) return null;

    const blockIndex = layout.lineBlocks[lineIndex];
    if (blockIndex < 0) return null; // a separator line between siblings — never interactive

    const block = layout.blocks[blockIndex];
    const prefixWidth = visibleLength(line.prefix || "");

    if (line.horizontalScrollbarFor !== undefined) {
        const bar = computeScrollbar({ contentSize: block.contentWidth, viewportSize: block.viewportWidth, offset: scrollX[blockIndex] || 0 });
        const part = hitScrollbar(bar, col - prefixWidth);
        return part ? { kind: "hscrollbar", blockIndex, part } : null;
    }

    // `layout.regions`' columns are in "content space" — the same
    // pre-horizontal-scroll space `line.text` itself is in (see
    // findHitRegions in layout.js) — so a scrollable block's current
    // scrollX has to be added back in to translate a screen column into it;
    // a non-scrollable block's content space *is* the screen column.
    const contentCol = col - prefixWidth + (block.scrollable ? (scrollX[blockIndex] || 0) : 0);

    const region = layout.regions.find(r => r.lineIndex === lineIndex && contentCol >= r.startCol && contentCol < r.endCol);
    if (region) {
        const entry = layout.focusables[region.focusableIndex];
        const caretOffset = entry.type === "input" || entry.type === "textarea"
            ? fieldCaretOffset(entry, region, contentCol, state)
            : undefined;
        return { kind: "focusable", focusableIndex: region.focusableIndex, caretOffset };
    }

    if (block.scrollable) {
        const focusableIndex = layout.focusables.findIndex(f => f.type === "scroll" && f.blockIndex === blockIndex);
        if (focusableIndex !== -1) return { kind: "scroll", focusableIndex, blockIndex };
    }

    return null;
}

// A field region spans "[" + padded value + "]" (see fieldNeedles in
// layout.js); `region.startCol + 1` is where the value itself starts, and
// clamping against the *real* value length (not the region's padded width)
// keeps a click past the last character landing at the end rather than
// somewhere inside the trailing padding. For a textarea, `region.part` is
// the 0-based raw ("\n"-split) line the click landed on, so the offsets of
// every earlier raw line are folded in first to get back to a single flat
// offset into the whole value — the same flat-offset space cli-runtime's
// `cursorPos` already uses.
function fieldCaretOffset(entry, region, contentCol, state) {
    const raw = String(state[entry.name] ?? "");
    const rawLines = raw.split("\n");
    const part = region.part ?? 0;
    const lineStart = rawLines.slice(0, part).reduce((sum, l) => sum + l.length + 1, 0);
    const withinLine = Math.max(0, Math.min(rawLines[part].length, contentCol - region.startCol - 1));
    return lineStart + withinLine;
}
