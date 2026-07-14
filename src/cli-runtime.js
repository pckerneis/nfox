import { readFileSync } from "node:fs";
import { parseDocument } from "./parse.js";
import { styles, visibleLength, clip } from "./ansi.js";
import { renderAsAnsi } from "./terminal/render.js";
import { buildLayout } from "./terminal/layout.js";
import { createScreen } from "./terminal/screen.js";
import {
    clampScroll,
    computeScrollbar,
    renderVerticalScrollbar,
    renderHorizontalScrollbar
} from "./terminal/viewport.js";

const HORIZONTAL_SCROLL_STEP = 4;

// Wires the pure pieces (layout, viewport math) to a real terminal: owns
// scroll state, the key/resize event loop, and drawing a frame. `screen` is
// injectable so this can be driven by a fake in tests without a real TTY.
export function runCli(filePath, { screen = createScreen() } = {}) {
    const source = readFileSync(filePath, "utf8");
    const ast = parseDocument(source);

    if (!screen.isInteractive()) {
        // No TTY to scroll around in (piped output, CI, etc.) — fall back to
        // printing the whole document once, same as the static renderers.
        process.stdout.write(renderAsAnsi(ast, { width: 80 }) + "\n");
        return;
    }

    let layout = null;
    let scrollY = 0;
    const scrollX = {}; // blockIndex -> horizontal offset, for overflowing code blocks
    let focusPos = 0; // index into scrollableBlockIndices(), cycled by Tab

    function availableWidth(columns) {
        return Math.max(1, columns - 1); // 1 column reserved for the vertical scrollbar gutter
    }

    function scrollableBlockIndices() {
        return layout.blocks.reduce((indices, block, i) => {
            if (block.scrollable) indices.push(i);
            return indices;
        }, []);
    }

    function clampHorizontalState(width) {
        layout.blocks.forEach((block, i) => {
            if (block.scrollable) {
                scrollX[i] = clampScroll({ contentSize: block.contentWidth, viewportSize: width, offset: scrollX[i] || 0 });
            }
        });
    }

    function ensureLayout() {
        const width = availableWidth(screen.size().columns);
        if (!layout || layout.builtForWidth !== width) {
            layout = buildLayout(ast, width);
            layout.builtForWidth = width;
            clampHorizontalState(width);
        }
        return width;
    }

    function renderCodeScrollbarLine(blockIndex, width) {
        const block = layout.blocks[blockIndex];
        const bar = computeScrollbar({ contentSize: block.contentWidth, viewportSize: width, offset: scrollX[blockIndex] || 0 });
        return styles.GRAY + (renderHorizontalScrollbar(bar) || "") + styles.RESET;
    }

    function renderLine(lineIndex, width) {
        const line = layout.lines[lineIndex];
        if (!line) return "";

        if (line.horizontalScrollbarFor !== undefined) {
            return renderCodeScrollbarLine(line.horizontalScrollbarFor, width);
        }

        const block = layout.blocks[layout.lineBlocks[lineIndex]];
        const blockIndex = layout.lineBlocks[lineIndex];
        return block && block.scrollable
            ? clip(line.text, scrollX[blockIndex] || 0, width)
            : line.text;
    }

    function render() {
        const width = ensureLayout();
        const { rows } = screen.size();

        scrollY = clampScroll({ contentSize: layout.height, viewportSize: rows, offset: scrollY });
        const verticalBar = computeScrollbar({ contentSize: layout.height, viewportSize: rows, offset: scrollY });
        const verticalThumb = renderVerticalScrollbar(verticalBar);

        const outputLines = [];
        for (let row = 0; row < rows; row++) {
            const text = renderLine(scrollY + row, width);
            const padding = " ".repeat(Math.max(0, width - visibleLength(text)));
            const gutter = verticalThumb ? verticalThumb[row] : " ";
            outputLines.push(text + padding + gutter);
        }

        screen.draw(outputLines);
    }

    function focusedBlockIndex() {
        const indices = scrollableBlockIndices();
        return indices.length ? indices[focusPos % indices.length] : null;
    }

    function cycleFocus(direction) {
        const indices = scrollableBlockIndices();
        if (indices.length) focusPos = (focusPos + direction + indices.length) % indices.length;
    }

    function scrollHorizontal(delta) {
        const blockIndex = focusedBlockIndex();
        if (blockIndex === null) return;

        const width = ensureLayout();
        const block = layout.blocks[blockIndex];
        scrollX[blockIndex] = clampScroll({
            contentSize: block.contentWidth,
            viewportSize: width,
            offset: (scrollX[blockIndex] || 0) + delta
        });
    }

    function shutdown() {
        screen.close();
        process.exit(0);
    }

    screen.onKey(key => {
        const { rows } = screen.size();
        switch (key) {
            case "up": scrollY -= 1; break;
            case "down": scrollY += 1; break;
            case "pageup": scrollY -= rows; break;
            case "pagedown": scrollY += rows; break;
            case "home": scrollY = 0; break;
            case "end": scrollY = layout ? layout.height : 0; break;
            case "left": scrollHorizontal(-HORIZONTAL_SCROLL_STEP); break;
            case "right": scrollHorizontal(HORIZONTAL_SCROLL_STEP); break;
            case "tab": cycleFocus(1); break;
            case "shift-tab": cycleFocus(-1); break;
            case "q":
            case "ctrl-c":
            case "escape":
                shutdown();
                return;
            default:
                return;
        }
        render();
    });

    screen.onResize(() => {
        layout = null;
        render();
    });

    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);

    screen.open();
    render();
}

const invokedDirectly = process.argv[1] && import.meta.url === `file://${process.argv[1]}`;

if (invokedDirectly) {
    const filePath = process.argv[2];
    if (!filePath) {
        console.error("Usage: node src/cli-runtime.js <file.md>");
        process.exit(1);
    }
    runCli(filePath);
}
