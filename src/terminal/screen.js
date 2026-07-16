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
// Mode 1002 reports button press/release and motion-while-a-button-is-held
// (everything a click/drag UI needs, without the constant motion spam of
// 1003's report-every-move mode); 1006 switches coordinates to the SGR
// encoding, which — unlike the legacy X10 one — never runs out of range and
// unambiguously reports release (as a trailing 'm' rather than an
// unspecified-button 'M').
const MOUSE_ON = "\x1b[?1002h\x1b[?1006h";
const MOUSE_OFF = "\x1b[?1006l\x1b[?1002l";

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

// SGR mouse reports (mode 1006): ESC [ < Cb ; Cx ; Cy (M|m). Cb packs the
// button/event into a handful of bits (see below); Cx/Cy are 1-based
// terminal columns/rows, converted here to the 0-based coordinates the rest
// of the renderer (layout lines, screen columns) already uses. Matched as a
// whole chunk, same "good enough" assumption decodeKey makes above — a real
// terminal emits one report per data event.
const MOUSE_PATTERN = /^\x1b\[<(\d+);(\d+);(\d+)([mM])$/;
const MOUSE_BUTTONS = ["left", "middle", "right"];

export function decodeMouse(chunk) {
    const match = MOUSE_PATTERN.exec(chunk);
    if (!match) return null;

    const cb = Number(match[1]);
    const x = Number(match[2]) - 1;
    const y = Number(match[3]) - 1;
    const released = match[4] === "m";

    // Bit 6 (64) marks a wheel event, in which case the low 2 bits pick the
    // direction instead of a button number; bit 5 (32) marks motion (drag)
    // reported while a button is held, from mode 1002.
    if (cb & 64) return { x, y, button: (cb & 3) === 0 ? "wheel-up" : "wheel-down", action: "wheel" };

    const button = MOUSE_BUTTONS[cb & 3] ?? "left";
    if (cb & 32) return { x, y, button, action: "drag" };
    return { x, y, button, action: released ? "up" : "down" };
}

export function createScreen({ input = process.stdin, output = process.stdout } = {}) {
    let active = false;
    const keyListeners = new Set();
    const mouseListeners = new Set();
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

    function handleData(rawChunk) {
        const chunk = rawChunk.toString("utf8");

        const mouseEvent = decodeMouse(chunk);
        if (mouseEvent) {
            mouseListeners.forEach(fn => fn(mouseEvent));
            return;
        }

        const key = decodeKey(chunk);
        if (key) keyListeners.forEach(fn => fn(key));
    }

    function handleResize() {
        const currentSize = size();
        resizeListeners.forEach(fn => fn(currentSize));
    }

    function open() {
        if (active) return;
        active = true;

        output.write(ALT_SCREEN_ON + CURSOR_HIDE + CLEAR_SCREEN + MOUSE_ON);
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
        output.write(MOUSE_OFF + CURSOR_SHOW + ALT_SCREEN_OFF);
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

    function onMouse(fn) {
        mouseListeners.add(fn);
        return () => mouseListeners.delete(fn);
    }

    function onResize(fn) {
        resizeListeners.add(fn);
        return () => resizeListeners.delete(fn);
    }

    return { open, close, draw, size, isInteractive, onKey, onMouse, onResize };
}

// Hands an external link off to whatever the OS considers "the host" for a
// URL (default browser, mail client, etc.) — the platform's own opener, run
// detached so it outlives this process and never touches the alt-screen.
export function openExternalLink(url) {
    const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
    const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
    spawn(command, args, { stdio: "ignore", detached: true }).unref();
}

// Mouse mode (see MOUSE_ON above) takes the terminal's own click-drag
// selection away from the user, so a drag-selection made inside an
// input/textarea is copied out here instead, via whatever clipboard tool the
// platform actually has — same "shell out to the platform's own tool" shape
// as openExternalLink. Best-effort: on Linux there's no single universal
// clipboard command (xclip/xsel/wl-copy all exist depending on setup), and a
// missing binary shouldn't crash the app, so a failed spawn is swallowed.
export function copyToClipboard(text) {
    const command = process.platform === "darwin" ? "pbcopy" : process.platform === "win32" ? "clip" : "xclip";
    const args = process.platform === "darwin" || process.platform === "win32" ? [] : ["-selection", "clipboard"];
    const child = spawn(command, args, { stdio: ["pipe", "ignore", "ignore"] });
    child.on("error", () => {});
    child.stdin.on("error", () => {});
    child.stdin.end(text);
}
