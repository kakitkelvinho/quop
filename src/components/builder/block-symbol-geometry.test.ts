import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { blockSymbolStrokes } from "./block-symbol-geometry.ts";
import { BLOCK_SYMBOLS } from "./types.ts";

describe("Block symbol strokes", () => {
  for (const symbol of BLOCK_SYMBOLS) {
    it(`${symbol} has drawable strokes with finite coordinates`, () => {
      const strokes = blockSymbolStrokes(symbol);
      assert.ok(strokes.length > 0);
      for (const stroke of strokes) {
        assert.ok(stroke.length >= 2);
        assert.ok(stroke.every((point) => point.every(Number.isFinite)));
      }
    });
  }
  for (const symbol of ["low-pass", "high-pass", "band-pass"] as const) {
    it(`${symbol} draws all three waves across the filter symbol`, () => {
      const waves = blockSymbolStrokes(symbol).slice(1, 4);
      assert.equal(waves.length, 3);
      for (const [index, wave] of waves.entries()) {
        assert.deepEqual(wave[0], [-18, -10 + index * 10, 0]);
        assert.equal(wave.at(-1)![0], 18);
      }
    });
  }
});
