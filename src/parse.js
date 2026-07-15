import { parseFrontmatter } from "./frontmatter.js";
import { parseExpression, parseStatements } from "./expr.js";

class Cursor {
    constructor(text) {
        this.lines = text.replace(/\r/g, "").split("\n");
        this.line = 0;
    }

    eof() {
        return this.line >= this.lines.length;
    }

    peek() {
        return this.lines[this.line];
    }

    next() {
        return this.lines[this.line++];
    }
}

const HrParser = {

    name: "hr",

    match(cursor) {
        return cursor.peek().trim() === "---";
    },

    parse(cursor) {
        cursor.next();

        return {
            type: "hr"
        };
    }

};


const HEADING_PATTERN = /^(#{1,6}) /;

const HeadingParser = {

    name: "heading",

    match(cursor) {
        return HEADING_PATTERN.test(cursor.peek());
    },

    parse(cursor) {
        const startLine = cursor.line;
        const line = cursor.next();
        const [, hashes] = line.match(HEADING_PATTERN);
        const content = line.slice(hashes.length + 1).trim();

        return {
            type: "heading",
            level: hashes.length,
            children: parseInline(content, new Array(content.length).fill(startLine))
        };
    }

};

const CodeBlockParser = {

    name: "code",

    match(cursor) {
        return cursor.peek().startsWith("```");
    },

    parse(cursor) {

        cursor.next();

        const lines = [];

        while (!cursor.eof()) {

            const line = cursor.next();

            if (line.startsWith("```"))
                break;

            lines.push(line);
        }

        return {
            type: "codeBlock",
            text: lines.join("\n")
        };
    }

};

const QuoteParser = {

    name: "quote",

    match(cursor) {
        return cursor.peek().startsWith(">");
    },

    parse(cursor) {
        const innerLines = [];

        while (!cursor.eof() && cursor.peek().startsWith(">")) {
            const rest = cursor.next().slice(1);
            innerLines.push(rest.startsWith(" ") ? rest.slice(1) : rest);
        }

        return {
            type: "quote",
            children: parseBlocks(new Cursor(innerLines.join("\n")))
        };
    }

};

const LIST_ITEM_PATTERN = /^(-|\*) /;

const ListParser = {

    name: "list",

    match(cursor) {
        return LIST_ITEM_PATTERN.test(cursor.peek());
    },

    parse(cursor) {

        const items = [];

        while (!cursor.eof() && LIST_ITEM_PATTERN.test(cursor.peek())) {

            const itemStartLine = cursor.line;
            const marker = cursor.peek().match(LIST_ITEM_PATTERN)[0];
            const lines = [cursor.next().slice(marker.length)];

            while (!cursor.eof() && cursor.peek().startsWith("  ") && !LIST_ITEM_PATTERN.test(cursor.peek().slice(2)))
                lines.push(cursor.next().slice(2));

            const { text, lineMap } = joinLines(lines, itemStartLine);
            items.push({
                children: parseInline(text, lineMap)
            });
        }

        return {
            type: "list",
            items
        };
    }

};

function splitTableRow(line) {
    const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return trimmed.split("|").map(cell => cell.trim());
}

function isTableSeparatorRow(line) {
    return line.trim().startsWith("|") && splitTableRow(line).every(cell => /^:?-+:?$/.test(cell));
}

function tableCellAlign(cell) {
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    return left && right ? "center" : right ? "right" : left ? "left" : null;
}

function parseTableCell(text, lineNo) {
    return { children: parseInline(text, new Array(text.length).fill(lineNo)) };
}

const TableParser = {

    name: "table",

    match(cursor) {
        const line = cursor.peek();
        const nextLine = cursor.lines[cursor.line + 1];
        return line.trim().startsWith("|") && nextLine !== undefined && isTableSeparatorRow(nextLine);
    },

    parse(cursor) {

        const headerLineNo = cursor.line;
        const header = splitTableRow(cursor.next()).map(cell => parseTableCell(cell, headerLineNo));
        const align = splitTableRow(cursor.next()).map(tableCellAlign);

        const rows = [];
        while (!cursor.eof() && cursor.peek().trim().startsWith("|")) {
            const rowLineNo = cursor.line;
            rows.push(splitTableRow(cursor.next()).map(cell => parseTableCell(cell, rowLineNo)));
        }

        return { type: "table", align, header, rows };
    }

};

// Shared line-collector for the `@if`/`@on`/`@canvas`/`@for` directive blocks
// (plus the `@style` sub-block nested inside a literal-mode `@canvas`): reads
// raw (unparsed) lines up to the matching `@end`, tracking nesting depth so
// an inner directive's own `@else`/`@end` doesn't get mistaken for this
// block's terminator. `withElse` additionally splits on a same-depth `@else`.
const OPENING_DIRECTIVE_PATTERN = /^@(if|on|canvas|for|style|palette|theme)\b/;

function readDirectiveBody(cursor, { withElse = false } = {}) {

    let depth = 0;
    const consequent = [];
    let alternate = null;
    let current = consequent;

    while (!cursor.eof()) {

        const trimmed = cursor.peek().trim();

        if (depth === 0 && trimmed === "@end") {
            cursor.next();
            return { consequent, alternate };
        }

        if (depth === 0 && withElse && trimmed === "@else") {
            cursor.next();
            current = alternate = [];
            continue;
        }

        if (OPENING_DIRECTIVE_PATTERN.test(trimmed)) {
            depth++;
            current.push(cursor.next());
            continue;
        }

        if (trimmed === "@end") {
            depth--;
            current.push(cursor.next());
            continue;
        }

        current.push(cursor.next());
    }

    throw new Error(`Unterminated block: missing "@end"`);
}

function parseDirectiveExpression(text, lineNo) {
    try {
        return parseExpression(text);
    } catch (err) {
        throw new Error(`${err.message} (line ${lineNo + 1})`);
    }
}

const ConditionalParser = {

    name: "conditional",

    match(cursor) {
        return cursor.peek().trim().startsWith("@if ");
    },

    parse(cursor) {

        const lineNo = cursor.line;
        const exprText = cursor.next().trim().slice("@if ".length).trim();
        const test = parseDirectiveExpression(exprText, lineNo);
        const { consequent, alternate } = readDirectiveBody(cursor, { withElse: true });

        return {
            type: "conditional",
            test,
            consequent: parseBlocks(new Cursor(consequent.join("\n"))),
            alternate: alternate ? parseBlocks(new Cursor(alternate.join("\n"))) : null
        };
    }

};

const FOR_PATTERN = /^@for\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+(.+)$/;

const LoopParser = {

    name: "loop",

    match(cursor) {
        return cursor.peek().trim().startsWith("@for ");
    },

    parse(cursor) {

        const lineNo = cursor.line;
        const line = cursor.next().trim();
        const match = line.match(FOR_PATTERN);

        if (!match)
            throw new Error(`Invalid "@for name in expr" (line ${lineNo + 1})`);

        const [, itemName, iterableText] = match;
        const iterable = parseDirectiveExpression(iterableText, lineNo);
        const { consequent } = readDirectiveBody(cursor);

        return {
            type: "loop",
            itemName,
            iterable,
            children: parseBlocks(new Cursor(consequent.join("\n")))
        };
    }

};

const HandlerParser = {

    name: "handler",

    match(cursor) {
        return cursor.peek().trim().startsWith("@on ");
    },

    parse(cursor) {

        const lineNo = cursor.line;
        const event = cursor.next().trim().slice("@on ".length).trim();
        const { consequent } = readDirectiveBody(cursor);

        try {
            return { type: "handler", event, statements: parseStatements(consequent.join("\n")) };
        } catch (err) {
            throw new Error(`${err.message} (line ${lineNo + 1})`);
        }
    }

};

const CANVAS_PATTERN = /^@canvas\s+(\d+)x(\d+)(?:\s+mode=([a-z]+))?\s*$/;
const CANVAS_PROPERTY_PATTERN = /^(char|fg|bg):\s*(.+)$/;
const CANVAS_STYLE_LINE_PATTERN = /^(\d+),(\d+),(\d+),(\d+):\s*(.+)$/;
const CANVAS_STYLE_FLAGS = ["bold", "italic", "underline", "strikethrough", "reverse"];

// Parses the `x,y,w,h: modifiers` lines inside a literal-mode canvas's
// `@style` sub-block into rectangular overlays. `modifiers` is a
// space-separated mix of `fg=<n>`/`bg=<n>` (256-palette indices, same as the
// expression-mode canvas's `fg:`/`bg:`) and bare style flags.
function parseCanvasStyles(lines, lineNo) {
    return lines.map(raw => {
        const match = raw.trim().match(CANVAS_STYLE_LINE_PATTERN);

        if (!match)
            throw new Error(`Unexpected line in @style block: "${raw}" (line ${lineNo + 1})`);

        const [, x, y, w, h, modifiersText] = match;
        const style = { x: Number(x), y: Number(y), w: Number(w), h: Number(h), fg: null, bg: null };

        for (const flag of CANVAS_STYLE_FLAGS)
            style[flag] = false;

        for (const token of modifiersText.trim().split(/\s+/)) {
            const colorMatch = token.match(/^(fg|bg)=(\d+)$/);

            if (colorMatch)
                style[colorMatch[1]] = Number(colorMatch[2]);
            else if (CANVAS_STYLE_FLAGS.includes(token))
                style[token] = true;
            else
                throw new Error(`Unknown format modifier "${token}" (line ${lineNo + 1})`);
        }

        return style;
    });
}

// A literal-mode canvas's body is verbatim text (one row per line, padded or
// truncated to `width`) followed by an optional `@style` sub-block. Its
// `@end` is already folded into `consequent` by readDirectiveBody (which
// treats `@style` as an opening directive so that `@end` isn't mistaken for
// the outer canvas's own terminator), so it's stripped back off here.
function parseLiteralCanvasBody(consequent, width, height, lineNo) {
    const styleIndex = consequent.findIndex(raw => raw.trim() === "@style");
    const gridLines = styleIndex === -1 ? consequent : consequent.slice(0, styleIndex);

    if (gridLines.length > height)
        throw new Error(`@canvas literal grid has more rows than its declared height (line ${lineNo + 1})`);

    let styles = [];

    if (styleIndex !== -1) {
        const rest = consequent.slice(styleIndex + 1);
        const endIndex = rest.findIndex(raw => raw.trim() === "@end");

        if (endIndex === -1)
            throw new Error(`@style block is missing an "@end" (line ${lineNo + 1})`);

        if (rest.slice(endIndex + 1).some(raw => raw.trim() !== ""))
            throw new Error(`Unexpected content after @style block (line ${lineNo + 1})`);

        styles = parseCanvasStyles(rest.slice(0, endIndex), lineNo);
    }

    const rows = [];

    for (let y = 0; y < height; y++) {
        const raw = gridLines[y] ?? "";
        rows.push(raw.length >= width ? raw.slice(0, width) : raw.padEnd(width, " "));
    }

    return { rows, styles };
}

const CanvasParser = {

    name: "canvas",

    match(cursor) {
        return CANVAS_PATTERN.test(cursor.peek().trim());
    },

    parse(cursor) {

        const lineNo = cursor.line;
        const [, width, height, mode] = cursor.next().trim().match(CANVAS_PATTERN);
        const { consequent } = readDirectiveBody(cursor);

        if (mode && mode !== "literal")
            throw new Error(`Unknown @canvas mode "${mode}" (line ${lineNo + 1})`);

        if (mode === "literal") {
            const { rows, styles } = parseLiteralCanvasBody(consequent, Number(width), Number(height), lineNo);

            return {
                type: "canvas",
                mode: "literal",
                width: Number(width),
                height: Number(height),
                rows,
                styles
            };
        }

        const exprs = { char: null, fg: null, bg: null };

        for (const raw of consequent) {
            if (raw.trim() === "")
                continue;

            const propMatch = raw.trim().match(CANVAS_PROPERTY_PATTERN);

            if (!propMatch)
                throw new Error(`Unexpected line in @canvas block: "${raw}" (line ${lineNo + 1})`);

            const [, prop, exprText] = propMatch;
            exprs[prop] = parseDirectiveExpression(exprText, lineNo);
        }

        if (!exprs.char)
            throw new Error(`@canvas block is missing a "char:" line (line ${lineNo + 1})`);

        return {
            type: "canvas",
            width: Number(width),
            height: Number(height),
            char: exprs.char,
            fg: exprs.fg,
            bg: exprs.bg
        };
    }

};

const PALETTE_PATTERN = /^@palette\s+(\S+)\s*$/;
const PALETTE_COLOR_LINE_PATTERN = /^(\d{1,3})\s*=\s*(#[0-9A-Fa-f]{6})\s*$/;

// `@palette name ... @end` declares a name -> {index: hex} colour table
// (indices are raw 256-palette indices, the same numbering as `@canvas`'s
// `fg:`/`bg:` expressions and the `[fg:n]`/`[bg:n]` inline tags). Every
// declaration in a document is collected upfront regardless of where it
// sits (see collectPalettes in palette.js), so a `@use palette` earlier in
// the document can still reach one declared later.
const PaletteParser = {

    name: "palette",

    match(cursor) {
        return PALETTE_PATTERN.test(cursor.peek().trim());
    },

    parse(cursor) {

        const lineNo = cursor.line;
        const [, name] = cursor.next().trim().match(PALETTE_PATTERN);
        const { consequent } = readDirectiveBody(cursor);

        const colors = {};

        for (const raw of consequent) {
            if (raw.trim() === "")
                continue;

            const match = raw.trim().match(PALETTE_COLOR_LINE_PATTERN);

            if (!match)
                throw new Error(`Unexpected line in @palette block: "${raw}" (line ${lineNo + 1})`);

            const [, index, hex] = match;

            if (Number(index) > 255)
                throw new Error(`Palette index out of range: "${index}" (line ${lineNo + 1})`);

            colors[Number(index)] = hex.toUpperCase();
        }

        return {
            type: "palette",
            name,
            colors
        };
    }

};

const USE_PALETTE_PATTERN = /^@use\s+palette\s+(\S+)\s*$/;

// `@use palette name` switches every later `@canvas`/`[fg:n]`/`[bg:n]`
// numeric colour to resolve through that palette instead of whatever was
// active before it — positional, like a mode switch, rather than scoped to
// any enclosing block. `@use palette default` switches back to the
// (possibly user-overridden) default palette.
const UsePaletteParser = {

    name: "usePalette",

    match(cursor) {
        return USE_PALETTE_PATTERN.test(cursor.peek().trim());
    },

    parse(cursor) {
        const [, name] = cursor.next().trim().match(USE_PALETTE_PATTERN);
        return { type: "usePalette", name };
    }

};

const THEME_PATTERN = /^@theme\s+(\S+)\s*$/;
const THEME_ROLE_LINE_PATTERN = /^([A-Za-z][A-Za-z-]*)\s*=\s*(.+)$/;
const THEME_STYLE_FLAGS = ["bold", "italic", "underline", "strikethrough", "reverse"];

// Parses a role's value (everything after `role = `) into a style spec:
// either the literal `none` (no override at all), or a space-separated mix
// of `fg <n>`/`bg <n>` (raw 256-palette indices, same numbering as
// `@palette`) and bare style flags.
function parseThemeStyleValue(text, lineNo) {
    const style = { fg: null, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false };
    const tokens = text.trim().split(/\s+/);

    if (tokens.length === 1 && tokens[0] === "none")
        return style;

    for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];

        if (token === "fg" || token === "bg") {
            const value = tokens[++i];

            if (!value || !/^\d{1,3}$/.test(value))
                throw new Error(`Expected a colour index after "${token}" (line ${lineNo + 1})`);

            if (Number(value) > 255)
                throw new Error(`Theme colour index out of range: "${value}" (line ${lineNo + 1})`);

            style[token] = Number(value);
        } else if (THEME_STYLE_FLAGS.includes(token)) {
            style[token] = true;
        } else {
            throw new Error(`Unknown theme style token "${token}" (line ${lineNo + 1})`);
        }
    }

    return style;
}

