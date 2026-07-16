// Support for "classic" .nfo files: plain CP437 text/ASCII-art with none of
// nfox's markdown-like syntax or widgets. These are read raw and displayed
// byte-for-byte (decoded through the DOS code page) exactly as they'd have
// looked in the era they came from — the only interaction is scrolling the
// viewport, reusing the same scroll/focus machinery a scrollable code block
// already gets from buildLayout (see layout.js), just with a single block
// spanning the whole document instead of one per AST node.
import { decodeCp437 } from "../cp437.js";

// Splits a raw byte buffer into decoded lines. Line endings (bare LF, or
// CRLF) are resolved on the *bytes* before CP437-decoding each line, since
// CR (13) and LF (10) are pure structure here — not characters — even
// though those byte values fall inside CP437's control-code glyph range.
export function decodeClassicNfo(buffer) {
    const lines = [];
    let start = 0;

    for (let i = 0; i < buffer.length; i++) {
        if (buffer[i] === 0x0A) {
            const end = buffer[i - 1] === 0x0D ? i - 1 : i;
            lines.push(decodeCp437(buffer.subarray(start, end)));
            start = i + 1;
        }
    }

    if (start < buffer.length) {
        const end = buffer[buffer.length - 1] === 0x0D ? buffer.length - 1 : buffer.length;
        lines.push(decodeCp437(buffer.subarray(start, end)));
    }

    return lines;
}

// Wraps already-decoded lines into the same shape buildLayout (layout.js)
// produces, so the CLI runtime's render/scroll code needs no branching of
// its own to handle it: one block, no wrapping (ASCII art depends on its
// exact column alignment), scrollable horizontally whenever a line overflows
// the viewport exactly like an overflowing code block would be.
export function buildNfoLayout(lines, width) {
    const contentWidth = lines.reduce((max, line) => Math.max(max, line.length), 0);
    const scrollable = contentWidth > width;
    const block = { contentWidth, scrollable, viewportWidth: width, firstLine: 0, lastLine: Math.max(0, lines.length - 1) };

    return {
        blocks: [block],
        lines: lines.map(text => ({ text })),
        lineBlocks: lines.map(() => 0),
        focusables: scrollable ? [{ type: "scroll", blockIndex: 0 }] : [],
        regions: [], // no widgets in a classic .nfo — nothing for a mouse click to resolve to beyond the whole-block "scroll" focusable above
        height: lines.length
    };
}
