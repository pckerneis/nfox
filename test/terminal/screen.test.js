import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { decodeMouse } from "../../src/terminal/screen.js";

describe("decodeMouse", () => {

    test("returns null for a non-mouse chunk", () => {
        assert.equal(decodeMouse("\x1b[A"), null);
        assert.equal(decodeMouse("a"), null);
    });

    test("decodes a left-button press, converting to 0-based coordinates", () => {
        assert.deepEqual(decodeMouse("\x1b[<0;12;5M"), { x: 11, y: 4, button: "left", action: "down" });
    });

    test("decodes a release as action \"up\"", () => {
        assert.deepEqual(decodeMouse("\x1b[<0;12;5m"), { x: 11, y: 4, button: "left", action: "up" });
    });

    test("decodes middle and right buttons", () => {
        assert.equal(decodeMouse("\x1b[<1;1;1M").button, "middle");
        assert.equal(decodeMouse("\x1b[<2;1;1M").button, "right");
    });

    test("decodes motion-while-held as a drag, keeping the held button", () => {
        assert.deepEqual(decodeMouse("\x1b[<32;20;10M"), { x: 19, y: 9, button: "left", action: "drag" });
        assert.equal(decodeMouse("\x1b[<34;20;10M").button, "right");
    });

    test("decodes wheel events regardless of the trailing M/m", () => {
        assert.deepEqual(decodeMouse("\x1b[<64;1;1M"), { x: 0, y: 0, button: "wheel-up", action: "wheel" });
        assert.deepEqual(decodeMouse("\x1b[<65;1;1M"), { x: 0, y: 0, button: "wheel-down", action: "wheel" });
    });

});
