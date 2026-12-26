import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import fc from "fast-check";
import { fingerSizedBoxes, TOUCH_TARGET_PX } from "./legend-targets.ts";

test("a single row grows to the finger's height about its middle", () => {
  assert.deepEqual(
    fingerSizedBoxes([{ left: 0, top: 50, width: 40, height: 12 }, { left: 50, top: 50, width: 40, height: 12 }], 48),
    [{ left: 0, top: 32, width: 40, height: 48 }, { left: 50, top: 32, width: 40, height: 48 }],
  );
});

test("rows never overlap, and each still covers its drawn entry", () => {
  fc.assert(fc.property(
    fc.integer({ min: 1, max: 6 }), fc.integer({ min: 8, max: 60 }), fc.integer({ min: 0, max: 40 }),
    (rows, height, gap) => {
      const boxes = Array.from({ length: rows }, (_, row) => ({ left: 0, top: row * (height + gap), width: 40, height }));
      const grown = fingerSizedBoxes(boxes, 48);
      grown.forEach((box, row) => {
        assert.ok(box.top <= boxes[row].top && box.top + box.height >= boxes[row].top + height);
        if (row > 0) assert.ok(box.top >= grown[row - 1].top + grown[row - 1].height - 1e-9);
      });
    },
  ));
});

test("the script's touch target is the stylesheet's", () => {
  const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
  assert.equal(css.match(/--touch-target: (\d+)px;/)?.[1], String(TOUCH_TARGET_PX));
});
