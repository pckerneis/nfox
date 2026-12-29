// Where the screen of the shell goes in the window.

import { CELL, scaleFor } from "../shell/fit.js";

/** @import { Grid } from "../shell/shell.js" */

/** The least size of a button for a finger, and of a cell to be read on a phone, in pixels of a window. */
const FINGER = 46;
const READABLE = 0.6;

/**
 * How many cells the window has, and how large they are.
 * @param {{ columns: number, rows: number }} page
 * @param {boolean} pad Whether buttons are needed.
 * @param {object} window
 * @param {number} window.width In pixels of the device, as all that follows.
 * @param {number} window.height
 * @param {number} window.seen The height that the keyboard of a phone leaves.
 * @param {number} window.ratio How many pixels of the device there are in one of the window.
 * @returns {Grid & { scale: number }}
 */
export function layOut(page, pad, { width, height, seen, ratio }) {
    const least = Math.max(1, READABLE * ratio);
    const finger = FINGER * ratio;
    const under = { width, height: height - (pad ? 3 * finger : 0) };
    const beside = { width: width - 6 * finger, height };
    let scale = scaleFor(page, under, least);
    // On a screen that is wide, buttons are on both sides.
    const isBeside = pad && width > height && beside.width > 0;
    if (isBeside) scale = scaleFor(page, beside, least);
    const columns = Math.max(1, Math.floor(width / (CELL.width * scale)));
    const rows = Math.max(4, Math.floor(Math.min(height, seen) / (CELL.height * scale)));
    if (!pad) return { columns, rows, scale };
    const button = { columns: Math.ceil(finger / (CELL.width * scale)), rows: Math.max(3, Math.floor(finger / (CELL.height * scale))) };
    // Five buttons side by side, whatever the size of the cells.
    button.columns = Math.max(3, Math.min(button.columns, Math.floor(columns / (isBeside ? 6 : 5))));
    return { columns, rows, scale, pad: { beside: isBeside, ...button } };
}
