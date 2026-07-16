// A theme maps named widget "roles" (`text`, `link`, `button`, ...) to a
// style spec — the same {fg, bg, bold, italic, underline, strikethrough,
// reverse} shape a literal canvas's `@style` rectangles resolve to. `fg`/`bg`
// are raw 256-palette indices (resolved through the active `@palette` at
// render time, same as `@canvas`). Declared with `@theme name ... @end` and
// switched to with `@use theme name`; a role with no entry in the active
// theme falls back to the builtin default theme's value for that role —
// same per-key fallback as an unresolved `@palette` index passing through
// raw, just at role granularity instead of numeric index.
const NONE_STYLE = { fg: null, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false };

export const DEFAULT_THEME = {
    text: { ...NONE_STYLE },
    background: { ...NONE_STYLE },

    link: { ...NONE_STYLE, fg: 6, underline: true },
    "link-focus": { ...NONE_STYLE, fg: 0, bg: 6, underline: true },
    "link-external": { ...NONE_STYLE, fg: 8, underline: true },
    "link-external-focus": { ...NONE_STYLE, fg: 0, bg: 8, underline: true },

    quote: { ...NONE_STYLE, fg: 8, italic: true },

    heading: { ...NONE_STYLE, bold: true },

    button: { ...NONE_STYLE, fg: 6, bold: true },
    "button-focus": { ...NONE_STYLE, fg: 0, bg: 6, bold: true },

    field: { ...NONE_STYLE, fg: 6, bg: 236 },
    "field-focus": { ...NONE_STYLE, fg: 0, bg: 6 },
    "field-selection": { ...NONE_STYLE, fg: 15, bg: 4 },

    code: { ...NONE_STYLE, fg: 6 },

    hr: { ...NONE_STYLE, fg: 8 },

    scrollbar: { ...NONE_STYLE, fg: 8 },
    "scrollbar-focus": { ...NONE_STYLE, fg: 6 }
};

function cloneRoles(roles) {
    const clone = {};
    for (const [role, style] of Object.entries(roles))
        clone[role] = { ...style };
    return clone;
}

// Walks a document's block tree collecting every `@theme` declaration into a
// name -> {role: style} registry, seeded with the builtin default (so a
// fresh registry is built per render/layout pass, mirroring collectPalettes
// in palette.js). Reachable through prose (top level, or nested in a
// quote/conditional) — a loop body isn't walked, same as a palette.
export function collectThemes(nodes) {
    const themes = { default: cloneRoles(DEFAULT_THEME) };

    function walk(list) {
        for (const node of list) {
            if (node.type === "theme") themes[node.name] = cloneRoles(node.roles);
            else if (node.type === "quote") walk(node.children);
            else if (node.type === "conditional") {
                walk(node.consequent);
                if (node.alternate) walk(node.alternate);
            }
        }
    }

    walk(nodes);
    return themes;
}

// Resolves `role` against the active `theme` ({role: style}, or undefined),
// falling back to the builtin default theme's entry for any role the active
// theme doesn't define, and finally to an unstyled spec if even the default
// theme has no such role (a custom role name a renderer doesn't look up).
export function resolveThemeStyle(theme, role) {
    return theme?.[role] ?? DEFAULT_THEME[role] ?? NONE_STYLE;
}

// The base style for plain running prose: `text`'s own fg/attrs, with
// `background`'s bg filling in unless `text` set its own. Applied once per
// rendered line at the paragraph/list level (never per inline node) — a more
// specific role (`heading`, `link`, `button`, ...) always establishes its
// own colour at the point it wraps a run of text, and re-applying this style
// inside that span would immediately override it (ANSI codes aren't nested,
// a later `38;5;n` simply replaces whatever fg was already active).
export function resolveBaseTextStyle(theme) {
    const text = resolveThemeStyle(theme, "text");
    const background = resolveThemeStyle(theme, "background");
    return { ...text, bg: text.bg ?? background.bg };
}
