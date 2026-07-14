import { styles, visibleLength, wrapToLines } from "../ansi.js";
import { renderInlineAnsi } from "./render.js";

const { GRAY, ACCENT, RESET, BOLD, ITALIC } = styles;

// A layout turns a document AST into a flat, screen-agnostic array of lines
// plus block metadata (where each block starts/ends, and — for blocks that
// can overflow horizontally, currently only code blocks — how wide their
// content actually is). It knows nothing about a real terminal: no size
// queries, no cursor moves, no raw mode. That split is what lets scrolling
// math (viewport.js) and layout be unit-tested without a TTY, and lets a
// future DOM host reuse the same block model instead of this line grid.
//
// Every produced line is self-contained w.r.t. ANSI state (its own opening
// codes + trailing RESET), because lines are displayed independently once
// scrolling clips out a window of them — they're never guaranteed to be
// printed as one contiguous block starting from column/row zero.

function layoutHeading(node, width) {
    const wrapped = wrapToLines(renderInlineAnsi(node.children), width);
    return wrapped.map((line, i) => ({
        text: BOLD + (i === 0 ? "#".repeat(node.level) + " " : "") + line + RESET
    }));
}

function layoutParagraph(node, width) {
    return wrapToLines(renderInlineAnsi(node.children), width).map(text => ({ text }));
}

function layoutQuote(node, width) {
    const wrapped = wrapToLines(renderInlineAnsi(node.children), Math.max(1, width - 2));
    return wrapped.map(line => ({ text: GRAY + ITALIC + "> " + line + RESET }));
}

function layoutHr(width) {
    return [{ text: GRAY + "─".repeat(width) + RESET }];
}

function layoutCodeBlock(node) {
    const fence = { text: ACCENT + "```" + RESET, raw: "```" };
    const rawLines = [
        "```",
        ...node.text.split("\n"),
        "```"
    ];
    const lines = rawLines.map(raw => raw === "```"
        ? fence
        : { text: ACCENT + raw + RESET, raw });

    const contentWidth = Math.max(...rawLines.map(visibleLength));

    return { lines, contentWidth };
}

const HORIZONTAL_SCROLLBAR_PLACEHOLDER = Symbol("horizontalScrollbar");

function layoutBlock(node, width) {
    switch (node.type) {
        case "heading":
            return { type: "text", lines: layoutHeading(node, width) };
        case "paragraph":
            return { type: "text", lines: layoutParagraph(node, width) };
        case "quote":
            return { type: "text", lines: layoutQuote(node, width) };
        case "hr":
            return { type: "text", lines: layoutHr(width) };
        case "codeBlock": {
            const { lines, contentWidth } = layoutCodeBlock(node);
            const scrollable = contentWidth > width;
            return {
                type: "code",
                contentWidth,
                scrollable,
                lines: scrollable ? [...lines, HORIZONTAL_SCROLLBAR_PLACEHOLDER] : lines
            };
        }
        default:
            throw new Error(`Unknown node type: ${node.type}`);
    }
}

// Builds the full layout for a given viewport width. Rebuild on resize —
// wrapping and horizontal-overflow depend on width, so there is no cheaper
// incremental update than recomputing this (cheap: it's plain string work,
// no I/O).
export function buildLayout(ast, width) {
    const blocks = ast.children.map(node => layoutBlock(node, width));

    const lines = [];
    const lineBlocks = [];

    blocks.forEach((block, blockIndex) => {
        if (blockIndex > 0) {
            lines.push({ text: "" });
            lineBlocks.push(-1);
        }

        block.lines.forEach(line => {
            lines.push(line === HORIZONTAL_SCROLLBAR_PLACEHOLDER ? { text: "", horizontalScrollbarFor: blockIndex } : line);
            lineBlocks.push(blockIndex);
        });
    });

    return { blocks, lines, lineBlocks, height: lines.length };
}
