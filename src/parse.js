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

            if (
                line.trim() === "" ||
                HEADING_PATTERN.test(line) ||
                line.startsWith("```") ||
                line.trim() === "---" ||
                line.startsWith(">")
            )
                break;

            lines.push(cursor.next());
        }

        return {
            type: "paragraph",
            children: parseInline(lines.join(" "), buildLineMap(lines, startLine))
        };
    }

};

function buildLineMap(lines, startLine) {

    const map = [];

    lines.forEach((line, i) => {

        for (let j = 0; j < line.length; j++)
            map.push(startLine + i);

        if (i < lines.length - 1)
            map.push(startLine + i);
    });

    return map;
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

const TextParser = {

    name: "text",

    match() {
        return true;
    },

    parse(cursor) {

        const start = cursor.pos;

        while (!cursor.eof()) {

            if (
                cursor.startsWith("**") ||
                cursor.peek() === "*" ||
                cursor.peek() === "`" ||
                cursor.peek() === "\\"
            )
                break;

            cursor.pos++;
        }

        return {
            type: "text",
            text: cursor.text.slice(start, cursor.pos)
        };
    }

};

const inlineParsers = [
    EscapeParser,
    StrongParser,
    EmphasisParser,
    InlineCodeParser,
    TextParser
];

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

const blockParsers = [
    HeadingParser,
    HrParser,
    CodeBlockParser,
    QuoteParser,
    ParagraphParser,
];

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
    return {
        type: "document",
        children: parseBlocks(new Cursor(text))
    };
}