import assert from "node:assert/strict";
import { test } from "node:test";

import { MIN_BOX_PX, boxZoomAxes } from "./box-zoom.ts";

test("a box zooms both axes", () => {
  assert.deepEqual(boxZoomAxes(80, -50, false), { x: true, y: true });
});

test("a drag thinner than a few pixels one way zooms the other axis alone", () => {
  assert.deepEqual(boxZoomAxes(80, MIN_BOX_PX - 1, false), { x: true, y: false });
  assert.deepEqual(boxZoomAxes(-(MIN_BOX_PX - 1), 60, false), { x: false, y: true });
});

test("a drag that goes nowhere zooms nothing", () => {
  assert.deepEqual(boxZoomAxes(2, -3, false), { x: false, y: false });
});

test("Shift locks the drag to x, however far the pointer strays in y", () => {
  assert.deepEqual(boxZoomAxes(80, 120, true), { x: true, y: false });
  assert.deepEqual(boxZoomAxes(3, 120, true), { x: false, y: false });
});
