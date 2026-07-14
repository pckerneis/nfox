import { styles, visibleLength, wrapToLines } from "../ansi.js";
import { renderInlineAnsi } from "./render.js";

const { GRAY, ACCENT, RESET, BOLD, ITALIC } = styles;

// A layout turns a document AST into a flat, screen-agnostic array of lines
// plus block metadata (where each block starts/ends, and — for blocks that
// can overflow horizontally, currently code blocks, including ones nested
// inside a quote — how wide their content actually is). It knows nothing
// about a real terminal: no size queries, no cursor moves, no raw mode. That
// split is what lets scrolling math (viewport.js) and layout be unit-tested
// without a TTY, and lets a future DOM host reuse the same block model
// instead of this line grid.
//
// Every produced line is self-contained w.r.t. ANSI state (its own opening
// codes + trailing RESET), because lines are displayed independently once
// scrolling clips out a window of them — they're never guaranteed to be
// printed as one contiguous block starting from column/row zero.
//
// `blocks` is flat and in document order, depth-first: a quote contributes
// no entry of its own (it has no scrollable content), but each of its
// children — including a nested quote's own children — gets a real entry at
// the point it's encountered, exactly like a top-level block. That's what
// lets Tab-focus and horizontal scroll reach a code block nested inside a
// quote: it's just another entry in the same flat array, with its own
// `viewportWidth` (the width left over after the enclosing quote markers).

function layoutHeading(node, width) {
    const wrapped = wrapToLines(renderInlineAnsi(node.children), width);
    return wrapped.map((line, i) => ({
        text: BOLD + (i === 0 ? "#".repeat(node.level) + " " : "") + line + RESET
    }));
}

function layoutParagraph(node, width) {
    return wrapToLines(renderInlineAnsi(node.children), width).map(text => ({ text }));
}

function layoutHr(width) {
    return [{ text: GRAY + "─".repeat(width) + RESET }];
}

function layoutCodeBlock(node) {
    const rawLines = [
        "```",
        ...node.text.split("\n"),
        "```"
    ];
    const lines = rawLines.map(raw => ({ text: ACCENT + raw + RESET }));
    const contentWidth = Math.max(...rawLines.map(visibleLength));

    return { lines, contentWidth };
}

// Builds the full layout for a given viewport width. Rebuild on resize —
// wrapping and horizontal-overflow depend on width, so there is no cheaper
// incremental update than recomputing this (cheap: it's plain string work,
// no I/O).
export function buildLayout(ast, width) {
    const blocks = [];
    const lines = [];
    const lineBlocks = [];

    // `marker` is the plain (uncolored) "> " run accumulated from enclosing
    // quotes. It's colored once per line here rather than once per quote
    // level, so a nested quote's own RESET can never clear an ancestor
    // quote's styling for the rest of that line.
    function emit(node, innerWidth, marker) {
        if (node.type === "quote") {
            const quoteInnerWidth = Math.max(1, innerWidth - 2);
            const childMarker = marker + "> ";
            node.children.forEach((child, i) => {
                if (i > 0) {
                    lines.push({ text: GRAY + ITALIC + childMarker + RESET });
                    lineBlocks.push(-1);
                }
                emit(child, quoteInnerWidth, childMarker);
            });
            return;
        }

        const coloredMarker = marker ? GRAY + ITALIC + marker + RESET : "";

        if (node.type === "codeBlock") {
            const { lines: codeLines, contentWidth } = layoutCodeBlock(node);
            const scrollable = contentWidth > innerWidth;
            const blockIndex = blocks.length;
            blocks.push({ type: "code", contentWidth, scrollable, viewportWidth: innerWidth });

            codeLines.forEach(line => {
                lines.push({ prefix: coloredMarker, text: line.text });
                lineBlocks.push(blockIndex);
            });
            if (scrollable) {
                lines.push({ text: "", horizontalScrollbarFor: blockIndex, prefix: coloredMarker });
                lineBlocks.push(blockIndex);
            }
            return;
        }

        const plainLines =
            node.type === "heading" ? layoutHeading(node, innerWidth) :
            node.type === "paragraph" ? layoutParagraph(node, innerWidth) :
            node.type === "hr" ? layoutHr(innerWidth) :
            null;

        if (!plainLines)
            throw new Error(`Unknown node type: ${node.type}`);

        const blockIndex = blocks.length;
        blocks.push({ type: "text" });
        plainLines.forEach(line => {
            lines.push({ text: coloredMarker + line.text });
            lineBlocks.push(blockIndex);
        });
    }

    ast.children.forEach((node, i) => {
        if (i > 0) {
            lines.push({ text: "" });
            lineBlocks.push(-1);
        }
        emit(node, width, "");
    });

    return { blocks, lines, lineBlocks, height: lines.length };
}