// `@theme name ... @end` declares a name -> {role: style} table (see
// theme.js's collectThemes/resolveThemeStyle) of colours/attributes for
// builtin widgets (`text`, `link`, `button`, `field`, ...). Every declaration
// in a document is collected upfront regardless of where it sits, so a
// `@use theme` earlier in the document can still reach one declared later.
const ThemeParser = {

    name: "theme",

    match(cursor) {
        return THEME_PATTERN.test(cursor.peek().trim());
    },

    parse(cursor) {

        const lineNo = cursor.line;
        const [, name] = cursor.next().trim().match(THEME_PATTERN);
        const { consequent } = readDirectiveBody(cursor);

        const roles = {};

        for (const raw of consequent) {
            if (raw.trim() === "")
                continue;

            const match = raw.trim().match(THEME_ROLE_LINE_PATTERN);

            if (!match)
                throw new Error(`Unexpected line in @theme block: "${raw}" (line ${lineNo + 1})`);

            const [, role, valueText] = match;
            roles[role] = parseThemeStyleValue(valueText, lineNo);
        }

        return {
            type: "theme",
            name,
            roles
        };
    }

};

const USE_THEME_PATTERN = /^@use\s+theme\s+(\S+)\s*$/;

// `@use theme name` switches every later builtin-widget colour to resolve
// through that theme instead of whatever was active before it — positional,
// like a mode switch, mirroring `@use palette`. `@use theme default`
// switches back to the (possibly user-overridden) default theme.
const UseThemeParser = {

    name: "useTheme",

    match(cursor) {
        return USE_THEME_PATTERN.test(cursor.peek().trim());
    },

    parse(cursor) {
        const [, name] = cursor.next().trim().match(USE_THEME_PATTERN);
        return { type: "useTheme", name };
    }

};

