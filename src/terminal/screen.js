// The only module that touches process.stdin/stdout directly. Everything
// else (layout, viewport math) is pure and testable without a TTY; this is
// the host-side glue that owns raw mode, the alternate screen buffer, key
// decoding, and resize notifications.

import { spawn } from "node:child_process";

const ALT_SCREEN_ON = "\x1b[?1049h";
const ALT_SCREEN_OFF = "\x1b[?1049l";
const CURSOR_HIDE = "\x1b[?25l";
const CURSOR_SHOW = "\x1b[?25h";
const CURSOR_HOME = "\x1b[H";
const CLEAR_SCREEN = "\x1b[2J";

// Matched by exact chunk equality rather than incrementally parsed, since a
// real terminal emits each escape sequence as one 'data' chunk. Good enough
// for arrow/page/tab navigation; would need a proper parser (e.g. for
// bracketed paste or slow/chunked pipes) if input handling grows beyond that.
const KEY_SEQUENCES = new Map([
    ["\x1b[A", "up"],
    ["\x1b[B", "down"],
    ["\x1b[C", "right"],
    ["\x1b[D", "left"],
    ["\x1b[5~", "pageup"],
    ["\x1b[6~", "pagedown"],
    ["\x1b[H", "home"],
    ["\x1b[1~", "home"],
    ["\x1b[F", "end"],
    ["\x1b[4~", "end"],
    ["\x1b[Z", "shift-tab"],
    ["\t", "tab"],
    ["\r", "enter"],
    ["\n", "enter"],
    ["\x7f", "backspace"],
    ["\x08", "backspace"],
    ["\x03", "ctrl-c"],
    ["\x1b", "escape"]
]);

function decodeKey(chunk) {
    return KEY_SEQUENCES.get(chunk) ?? (chunk.length === 1 ? chunk : null);
}

export function createScreen({ input = process.stdin, output = process.stdout } = {}) {
    let active = false;
    const keyListeners = new Set();
    const resizeListeners = new Set();

    function isInteractive() {
        return Boolean(input.isTTY && output.isTTY);
    }

    function size() {
        return {
            columns: output.columns || 80,
            rows: output.rows || 24
        };
    }

    function handleData(chunk) {
        const key = decodeKey(chunk.toString("utf8"));
        if (key) keyListeners.forEach(fn => fn(key));
    }

    function handleResize() {
        const currentSize = size();
        resizeListeners.forEach(fn => fn(currentSize));
    }

    function open() {
        if (active) return;
        active = true;

        output.write(ALT_SCREEN_ON + CURSOR_HIDE + CLEAR_SCREEN);
        if (input.isTTY) input.setRawMode(true);
        input.resume();
        input.setEncoding("utf8");
        input.on("data", handleData);
        output.on("resize", handleResize);
    }

    function close() {
        if (!active) return;
        active = false;

        input.off("data", handleData);
        output.off("resize", handleResize);
        if (input.isTTY) input.setRawMode(false);
        output.write(CURSOR_SHOW + ALT_SCREEN_OFF);
    }

    // `lines` must already be padded/clipped to the current size() — the
    // screen only positions the cursor and writes, it doesn't lay anything out.
    function draw(lines) {
        output.write(CURSOR_HOME + lines.join("\r\n"));
    }

    function onKey(fn) {
        keyListeners.add(fn);
        return () => keyListeners.delete(fn);
    }

    function onResize(fn) {
        resizeListeners.add(fn);
        return () => resizeListeners.delete(fn);
    }

    return { open, close, draw, size, isInteractive, onKey, onResize };
}

// Hands an external link off to whatever the OS considers "the host" for a
// URL (default browser, mail client, etc.) — the platform's own opener, run
// detached so it outlives this process and never touches the alt-screen.
export function openExternalLink(url) {
    const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
    const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
    spawn(command, args, { stdio: "ignore", detached: true }).unref();
}
