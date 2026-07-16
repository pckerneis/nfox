import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
    parseExpression,
    evaluate,
    parseStatement,
    parseStatements,
    executeStatement,
    executeStatements
} from "../src/expr.js";

function evalExpr(text, state = {}) {
    return evaluate(parseExpression(text), state);
}

describe("parseExpression / evaluate - literals and identifiers", () => {

    test("evaluates a number literal", () => {
        assert.equal(evalExpr("42"), 42);
    });

    test("evaluates a decimal number literal", () => {
        assert.equal(evalExpr("3.5"), 3.5);
    });

    test("evaluates a string literal", () => {
        assert.equal(evalExpr('"hello"'), "hello");
    });

    test("decodes \\n, \\t, \\\", and \\\\ escapes in a string literal", () => {
        assert.equal(evalExpr('"a\\nb"'), "a\nb");
        assert.equal(evalExpr('"a\\tb"'), "a\tb");
        assert.equal(evalExpr('"a\\"b"'), 'a"b');
        assert.equal(evalExpr('"a\\\\b"'), "a\\b");
    });

    test("evaluates true and false", () => {
        assert.equal(evalExpr("true"), true);
        assert.equal(evalExpr("false"), false);
    });

    test("resolves an identifier from state", () => {
        assert.equal(evalExpr("rows", { rows: 4 }), 4);
    });

    test("throws on an unknown identifier", () => {
        assert.throws(() => evalExpr("nope", {}), /Unknown identifier "nope"/);
    });

    test("evaluates null", () => {
        assert.equal(evalExpr("null"), null);
    });

});

describe("parseExpression / evaluate - arithmetic and precedence", () => {

    test("adds two numbers", () => {
        assert.equal(evalExpr("2 + 2"), 4);
    });

    test("applies standard precedence: * before +", () => {
        assert.equal(evalExpr("2 + 3 * 4"), 14);
    });

    test("parens override precedence", () => {
        assert.equal(evalExpr("(2 + 3) * 4"), 20);
    });

    test("supports subtraction, division, and modulo", () => {
        assert.equal(evalExpr("10 - 3"), 7);
        assert.equal(evalExpr("10 / 4"), 2.5);
        assert.equal(evalExpr("10 % 3"), 1);
    });

    test("supports unary minus and negation", () => {
        assert.equal(evalExpr("-5 + 2"), -3);
        assert.equal(evalExpr("!true"), false);
    });

    test("evaluates an expression against multiple state fields", () => {
        assert.equal(evalExpr("rows * 2", { rows: 3 }), 6);
    });

});

describe("parseExpression / evaluate - comparisons and logic", () => {

    test("evaluates equality and inequality", () => {
        assert.equal(evalExpr("1 == 1"), true);
        assert.equal(evalExpr('"a" != "b"'), true);
    });

    test("evaluates relational operators", () => {
        assert.equal(evalExpr("presses > 0", { presses: 1 }), true);
        assert.equal(evalExpr("presses > 0", { presses: 0 }), false);
        assert.equal(evalExpr("3 <= 3"), true);
    });

    test("evaluates && and ||", () => {
        assert.equal(evalExpr("true && false"), false);
        assert.equal(evalExpr("true || false"), true);
    });

    test("evaluates a ternary expression", () => {
        assert.equal(evalExpr('presses > 0 ? "yes" : "no"', { presses: 1 }), "yes");
        assert.equal(evalExpr('presses > 0 ? "yes" : "no"', { presses: 0 }), "no");
    });

    test("ternary branches can nest further ternaries", () => {
        assert.equal(evalExpr("true ? false ? 1 : 2 : 3"), 2);
    });

});

describe("parseExpression / evaluate - function calls", () => {

    test("calls floor, ceil, round, and abs", () => {
        assert.equal(evalExpr("floor(1.9)"), 1);
        assert.equal(evalExpr("ceil(1.1)"), 2);
        assert.equal(evalExpr("round(1.5)"), 2);
        assert.equal(evalExpr("abs(-5)"), 5);
    });

    test("calls min and max with multiple arguments", () => {
        assert.equal(evalExpr("min(3, 1, 2)"), 1);
        assert.equal(evalExpr("max(3, 1, 2)"), 3);
    });

    test("calls trigonometric and other math builtins", () => {
        assert.equal(evalExpr("sin(0)"), 0);
        assert.equal(evalExpr("cos(0)"), 1);
        assert.equal(evalExpr("tan(0)"), 0);
        assert.equal(evalExpr("atan2(0, 1)"), 0);
        assert.equal(evalExpr("sqrt(9)"), 3);
        assert.equal(evalExpr("pow(2, 3)"), 8);
        assert.equal(evalExpr("log(1)"), 0);
        assert.equal(evalExpr("exp(0)"), 1);
    });

    test("charAt indexes into a string", () => {
        assert.equal(evalExpr('charAt("abc", 1)'), "b");
    });

    test("evaluates a nested call with an expression argument", () => {
        assert.equal(evalExpr("floor(x / 4 + frame / 10)", { x: 9, frame: 12 }), 3);
    });

    test("throws on an unknown function", () => {
        assert.throws(() => evalExpr("bogus(1)"), /Unknown function "bogus"/);
    });

});