// Every block parser except the paragraph catch-all — reused by
// ParagraphParser to know when to stop (mirrors how TextParser stops at any
// `specialInlineParsers` match) so a line that merely *looks* like the start
// of one of these (e.g. a stray "|" with no valid table beneath it) falls
// through to plain paragraph text instead of being swallowed into an empty,
// non-advancing paragraph.
const specialBlockParsers = [
    HeadingParser,
    HrParser,
    CodeBlockParser,
    QuoteParser,
    ListParser,
    TableParser,
    ConditionalParser,
    LoopParser,
    HandlerParser,
    CanvasParser,
    PaletteParser,
    UsePaletteParser,
    ThemeParser,
    UseThemeParser
];

const ParagraphParser = {

    name: "paragraph",

    match() {
        return true;
    },

    parse(cursor) {

        const startLine = cursor.line;
        const lines = [];

        while (!cursor.eof()) {

            const line = cursor.peek();

            if (line.trim() === "" || specialBlockParsers.some(p => p.match(cursor)))
                break;

            lines.push(cursor.next());
        }

        const { text, lineMap } = joinLines(lines, startLine);

        return {
            type: "paragraph",
            children: parseInline(text, lineMap)
        };
    }

};

const HARD_BREAK_PATTERN = /  +$/;
const HARD_BREAK_MARKER = "\u0000";

