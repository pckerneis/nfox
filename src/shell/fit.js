// How large characters are, where the shell draws pixels (E8).

/** A cell, in pixels (C1). */
export const CELL = { width: 8, height: 16 };

/** How high the characters of a site can be, in pixels of the browser (E21). */
export const SIZES = { least: CELL.height, most: 64 };

/** How many columns the author of a site can ask every screen to show (E21). */
export const COLUMNS = { least: 20, most: 200 };

/** The columns that a chosen size leaves on a narrow screen, as far as the usual size, when the author asks for none. */
const USUAL = 60;

/**
 * How high characters are on a site whose author chose a size (E21), in pixels of the browser.
 * @param {number} chosen
 * @param {object} screen
 * @param {number} screen.side The width of the screen of the device, or its shorter side when it can be turned.
 * @param {number} screen.ratio How many pixels of the device there are in one of the browser.
 * @param {number} [columns] How many columns the author asks for.
 */
export function sizeFor(chosen, { side, ratio }, columns) {
    const size = Math.min(chosen, SIZES.most);
    if (columns === undefined) return Math.max(SIZES.least, Math.min(size, (side / USUAL / CELL.width) * CELL.height));
    // The font is enlarged by a whole number: the largest one that leaves these columns.
    const scale = Math.max(1, Math.floor((side * ratio) / (columns * CELL.width)));
    return Math.min(size, (scale * CELL.height) / ratio);
}

/**
 * How many times the font is enlarged: a whole number, the same for all pages.
 * @param {number} height How high a line should be, in pixels of the device.
 */
export const scaleFor = height => Math.max(1, Math.round(height / CELL.height));
