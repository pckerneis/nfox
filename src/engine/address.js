// Addresses (P1, P15) and what they say to the page that they open (P7, N61 to N63).

/** How much a link can say, counted after its `?` (Q10). */
export const MAX_QUERY = 1000;

/** @param {string} text */
const decode = text => {
    const spaced = text.replaceAll("+", " ");
    try {
        return decodeURIComponent(spaced);
    } catch {
        return spaced;
    }
};

/**
 * @param {string} text What follows the `?`.
 * @returns {Record<string, string>}
 */
export function readQuery(text) {
    /** @type {Map<string, string>} */
    const query = new Map();
    for (const part of text.split("&")) {
        if (part === "") continue;
        const equal = part.indexOf("=");
        query.set(decode(equal < 0 ? part : part.slice(0, equal)), equal < 0 ? "" : decode(part.slice(equal + 1)));
    }
    return Object.fromEntries(query);
}

/**
 * @param {string} address `/page` or `/username/page`, and maybe `?` and a query.
 * @returns {{ user: string | null, name: string, query: string } | null} Nothing when it is not an address.
 */
export function readAddress(address) {
    const mark = address.indexOf("?");
    const path = mark < 0 ? address : address.slice(0, mark);
    const parts = path.split("/");
    if (parts.shift() !== "" || parts.length > 2 || parts.includes("")) return null;
    const name = parts.pop();
    if (name === undefined) return null;
    return { user: parts[0] ?? null, name, query: mark < 0 ? "" : address.slice(mark + 1) };
}