// Joins raw block lines (a paragraph's lines, or a list item's continuation
// lines) into one string for parseInline, plus a lineMap of the same length
// mapping each character back to its source line. A line ending in two or
// more spaces — Markdown's own hard-break syntax — gets a HARD_BREAK_MARKER
// separator instead of a plain " "; LineBreakParser below turns that back
// into an explicit line-break node during inline parsing.
function joinLines(lines, startLine) {

    let text = "";
    const lineMap = [];

    lines.forEach((rawLine, i) => {

        const isLast = i === lines.length - 1;
        const hardBreak = HARD_BREAK_PATTERN.test(rawLine);
        const line = hardBreak ? rawLine.replace(HARD_BREAK_PATTERN, "") : rawLine;

        for (let j = 0; j < line.length; j++)
            lineMap.push(startLine + i);

        text += line;

        if (!isLast) {
            text += hardBreak ? HARD_BREAK_MARKER : " ";
            lineMap.push(startLine + i);
        }
    });

    return { text, lineMap };
}

const StrongParser = {

    name: "strong",

    match(cursor) {
        return cursor.startsWith("**");
    },

    parse(cursor) {

        const end = cursor.text.indexOf("**", cursor.pos + 2);

        if (end === -1)
            throw new Error(`Missing closing ** at line ${cursor.lineAt(cursor.pos) + 1}, position ${cursor.pos}`);

        const content = cursor.text.slice(cursor.pos + 2, end);
        const contentLineMap = cursor.lineMap.slice(cursor.pos + 2, end);

        cursor.pos = end + 2;

        return {
            type: "strong",
            children: parseInline(content, contentLineMap)
        };
    }

};