describe("parseExpression / evaluate - member access", () => {

    test("reads a property off a state object", () => {
        assert.equal(evalExpr("doc.title", { doc: { title: "hello" } }), "hello");
    });

    test("chains through nested objects", () => {
        assert.equal(evalExpr("a.b.c", { a: { b: { c: 42 } } }), 42);
    });

    test("array.length works via member access, with no dedicated function", () => {
        assert.equal(evalExpr("docs.length", { docs: [] }), 0);
        assert.equal(evalExpr("docs.length", { docs: [1, 2, 3] }), 3);
    });

    test("returns undefined for a missing property rather than throwing", () => {
        assert.equal(evalExpr("doc.missing", { doc: {} }), undefined);
    });

    test("throws when a property name is missing after a dot", () => {
        assert.throws(() => parseExpression("doc."), /Expected a property name/);
    });

});

describe("parseExpression / evaluate - arrays", () => {

    test("evaluates an array literal", () => {
        assert.deepEqual(evalExpr("[1, 2, 3]"), [1, 2, 3]);
    });

    test("evaluates an empty array literal", () => {
        assert.deepEqual(evalExpr("[]"), []);
    });

    test("array literal elements can be arbitrary expressions", () => {
        assert.deepEqual(evalExpr("[1 + 1, x ? 2 : 3, [4]]", { x: false }), [2, 3, [4]]);
    });

    test("indexes into an array by position", () => {
        assert.equal(evalExpr("body[0]", { body: [10, 20, 30] }), 10);
        assert.equal(evalExpr("body[2]", { body: [10, 20, 30] }), 30);
    });

    test("index expression can itself be computed", () => {
        assert.equal(evalExpr("body[i + 1]", { body: [10, 20, 30], i: 1 }), 30);
    });

    test("returns undefined for an out-of-range index rather than throwing", () => {
        assert.equal(evalExpr("body[9]", { body: [1, 2] }), undefined);
    });

    test("chains index and member access", () => {
        assert.equal(evalExpr("body[0].length", { body: [[1, 2, 3]] }), 3);
    });

    test("throws when a closing bracket is missing", () => {
        assert.throws(() => parseExpression("body[0"), /Expected "\]"/);
    });

    test("head, tail, and last", () => {
        assert.equal(evalExpr("head(body)", { body: [1, 2, 3] }), 1);
        assert.deepEqual(evalExpr("tail(body)", { body: [1, 2, 3] }), [2, 3]);
        assert.equal(evalExpr("last(body)", { body: [1, 2, 3] }), 3);
    });

    test("push, pop, and prepend return new arrays without mutating the original", () => {
        const body = [1, 2, 3];
        assert.deepEqual(evalExpr("push(body, 4)", { body }), [1, 2, 3, 4]);
        assert.deepEqual(evalExpr("pop(body)", { body }), [1, 2]);
        assert.deepEqual(evalExpr("prepend(body, 0)", { body }), [0, 1, 2, 3]);
        assert.deepEqual(body, [1, 2, 3]);
    });

    test("concat joins two arrays", () => {
        assert.deepEqual(evalExpr("concat(a, b)", { a: [1, 2], b: [3, 4] }), [1, 2, 3, 4]);
    });

    test("includes checks membership", () => {
        assert.equal(evalExpr("includes(body, 2)", { body: [1, 2, 3] }), true);
        assert.equal(evalExpr("includes(body, 9)", { body: [1, 2, 3] }), false);
    });

    test("slice returns a sub-array, with an optional end", () => {
        assert.deepEqual(evalExpr("slice(body, 1)", { body: [1, 2, 3, 4] }), [2, 3, 4]);
        assert.deepEqual(evalExpr("slice(body, 1, 3)", { body: [1, 2, 3, 4] }), [2, 3]);
    });

    test("array.length works via member access", () => {
        assert.equal(evalExpr("body.length", { body: [1, 2, 3] }), 3);
    });

});

