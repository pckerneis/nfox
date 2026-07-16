import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { parseFrontmatter } from "../src/frontmatter.js";

describe("parseFrontmatter", () => {

    test("returns an empty object when there is no frontmatter block", () => {
        const { frontmatter, body } = parseFrontmatter("# Hello");
        assert.deepEqual(frontmatter, {});
        assert.equal(body, "# Hello");
    });

    test("parses a title alongside other top-level fields", () => {
        const text = [
            "---",
            "title: widget reference",
            "rows: 2",
            "presses: 0",
            "name: you",
            "---",
            "# widget reference"
        ].join("\n");

        const { frontmatter, body } = parseFrontmatter(text);

        assert.deepEqual(frontmatter, {
            title: "widget reference",
            rows: 2,
            presses: 0,
            name: "you"
        });
        assert.equal(body, "# widget reference");
    });

    test("coerces numbers and booleans, leaves other scalars as strings", () => {
        const text = [
            "---",
            "count: 3.5",
            "enabled: true",
            "disabled: false",
            "label: hello",
            "---",
            ""
        ].join("\n");

        const { frontmatter } = parseFrontmatter(text);

        assert.deepEqual(frontmatter, {
            count: 3.5,
            enabled: true,
            disabled: false,
            label: "hello"
        });
    });

    test("strips matching quotes from a quoted scalar", () => {
        const text = ['---', 'title: "quoted title"', '---', ''].join("\n");
        const { frontmatter } = parseFrontmatter(text);
        assert.equal(frontmatter.title, "quoted title");
    });

    test("defaults to an empty object when no frontmatter fields are present", () => {
        const text = ["---", "---", "body"].join("\n");
        const { frontmatter } = parseFrontmatter(text);
        assert.deepEqual(frontmatter, {});
    });

    test("falls back to no frontmatter when the opening \"---\" has no closing fence (e.g. a leading hr)", () => {
        const { frontmatter, body } = parseFrontmatter("---\ntitle: oops\n");
        assert.deepEqual(frontmatter, {});
        assert.equal(body, "---\ntitle: oops\n");
    });

    test("parses a flat array of numbers", () => {
        const text = ["---", "body: [255, 254, 253, 252]", "---", ""].join("\n");
        const { frontmatter } = parseFrontmatter(text);
        assert.deepEqual(frontmatter, { body: [255, 254, 253, 252] });
    });

    test("parses an empty array", () => {
        const text = ["---", "items: []", "---", ""].join("\n");
        const { frontmatter } = parseFrontmatter(text);
        assert.deepEqual(frontmatter, { items: [] });
    });

    test("parses an array of mixed scalars, including quoted strings with commas", () => {
        const text = ["---", 'items: [1, true, "a, b", hello]', "---", ""].join("\n");
        const { frontmatter } = parseFrontmatter(text);
        assert.deepEqual(frontmatter, { items: [1, true, "a, b", "hello"] });
    });

    test("parses a nested array", () => {
        const text = ["---", "grid: [[1, 2], [3, 4]]", "---", ""].join("\n");
        const { frontmatter } = parseFrontmatter(text);
        assert.deepEqual(frontmatter, { grid: [[1, 2], [3, 4]] });
    });

    test("array field can sit alongside other fields", () => {
        const text = ["---", "body: [1, 2]", "score: 0", "---", ""].join("\n");
        const { frontmatter } = parseFrontmatter(text);
        assert.deepEqual(frontmatter, { body: [1, 2], score: 0 });
    });

    test("carries author-defined top-level fields through alongside title, for querying and state", () => {
        const text = [
            "---",
            "title: some doc",
            "status: verified",
            "tag: bug",
            "count: 0",
            "---",
            ""
        ].join("\n");

        const { frontmatter } = parseFrontmatter(text);

        assert.deepEqual(frontmatter, {
            title: "some doc",
            status: "verified",
            tag: "bug",
            count: 0
        });
    });

    test("throws on a malformed frontmatter line", () => {
        assert.throws(
            () => parseFrontmatter("---\nnot a key line\n---\n"),
            /Invalid frontmatter line/
        );
    });

});