const EmphasisParser = {

    name: "emphasis",

    match(cursor) {
        return cursor.peek() === "*";
    },

    parse(cursor) {

        const end = cursor.text.indexOf("*", cursor.pos + 1);

        if (end === -1)
            throw new Error(`Missing closing * at line ${cursor.lineAt(cursor.pos) + 1}, position ${cursor.pos}`);

        const content = cursor.text.slice(cursor.pos + 1, end);
        const contentLineMap = cursor.lineMap.slice(cursor.pos + 1, end);

        cursor.pos = end + 1;

        return {
            type: "emphasis",
            children: parseInline(content, contentLineMap)
        };
    }

};

const EscapeParser = {

    name: "escape",

    match(cursor) {
        return cursor.peek() === "\\";
    },

    parse(cursor) {

        const hasNext = cursor.pos + 1 < cursor.text.length;
        const text = hasNext ? cursor.text[cursor.pos + 1] : "\\";

        cursor.pos += hasNext ? 2 : 1;

        return {
            type: "text",
            text
        };
    }

};

const LineBreakParser = {

    name: "lineBreak",

    match(cursor) {
        return cursor.peek() === HARD_BREAK_MARKER;
    },

    parse(cursor) {
        cursor.pos++;
        return { type: "lineBreak" };
    }

};