describe("parseExpression / evaluate - query plan builders", () => {

    test("query() is the empty plan", () => {
        assert.deepEqual(evalExpr("query()"), []);
    });

    test("filterBy appends a filter tuple without mutating its argument", () => {
        const q = [];
        assert.deepEqual(evalExpr('filterBy(q, "status", "==", "verified")', { q }),
            [["filter", "status", "==", "verified"]]);
        assert.deepEqual(q, []);
    });

    test("sortBy, limit, and offset append their own tuples", () => {
        assert.deepEqual(evalExpr('sortBy(q, "updated", "desc")', { q: [] }), [["sort", "updated", "desc"]]);
        assert.deepEqual(evalExpr("limit(q, 20)", { q: [] }), [["limit", 20]]);
        assert.deepEqual(evalExpr("offset(q, 5)", { q: [] }), [["offset", 5]]);
    });

    test("chaining builders composes a plan step by step", () => {
        const plan = evalExpr(
            'limit(sortBy(filterBy(query(), "status", "==", "verified"), "updated", "desc"), 10)'
        );
        assert.deepEqual(plan, [
            ["filter", "status", "==", "verified"],
            ["sort", "updated", "desc"],
            ["limit", 10]
        ]);
    });

    test("union wraps two plans in a single union tuple", () => {
        const verified = [["filter", "status", "==", "verified"]];
        const draft = [["filter", "status", "==", "draft"]];
        assert.deepEqual(evalExpr("union(verified, draft)", { verified, draft }), [
            ["union", verified, draft]
        ]);
    });

});

describe("parseExpression - error handling", () => {

    test("throws on an unterminated string", () => {
        assert.throws(() => parseExpression('"unterminated'), /Unterminated string/);
    });

    test("throws on an unexpected character", () => {
        assert.throws(() => parseExpression("1 & 2"), /Unexpected character/);
    });

    test("throws on trailing content after a valid expression", () => {
        assert.throws(() => parseExpression("1 + 2 3"), /Unexpected trailing content/);
    });

    test("throws on a missing closing paren", () => {
        assert.throws(() => parseExpression("(1 + 2"), /Expected "\)"/);
    });

});

describe("statements", () => {

    test("parses a plain assignment", () => {
        const stmt = parseStatement("rows = 3");
        assert.equal(stmt.type, "assign");
        assert.equal(stmt.name, "rows");
        assert.equal(stmt.op, "=");
    });

    test("throws on an invalid statement", () => {
        assert.throws(() => parseStatement("not a statement"), /Invalid statement/);
    });

    test("executeStatement applies +=, -=, *=, /=, and =", () => {
        const state = { rows: 2 };
        executeStatement(parseStatement("rows += 1"), state);
        assert.equal(state.rows, 3);
        executeStatement(parseStatement("rows -= 2"), state);
        assert.equal(state.rows, 1);
        executeStatement(parseStatement("rows *= 5"), state);
        assert.equal(state.rows, 5);
        executeStatement(parseStatement("rows /= 2"), state);
        assert.equal(state.rows, 2.5);
        executeStatement(parseStatement("rows = 10"), state);
        assert.equal(state.rows, 10);
    });

    test("parseStatements/executeStatements runs one statement per non-blank line, in order", () => {
        const state = { presses: 0 };
        const statements = parseStatements("presses += 1\n\npresses += 1");
        assert.equal(statements.length, 2);
        executeStatements(statements, state);
        assert.equal(state.presses, 2);
    });

    test("a later statement sees an earlier statement's mutation", () => {
        const state = { rows: 1 };
        executeStatements(parseStatements("rows += 1\nrows += rows"), state);
        assert.equal(state.rows, 4);
    });

    test("parses a bare call as a call statement", () => {
        const stmt = parseStatement('create(name, "body")');
        assert.equal(stmt.type, "call");
        assert.equal(stmt.name, "create");
        assert.equal(stmt.args.length, 2);
    });

    test("executeStatement dispatches a call statement to the matching effect, evaluating its args against state", () => {
        const state = { name: "note" };
        const calls = [];
        executeStatement(parseStatement('create(name, "hello " + name)'), state, {
            create: (...args) => calls.push(args)
        });
        assert.deepEqual(calls, [["note", "hello note"]]);
    });

    test("executeStatement throws on a call statement with no matching effect", () => {
        assert.throws(() => executeStatement(parseStatement("create(1)"), {}), /Unknown action "create"/);
    });

    test("an assignment whose right-hand side is a bare call dispatches to the matching effect and stores its return value", () => {
        const state = { query: "cat" };
        executeStatement(parseStatement("docs = search(query)"), state, {
            search: q => [{ title: q.toUpperCase() }]
        });
        assert.deepEqual(state.docs, [{ title: "CAT" }]);
    });

    test("an assignment whose right-hand side is a call with no matching effect falls back to pure evaluate", () => {
        const state = {};
        executeStatement(parseStatement("x = floor(1.9)"), state, {});
        assert.equal(state.x, 1);
    });

});
