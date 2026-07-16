import { normalizePaletteIndex, resolvePaletteIndex } from "./palette.js";

export const styles = {
    GRAY: "\x1b[90m",
    GRAY_BG: "\x1b[100m",
    ACCENT: "\x1b[36m",
    RESET: "\x1b[0m",
    BOLD: "\x1b[1m",
    ITALIC: "\x1b[3m",
    UNDERLINE: "\x1b[4m",
    STRIKETHROUGH: "\x1b[9m",
    REVERSE: "\x1b[7m"
};

const BASE_COLORS = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "white"];

function baseColorIndex(name) {
    const bright = name.startsWith("bright-");
    const idx = BASE_COLORS.indexOf(bright ? name.slice("bright-".length) : name);

    if (idx === -1)
        throw new Error(`Unknown colour "${name}"`);

    return { idx, bright };
}

const RAW_CODE_PATTERN = /^\d+$/;

// Named colours (the 8 ANSI colours, plus their `bright-` variants) or a raw
// 256-palette index — used by the `[fg:name]`/`[fg:n]` (and `[bg:...]`)
// inline tags, so `[bg:208]` reaches the same palette as `@canvas` cells. A
// numeric name is resolved through `palette` (the active `@palette`'s
// {index: hex} map, or undefined) first — a defined entry renders through
// its nearest 256-colour equivalent instead of the raw index.
export function fgColor(name, palette) {
    if (RAW_CODE_PATTERN.test(name))
        return fg256(resolvePaletteIndex(Number(name), palette));

    const { idx, bright } = baseColorIndex(name);
    return `\x1b[${(bright ? 90 : 30) + idx}m`;
}

export function bgColor(name, palette) {
    if (RAW_CODE_PATTERN.test(name))
        return bg256(resolvePaletteIndex(Number(name), palette));

    const { idx, bright } = baseColorIndex(name);
    return `\x1b[${(bright ? 100 : 40) + idx}m`;
}

// 256-colour palette indices — used by `@canvas` cells, whose fg/bg are
// arbitrary numbers rather than colour names.
export function fg256(n) {
    return `\x1b[38;5;${normalizePaletteIndex(n)}m`;
}

export function bg256(n) {
    return `\x1b[48;5;${normalizePaletteIndex(n)}m`;
}

// Turns a style spec ({fg, bg, bold, italic, underline, strikethrough,
// reverse} — the shape both a literal canvas's `@style` rectangles and a
// `@theme` role resolve to) into its opening ANSI escape sequence. `fg`/`bg`
// are raw 256-palette indices, resolved through `palette` first exactly like
// `fgColor`/`bgColor`'s numeric path.
export function styleToAnsi(style, palette) {
    if (!style) return "";

    const { fg, bg, bold, italic, underline, strikethrough, reverse } = style;

    return (fg !== null && fg !== undefined ? fg256(resolvePaletteIndex(fg, palette)) : "")
        + (bg !== null && bg !== undefined ? bg256(resolvePaletteIndex(bg, palette)) : "")
        + (bold ? styles.BOLD : "")
        + (italic ? styles.ITALIC : "")
        + (underline ? styles.UNDERLINE : "")
        + (strikethrough ? styles.STRIKETHROUGH : "")
        + (reverse ? styles.REVERSE : "");
}

const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;

export function visibleLength(text) {
    return text.replace(ANSI_PATTERN, "").length;
}

// The same ANSI-stripping visibleLength does, but returning the stripped
// text itself rather than its length — used wherever a rendered line needs
// to be matched/searched by its visible content (e.g. mouse hit-testing).
export function stripAnsi(text) {
    return text.replace(ANSI_PATTERN, "");
}

// Tracks which ANSI codes are still "open" (emitted since the last RESET) as
// wrapping consumes a word, so a break can be inserted mid-span without
// losing track of what style was active there. A blanket RESET (rather than
// a scoped pop) always clears the whole list — that mirrors how every
// renderInlineAnsi span actually closes itself (its own opening code(s) +
// one plain RESET), so this stays accurate for the un-nested case the codebase
// produces even though it doesn't model a "restore outer style" pop.
function trackActiveCodes(activeCodes, word) {
    for (const code of word.match(ANSI_PATTERN) ?? []) {
        if (code === styles.RESET)
            activeCodes.length = 0;
        else
            activeCodes.push(code);
    }
}

function wrapWordsToLines(text, width, indent) {
    const lines = [];
    const words = text.split(" ");
    let currentLine = " ".repeat(indent);
    const activeCodes = [];

    for (const word of words) {
        if (visibleLength(currentLine + word) > width) {
            lines.push(activeCodes.length ? currentLine.trimEnd() + styles.RESET : currentLine.trimEnd());
            currentLine = " ".repeat(indent) + activeCodes.join("") + word + " ";
        } else {
            currentLine += word + " ";
        }
        trackActiveCodes(activeCodes, word);
    }

    if (currentLine.trim() !== "") {
        lines.push(currentLine.trimEnd());
    }

    return lines;
}

// A rendered `lineBreak` node (Markdown's own hard-break syntax, two-or-more
// trailing spaces) surfaces here as a literal "\n" — each segment it splits
// off is word-wrapped independently, forcing a line break regardless of how
// much room is left on the current line.
export function wrapToLines(text, width, indent = 0) {
    return text.split("\n").flatMap(segment => wrapWordsToLines(segment, width, indent));
}

// Like wrapToLines, but for a code block's raw text: existing lines carry
// meaningful whitespace (indentation, ASCII art alignment), so a line that
// already fits is kept byte-for-byte rather than being torn apart and
// rejoined by wrapToLines' word-split/rejoin — which collapses runs of
// spaces and would happily merge two original lines back into one. Only a
// line that actually overflows falls back to word-wrapping.
export function wrapCodeLines(text, width, indent = 0) {
    return text.split("\n").flatMap(line => {
        const indented = " ".repeat(indent) + line;
        return visibleLength(indented) <= width ? [indented] : wrapToLines(line, width, indent);
    });
}

// Slices `text` to the visible columns [start, start + width), preserving
// every ANSI code found along the way regardless of its column position.
// This keeps a clipped line self-contained (it still carries whatever
// color/style was active going in, and any trailing reset) even though the
// original string was composed to be printed whole rather than sliced.
export function clip(text, start, width) {
    let result = "";
    let visibleCount = 0;
    let lastIndex = 0;

    for (const match of text.matchAll(ANSI_PATTERN)) {
        result += appendVisibleSlice(text.slice(lastIndex, match.index));
        result += match[0];
        lastIndex = match.index + match[0].length;
    }
    result += appendVisibleSlice(text.slice(lastIndex));

    return result;

    function appendVisibleSlice(chunk) {
        let out = "";
        for (const ch of chunk) {
            if (visibleCount >= start && visibleCount < start + width) {
                out += ch;
            }
            visibleCount++;
        }
        return out;
    }
}