const InlineCodeParser = {

    name: "inlineCode",

    match(cursor) {
        return cursor.peek() === "`";
    },

    parse(cursor) {

        const end = cursor.text.indexOf("`", cursor.pos + 1);

        if (end === -1)
            throw new Error(`Missing closing \` at line ${cursor.lineAt(cursor.pos) + 1}, position ${cursor.pos}`);

        const code = cursor.text.slice(cursor.pos + 1, end);

        cursor.pos = end + 1;

        return {
            type: "inlineCode",
            text: code
        };
    }

};

// Finds the close marker that matches the open marker this cursor just
// consumed, treating a further nested open marker (same tag) as opening
// another level — same idea as balanced-bracket matching, scoped to just
// this tag name so an unrelated tag (e.g. a [bg] fully inside an [fg])
// doesn't affect depth.
function findMatchingClose(text, start, openMarker, closeMarker) {
    let depth = 1;
    let i = start;

    while (i < text.length) {
        const nextOpen = text.indexOf(openMarker, i);
        const nextClose = text.indexOf(closeMarker, i);

        if (nextClose === -1)
            return -1;

        if (nextOpen !== -1 && nextOpen < nextClose) {
            depth++;
            i = nextOpen + openMarker.length;
        } else {
            depth--;
            if (depth === 0)
                return nextClose;
            i = nextClose + closeMarker.length;
        }
    }

    return -1;
}

function findMatchingCloseTag(text, start, tagName) {
    return findMatchingClose(text, start, `[${tagName}:`, `[/${tagName}]`);
}

function makeColorTagParser(tagName, type) {
    const openMarker = `[${tagName}:`;
    const closeMarker = `[/${tagName}]`;

    return {

        name: type,

        match(cursor) {
            return cursor.startsWith(openMarker);
        },

        parse(cursor) {

            const tagStart = cursor.pos;
            const nameStart = cursor.pos + openMarker.length;
            const nameEnd = cursor.text.indexOf("]", nameStart);

            if (nameEnd === -1)
                throw new Error(`Missing closing "]" for ${openMarker}...] at line ${cursor.lineAt(tagStart) + 1}, position ${tagStart}`);

            const color = cursor.text.slice(nameStart, nameEnd);
            const contentStart = nameEnd + 1;
            const closeStart = findMatchingCloseTag(cursor.text, contentStart, tagName);

            if (closeStart === -1)
                throw new Error(`Missing closing ${closeMarker} at line ${cursor.lineAt(tagStart) + 1}, position ${tagStart}`);

            const content = cursor.text.slice(contentStart, closeStart);
            const contentLineMap = cursor.lineMap.slice(contentStart, closeStart);

            cursor.pos = closeStart + closeMarker.length;

            return {
                type,
                color,
                children: parseInline(content, contentLineMap)
            };
        }

    };
}

