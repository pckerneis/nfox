// A palette maps small integer indices (as used by `@canvas`'s `fg`/`bg`
// expressions, literal-canvas `@style` `fg=`/`bg=`, and inline `[fg:n]`/
// `[bg:n]` tags) to `#rrggbb` hex colours. Declared with `@palette name ...
// @end` and switched to with `@use palette name`; an index with no entry in
// the active palette passes straight through as a raw 256-colour-palette
// index, exactly as it always has.
//
// "default" is prepopulated with the classic 16-colour ANSI/VGA palette,
// which also doubles as indices 0-15 of the standard xterm 256-colour cube
// (see nearestPaletteIndex below) — so canvases/colour tags written before
// palettes existed keep rendering identically until a document opts into
// something else.
export const DEFAULT_PALETTE = {
    0: "#000000", 1: "#AA0000", 2: "#00AA00", 3: "#AA5500",
    4: "#0000AA", 5: "#AA00AA", 6: "#00AAAA", 7: "#AAAAAA",
    8: "#555555", 9: "#FF5555", 10: "#55FF55", 11: "#FFFF55",
    12: "#5555FF", 13: "#FF55FF", 14: "#55FFFF", 15: "#FFFFFF"
};

// Walks a document's block tree collecting every `@palette` declaration into
// a name -> {index: hex} registry, seeded with the builtin default (so a
// fresh registry is built per render/layout pass — a document is never able
// to leak an override into the next one loaded). Mirrors cli-runtime's
// collectHandlers: reachable through prose (top level, or nested in a
// quote/conditional) — a loop body isn't walked, same as a handler couldn't
// meaningfully live in one either.
export function collectPalettes(nodes) {
    const palettes = { default: { ...DEFAULT_PALETTE } };

    function walk(list) {
        for (const node of list) {
            if (node.type === "palette") palettes[node.name] = { ...node.colors };
            else if (node.type === "quote") walk(node.children);
            else if (node.type === "conditional") {
                walk(node.consequent);
                if (node.alternate) walk(node.alternate);
            }
        }
    }

    walk(nodes);
    return palettes;
}

// Wraps an arbitrary number into a valid 256-colour-palette index [0, 255] —
// canvas fg/bg expressions are free-form arithmetic (e.g. `frame % 8 + 8`)
// that can wander negative or non-integer. Shared by resolvePaletteIndex's
// raw-passthrough path and by ansi.js's fg256/bg256.
export function normalizePaletteIndex(n) {
    return ((Math.trunc(n) % 256) + 256) % 256;
}

function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const CUBE_LEVELS = [0, 95, 135, 175, 215, 255];

// The standard xterm 256-colour table's RGB value for index `i`: 0-15 are
// the same 16 ANSI colours as DEFAULT_PALETTE, 16-231 are a 6x6x6 colour
// cube, and 232-255 are a 24-step grayscale ramp.
function xterm256Rgb(i) {
    if (i < 16) return hexToRgb(DEFAULT_PALETTE[i]);

    if (i < 232) {
        const cubeIndex = i - 16;
        const r = Math.floor(cubeIndex / 36);
        const g = Math.floor((cubeIndex % 36) / 6);
        const b = cubeIndex % 6;
        return [CUBE_LEVELS[r], CUBE_LEVELS[g], CUBE_LEVELS[b]];
    }

    const level = 8 + (i - 232) * 10;
    return [level, level, level];
}

const nearestIndexCache = new Map();

// Reduces an arbitrary `#rrggbb` colour to the nearest (squared RGB
// distance) of the 256 indices a terminal's `38;5;n`/`48;5;n` escapes can
// address — terminals can't be trusted to render true 24-bit colour
// reliably, so a palette's hex entries are always rendered through this
// instead of a truecolor escape. Results are cached: a palette only ever has
// a handful of distinct hex values, reused across every cell of a canvas.
export function nearestPaletteIndex(hex) {
    const cached = nearestIndexCache.get(hex);
    if (cached !== undefined) return cached;

    const [r, g, b] = hexToRgb(hex);
    let bestIndex = 0;
    let bestDistance = Infinity;

    for (let i = 0; i < 256; i++) {
        const [cr, cg, cb] = xterm256Rgb(i);
        const distance = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
        if (distance < bestDistance) {
            bestDistance = distance;
            bestIndex = i;
        }
    }

    nearestIndexCache.set(hex, bestIndex);
    return bestIndex;
}

// Resolves a canvas/colour-tag numeric index `n` through `palette` (a
// {index: hex} map, or undefined): a defined entry is reduced to its nearest
// 256-colour equivalent, anything else passes through unchanged (normalized)
// as a raw 256-palette index, same as before palettes existed.
export function resolvePaletteIndex(n, palette) {
    const normalized = normalizePaletteIndex(n);
    const hex = palette?.[normalized];
    return hex !== undefined ? nearestPaletteIndex(hex) : normalized;
}
