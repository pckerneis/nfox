// A tiny expression language for `{expr}` interpolation, table cells, canvas
// cell formulas, and `@if` conditions — plus a one-statement-per-line
// assignment form for `@on ... @end` handler bodies. Hand-rolled to match
// the rest of the parser: no dependencies, same tokenize/recursive-descent
// shape as parse.js's inline parsers.

const TWO_CHAR_OPS = ["==", "!=", "<=", ">=", "&&", "||"];
const ONE_CHAR_OPS = "+-*/%<>!?:(),";

function tokenize(text) {
    const tokens = [];
    let i = 0;

    while (i < text.length) {
        const ch = text[i];

        if (/\s/.test(ch)) {
            i++;
            continue;
        }

        if (/[0-9]/.test(ch)) {
            const start = i;
            while (i < text.length && /[0-9.]/.test(text[i])) i++;
            tokens.push({ type: "num", value: Number(text.slice(start, i)) });
            continue;
        }

        if (ch === '"') {
            const end = text.indexOf('"', i + 1);
            if (end === -1) throw new Error(`Unterminated string in expression: "${text}"`);
            tokens.push({ type: "str", value: text.slice(i + 1, end) });
            i = end + 1;
            continue;
        }

        if (/[A-Za-z_]/.test(ch)) {
            const start = i;
            while (i < text.length && /[A-Za-z0-9_]/.test(text[i])) i++;
            tokens.push({ type: "ident", value: text.slice(start, i) });
            continue;
        }

        const two = text.slice(i, i + 2);
        if (TWO_CHAR_OPS.includes(two)) {
            tokens.push({ type: "op", value: two });
            i += 2;
            continue;
        }

        if (ONE_CHAR_OPS.includes(ch)) {
            tokens.push({ type: "op", value: ch });
            i++;
            continue;
        }

        throw new Error(`Unexpected character "${ch}" in expression: "${text}"`);
    }

    tokens.push({ type: "eof", value: null });
    return tokens;
}

const BINARY_LEVELS = [
    ["||"],
    ["&&"],
    ["==", "!="],
    ["<", "<=", ">", ">="],
    ["+", "-"],
    ["*", "/", "%"]
];

export function parseExpression(text) {
    const tokens = tokenize(text);
    let pos = 0;

    const peek = () => tokens[pos];
    const next = () => tokens[pos++];
    const atOp = value => peek().type === "op" && peek().value === value;

    function expectOp(value) {
        if (!atOp(value)) throw new Error(`Expected "${value}" in expression: "${text}"`);
        return next();
    }

    function parseTernary() {
        const test = parseBinary(0);

        if (atOp("?")) {
            next();
            const consequent = parseTernary();
            expectOp(":");
            const alternate = parseTernary();
            return { type: "ternary", test, consequent, alternate };
        }

        return test;
    }

    function parseBinary(level) {
        if (level >= BINARY_LEVELS.length)
            return parseUnary();

        let left = parseBinary(level + 1);

        while (peek().type === "op" && BINARY_LEVELS[level].includes(peek().value)) {
            const op = next().value;
            const right = parseBinary(level + 1);
            left = { type: "binary", op, left, right };
        }

        return left;
    }

    function parseUnary() {
        if (atOp("!") || atOp("-")) {
            const op = next().value;
            return { type: "unary", op, arg: parseUnary() };
        }

        return parsePrimary();
    }

    function parsePrimary() {
        const token = peek();

        if (token.type === "num") {
            next();
            return { type: "num", value: token.value };
        }

        if (token.type === "str") {
            next();
            return { type: "str", value: token.value };
        }

        if (atOp("(")) {
            next();
            const inner = parseTernary();
            expectOp(")");
            return inner;
        }

        if (token.type === "ident") {
            next();

            if (token.value === "true") return { type: "bool", value: true };
            if (token.value === "false") return { type: "bool", value: false };
            if (token.value === "null") return { type: "null" };

            if (atOp("(")) {
                next();
                const args = [];
                if (!atOp(")")) {
                    args.push(parseTernary());
                    while (atOp(",")) {
                        next();
                        args.push(parseTernary());
                    }
                }
                expectOp(")");
                return { type: "call", name: token.value, args };
            }

            return { type: "ident", name: token.value };
        }

        throw new Error(`Unexpected token in expression: "${text}"`);
    }

    const ast = parseTernary();

    if (peek().type !== "eof")
        throw new Error(`Unexpected trailing content in expression: "${text}"`);

    return ast;
}

const FUNCTIONS = {
    floor: Math.floor,
    ceil: Math.ceil,
    round: Math.round,
    abs: Math.abs,
    sqrt: Math.sqrt,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    atan2: Math.atan2,
    pow: Math.pow,
    log: Math.log,
    exp: Math.exp,
    min: (...args) => Math.min(...args),
    max: (...args) => Math.max(...args),
    charAt: (str, index) => String(str).charAt(index)
};

export function evaluate(node, state = {}) {
    switch (node.type) {
        case "num":
        case "str":
        case "bool":
            return node.value;

        case "null":
            return null;

        case "ident":
            if (!(node.name in state))
                throw new Error(`Unknown identifier "${node.name}"`);
            return state[node.name];

        case "call": {
            const fn = FUNCTIONS[node.name];
            if (!fn) throw new Error(`Unknown function "${node.name}"`);
            return fn(...node.args.map(arg => evaluate(arg, state)));
        }

        case "unary": {
            const value = evaluate(node.arg, state);
            return node.op === "-" ? -value : !value;
        }

        case "binary": {
            const left = evaluate(node.left, state);
            const right = evaluate(node.right, state);
            switch (node.op) {
                case "+": return left + right;
                case "-": return left - right;
                case "*": return left * right;
                case "/": return left / right;
                case "%": return left % right;
                case "==": return left === right;
                case "!=": return left !== right;
                case "<": return left < right;
                case "<=": return left <= right;
                case ">": return left > right;
                case ">=": return left >= right;
                case "&&": return left && right;
                case "||": return left || right;
                default: throw new Error(`Unknown operator "${node.op}"`);
            }
        }

        case "ternary":
            return evaluate(node.test, state)
                ? evaluate(node.consequent, state)
                : evaluate(node.alternate, state);

        default:
            throw new Error(`Unknown expression node type: ${node.type}`);
    }
}

const ASSIGN_PATTERN = /^([A-Za-z_][A-Za-z0-9_]*)\s*(\+=|-=|\*=|\/=|=)\s*(.+)$/;

export function parseStatement(line) {
    const match = line.trim().match(ASSIGN_PATTERN);

    if (!match)
        throw new Error(`Invalid statement: "${line}"`);

    const [, name, op, rest] = match;
    return { type: "assign", name, op, expr: parseExpression(rest) };
}

export function parseStatements(text) {
    return text.split("\n")
        .map(line => line.trim())
        .filter(line => line !== "")
        .map(parseStatement);
}

export function executeStatement(statement, state) {
    const value = evaluate(statement.expr, state);
    switch (statement.op) {
        case "=": state[statement.name] = value; break;
        case "+=": state[statement.name] += value; break;
        case "-=": state[statement.name] -= value; break;
        case "*=": state[statement.name] *= value; break;
        case "/=": state[statement.name] /= value; break;
    }
}

export function executeStatements(statements, state) {
    statements.forEach(statement => executeStatement(statement, state));
}