const ColorFgParser = makeColorTagParser("fg", "colorFg");
const ColorBgParser = makeColorTagParser("bg", "colorBg");

function makeSimpleTagParser(tagName, type) {
    const openMarker = `[${tagName}]`;
    const closeMarker = `[/${tagName}]`;

    return {

        name: type,

        match(cursor) {
            return cursor.startsWith(openMarker);
        },

        parse(cursor) {

            const tagStart = cursor.pos;
            const contentStart = tagStart + openMarker.length;
            const closeStart = findMatchingClose(cursor.text, contentStart, openMarker, closeMarker);

            if (closeStart === -1)
                throw new Error(`Missing closing ${closeMarker} at line ${cursor.lineAt(tagStart) + 1}, position ${tagStart}`);

            const content = cursor.text.slice(contentStart, closeStart);
            const contentLineMap = cursor.lineMap.slice(contentStart, closeStart);

            cursor.pos = closeStart + closeMarker.length;

            return {
                type,
                children: parseInline(content, contentLineMap)
            };
        }

    };
}

const BoldTagParser = makeSimpleTagParser("b", "strong");
const ItalicTagParser = makeSimpleTagParser("i", "emphasis");
const UnderlineParser = makeSimpleTagParser("u", "underline");
const StrikethroughParser = makeSimpleTagParser("s", "strikethrough");

const INPUT_MARKER = "[input:";

const InputParser = {

    name: "input",

    match(cursor) {
        return cursor.startsWith(INPUT_MARKER);
    },

    parse(cursor) {

        const tagStart = cursor.pos;
        const nameStart = cursor.pos + INPUT_MARKER.length;
        const nameEnd = cursor.text.indexOf("]", nameStart);

        if (nameEnd === -1)
            throw new Error(`Missing closing "]" for ${INPUT_MARKER}...] at line ${cursor.lineAt(tagStart) + 1}, position ${tagStart}`);

        cursor.pos = nameEnd + 1;

        return {
            type: "input",
            name: cursor.text.slice(nameStart, nameEnd)
        };
    }

};

const TEXTAREA_MARKER = "[textarea:";

const TextareaParser = {

    name: "textarea",

    match(cursor) {
        return cursor.startsWith(TEXTAREA_MARKER);
    },

    parse(cursor) {

        const tagStart = cursor.pos;
        const nameStart = cursor.pos + TEXTAREA_MARKER.length;
        const nameEnd = cursor.text.indexOf("]", nameStart);

        if (nameEnd === -1)
            throw new Error(`Missing closing "]" for ${TEXTAREA_MARKER}...] at line ${cursor.lineAt(tagStart) + 1}, position ${tagStart}`);

        cursor.pos = nameEnd + 1;

        return {
            type: "textarea",
            name: cursor.text.slice(nameStart, nameEnd)
        };
    }

};

const ACTION_MARKER = "[action:";

const ActionParser = {

    name: "action",

    match(cursor) {
        return cursor.startsWith(ACTION_MARKER);
    },

    parse(cursor) {

        const tagStart = cursor.pos;
        const bodyStart = cursor.pos + ACTION_MARKER.length;
        const bodyEnd = cursor.text.indexOf("]", bodyStart);

        if (bodyEnd === -1)
            throw new Error(`Missing closing "]" for ${ACTION_MARKER}...] at line ${cursor.lineAt(tagStart) + 1}, position ${tagStart}`);

        const body = cursor.text.slice(bodyStart, bodyEnd);
        const separator = body.indexOf("|");

        if (separator === -1)
            throw new Error(`Missing "|label" in ${ACTION_MARKER}${body}] at line ${cursor.lineAt(tagStart) + 1}, position ${tagStart}`);

        cursor.pos = bodyEnd + 1;

        return {
            type: "action",
            id: body.slice(0, separator),
            label: body.slice(separator + 1)
        };
    }

};

const LINK_PATTERN = /^\[([^\]]*)\]\(([^)]*)\)/;
const URL_SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;
const URL_EXPR_PATTERN = /^\{(.*)\}$/;

