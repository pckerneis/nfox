// The preview of a site, in the browser (T20): `nfox serve` tells it what its author saves.

/** @import { State } from "../terminal/preview.js" */

/**
 * @param {string} key What the site was when this page was loaded.
 * @param {{ name: string, text: string }[]} examples The pages of the site. Those that are open look at their text.
 */
export function follow(key, examples) {
    new EventSource("changes").addEventListener("message", ({ data }) => {
        const state = /** @type {State} */ (JSON.parse(data));
        // Other pages or other settings: the site is another one.
        if (state.key !== key) return location.reload();
        for (const example of examples) example.text = state.pages.find(({ name }) => name === example.name)?.text ?? example.text;
    });
}
