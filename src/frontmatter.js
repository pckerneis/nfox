const FENCE = "---";

const KEY_LINE = /^([A-Za-z0-9_]+):\s*(.*)$/;

function coerceScalar(raw) {
    const value = raw.trim();

    if (/^-?\d+(\.\d+)?$/.test(value))
        return Number(value);

    if (value === "true")
        return true;

    if (value === "false")
        return false;

    if (value.length >= 2 && ((value[0] === '"' && value.at(-1) === '"') || (value[0] === "'" && value.at(-1) === "'")))
        return value.slice(1, -1);

    if (value.length >= 2 && value[0] === "[" && value.at(-1) === "]")
        return splitTopLevelCommas(value.slice(1, -1)).map(coerceScalar);

    return value;
}

// Splits a `[...]` array literal's interior on top-level commas, so elements
// can themselves be nested array literals or quoted strings containing
// commas without being split early.
function splitTopLevelCommas(text) {
    if (text.trim() === "")
        return [];

    const parts = [];
    let depth = 0;
    let quote = null;
    let start = 0;

    for (let i = 0; i < text.length; i++) {
        const ch = text[i];

        if (quote) {
            if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
            quote = ch;
        } else if (ch === "[") {
            depth++;
        } else if (ch === "]") {
            depth--;
        } else if (ch === "," && depth === 0) {
            parts.push(text.slice(start, i));
            start = i + 1;
        }
    }

    parts.push(text.slice(start));
    return parts;
}

// Turns indented `key: value` lines into a (possibly nested) plain object.
// A key with no value on its line opens a nested object for every line
// indented further than it, until a line dedents back to its level or less.
function parseYamlish(lines) {
    const root = {};
    const stack = [{ indent: -1, obj: root }];

    for (const rawLine of lines) {
        if (rawLine.trim() === "")
            continue;

        const indent = rawLine.match(/^ */)[0].length;
        const match = rawLine.trim().match(KEY_LINE);

        if (!match)
            throw new Error(`Invalid frontmatter line: "${rawLine}"`);

        const [, key, rest] = match;

        while (stack.length > 1 && indent <= stack.at(-1).indent)
            stack.pop();

        const parent = stack.at(-1).obj;

        if (rest === "") {
            const child = {};
            parent[key] = child;
            stack.push({ indent, obj: child });
        } else {
            parent[key] = coerceScalar(rest);
        }
    }

    return root;
}

// Splits a leading `---`-delimited frontmatter block off `text`, returning
// its parsed fields alongside the remaining body. `model` is always present
// (empty if absent); every other top-level key (`title`, or any
// author-defined field like `status`/`tag`/`updated`) is carried through
// as-is — these are what a plan's `filterBy`/`sortBy` query against, so none
// of them can be dropped here even though only `title`/`model` have a
// dedicated meaning elsewhere in the language. Documents with no
// frontmatter block get an empty model.
export function parseFrontmatter(text) {
    const lines = text.replace(/\r/g, "").split("\n");

    if (lines[0]?.trim() !== FENCE)
        return { frontmatter: { model: {} }, body: text };

    const end = lines.findIndex((line, i) => i > 0 && line.trim() === FENCE);

    // No closing fence: this isn't a frontmatter block after all, just a
    // document that happens to start with an `hr` — fall back to treating
    // the whole thing as body rather than raising a false-positive error.
    if (end === -1)
        return { frontmatter: { model: {} }, body: text };

    const { model, ...fields } = parseYamlish(lines.slice(1, end));
    const frontmatter = { ...fields, model: model ?? {} };

    return { frontmatter, body: lines.slice(end + 1).join("\n") };
}
