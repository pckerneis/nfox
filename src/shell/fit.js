// How large a page is shown, where the shell draws pixels (E8).

/** A cell, in pixels (C1). */
export const CELL = { width: 8, height: 16 };
/** How much of the screen a whole number has to fill. Under that, the page fills the screen, and pixels are uneven. */
const ENOUGH = 0.75;

/**
 * How many times a page is enlarged, with the line of the shell under it.
 * @param {{ columns: number, rows: number }} page
 * @param {{ width: number, height: number }} space In pixels of the device.
 * @param {number} least The smallest size that can be read. Below, the page scrolls.
 */
export function scaleFor({ columns, rows }, { width, height }, least = 1) {
    const full = Math.min(width / (columns * CELL.width), height / ((rows + 1) * CELL.height));
    if (full <= least) return least;
    const whole = Math.floor(full);
    return whole >= least && whole / full >= ENOUGH ? whole : full;
}