const LinkParser = {

    name: "link",

    match(cursor) {
        return LINK_PATTERN.test(cursor.text.slice(cursor.pos));
    },

    parse(cursor) {

        const [full, label, url] = cursor.text.slice(cursor.pos).match(LINK_PATTERN);
        const labelStart = cursor.pos + 1;
        const labelEnd = labelStart + label.length;
        const contentLineMap = cursor.lineMap.slice(labelStart, labelEnd);

        cursor.pos += full.length;

        // A URL that's *entirely* one `{expr}` (e.g. a search result's
        // `({doc.path})`) is evaluated against state at render time instead
        // of being a literal address — see collectFocusables/renderInlineNodeAnsi.
        const urlExprMatch = url.match(URL_EXPR_PATTERN);

        return {
            type: "link",
            ...(urlExprMatch ? { urlExpr: parseExpression(urlExprMatch[1]) } : { url }),
            external: urlExprMatch ? false : URL_SCHEME_PATTERN.test(url),
            children: parseInline(label, contentLineMap)
        };
    }

};

const ExpressionParser = {

    name: "expr",

    match(cursor) {
        return cursor.peek() === "{";
    },

    parse(cursor) {

        const exprStart = cursor.pos;
        const end = cursor.text.indexOf("}", cursor.pos + 1);

        if (end === -1)
            throw new Error(`Missing closing "}" at line ${cursor.lineAt(exprStart) + 1}, position ${exprStart}`);

        const source = cursor.text.slice(cursor.pos + 1, end);

        cursor.pos = end + 1;

        try {
            return { type: "expr", source, node: parseExpression(source) };
        } catch (err) {
            throw new Error(`${err.message} (line ${cursor.lineAt(exprStart) + 1}, position ${exprStart})`);
        }
    }

};

const specialInlineParsers = [
    EscapeParser,
    LineBreakParser,
    StrongParser,
    EmphasisParser,
    BoldTagParser,
    ItalicTagParser,
    UnderlineParser,
    StrikethroughParser,
    InlineCodeParser,
    ColorFgParser,
    ColorBgParser,
    InputParser,
    TextareaParser,
    ActionParser,
    LinkParser,
    ExpressionParser
];

const TextParser = {

    name: "text",

    match() {
        return true;
    },

    parse(cursor) {

        const start = cursor.pos;

        while (!cursor.eof()) {

            if (specialInlineParsers.some(p => p.match(cursor)))
                break;

            cursor.pos++;
        }

        return {
            type: "text",
            text: cursor.text.slice(start, cursor.pos)
        };
    }

};

const inlineParsers = [...specialInlineParsers, TextParser];

function parseInline(text, lineMap) {

    const cursor = {
        text,
        lineMap,
        pos: 0,

        eof() {
            return this.pos >= this.text.length;
        },

        peek() {
            return this.text[this.pos];
        },

        startsWith(value) {
            return this.text.startsWith(value, this.pos);
        },

        lineAt(pos) {
            return this.lineMap[Math.min(pos, this.lineMap.length - 1)];
        }
    };

    const children = [];

    while (!cursor.eof()) {

        const parser = inlineParsers.find(p => p.match(cursor));

        if (!parser)
            throw new Error(`Unexpected character "${cursor.peek()}" at line ${cursor.lineAt(cursor.pos) + 1}, position ${cursor.pos}`);

        children.push(parser.parse(cursor));
    }

    return children;
}

const blockParsers = [...specialBlockParsers, ParagraphParser];

function parseBlocks(cursor) {

    const children = [];

    while (!cursor.eof()) {

        if (cursor.peek().trim() === "") {
            cursor.next();
            continue;
        }

        const parser = blockParsers.find(p => p.match(cursor));

        if (!parser)
            throw new Error(`Unexpected line ${cursor.line + 1}: "${cursor.peek()}"`);

        children.push(parser.parse(cursor));
    }

    return children;
}

export function parseDocument(text) {
    const { frontmatter, body } = parseFrontmatter(text);

    const document = {
        type: "document",
        model: frontmatter.model,
        children: parseBlocks(new Cursor(body))
    };

    if (frontmatter.title !== undefined)
        document.title = frontmatter.title;

    return document;
}