export const styles = {
    GRAY: "\x1b[90m",
    ACCENT: "\x1b[36m",
    RESET: "\x1b[0m",
    BOLD: "\x1b[1m",
    ITALIC: "\x1b[3m"
};

const ANSI_PATTERN = /\x1b\[[0-9;]*m/g;

export function visibleLength(text) {
    return text.replace(ANSI_PATTERN, "").length;
}

export function wrapToLines(text, width, indent = 0) {
    const lines = [];
    const words = text.split(" ");
    let currentLine = " ".repeat(indent);

    for (const word of words) {
        if (visibleLength(currentLine + word) > width) {
            lines.push(currentLine.trimEnd());
            currentLine = " ".repeat(indent) + word + " ";
        } else {
            currentLine += word + " ";
        }
    }

    if (currentLine.trim() !== "") {
        lines.push(currentLine.trimEnd());
    }

    return lines;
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
