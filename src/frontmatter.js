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

    return value;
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
// its parsed fields (currently just `title` and `model`) alongside the
// remaining body. Documents with no frontmatter block get an empty model.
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

    const parsed = parseYamlish(lines.slice(1, end));
    const frontmatter = { model: parsed.model ?? {} };

    if (parsed.title !== undefined)
        frontmatter.title = parsed.title;

    return { frontmatter, body: lines.slice(end + 1).join("\n") };
}
