import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_THEME, collectThemes, resolveThemeStyle } from "../src/theme.js";

describe("collectThemes", () => {

    test("seeds a fresh registry with the builtin default theme", () => {
        const themes = collectThemes([]);
        assert.deepEqual(themes, { default: DEFAULT_THEME });
    });

    test("collects a top-level @theme declaration", () => {
        const themes = collectThemes([{ type: "theme", name: "foo", roles: { button: { fg: 15, bg: 4, bold: false, italic: false, underline: false, strikethrough: false, reverse: false } } }]);
        assert.deepEqual(themes.foo, { button: { fg: 15, bg: 4, bold: false, italic: false, underline: false, strikethrough: false, reverse: false } });
    });

    test("an override of \"default\" replaces the builtin table entirely", () => {
        const themes = collectThemes([{ type: "theme", name: "default", roles: { text: { fg: 7, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false } } }]);
        assert.deepEqual(themes.default, { text: { fg: 7, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false } });
    });

    test("collects a @theme nested inside a quote", () => {
        const themes = collectThemes([{
            type: "quote",
            children: [{ type: "theme", name: "nested", roles: { quote: { fg: 1, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false } } }]
        }]);
        assert.deepEqual(themes.nested, { quote: { fg: 1, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false } });
    });

    test("collects a @theme nested inside a conditional's consequent and alternate", () => {
        const themes = collectThemes([{
            type: "conditional",
            test: {},
            consequent: [{ type: "theme", name: "yes", roles: {} }],
            alternate: [{ type: "theme", name: "no", roles: {} }]
        }]);
        assert.deepEqual(themes.yes, {});
        assert.deepEqual(themes.no, {});
    });

    test("does not mutate DEFAULT_THEME across calls", () => {
        collectThemes([{ type: "theme", name: "default", roles: { text: { fg: 7, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false } } }]);
        assert.deepEqual(DEFAULT_THEME.text, { fg: null, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false });
    });

});

describe("resolveThemeStyle", () => {

    test("resolves a role defined in the active theme", () => {
        const theme = { button: { fg: 15, bg: 4, bold: true, italic: false, underline: false, strikethrough: false, reverse: false } };
        assert.deepEqual(resolveThemeStyle(theme, "button"), { fg: 15, bg: 4, bold: true, italic: false, underline: false, strikethrough: false, reverse: false });
    });

    test("falls back to the builtin default theme's entry for a role the active theme doesn't define", () => {
        const theme = { button: { fg: 15, bg: 4, bold: true, italic: false, underline: false, strikethrough: false, reverse: false } };
        assert.deepEqual(resolveThemeStyle(theme, "hr"), DEFAULT_THEME.hr);
    });

    test("falls back to an unstyled spec when there is no active theme at all", () => {
        assert.deepEqual(resolveThemeStyle(undefined, "button"), DEFAULT_THEME.button);
    });

    test("falls back to an unstyled spec for a role neither the active nor default theme define", () => {
        assert.deepEqual(resolveThemeStyle({}, "not-a-real-role"), { fg: null, bg: null, bold: false, italic: false, underline: false, strikethrough: false, reverse: false });
    });

});
