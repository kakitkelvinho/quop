import assert from "node:assert/strict";
import { test } from "node:test";
import { MIN_BOX_PX, boxZoomAxes, zoomAxes } from "./box-zoom.ts";

test("one-axis zoom ignores movement along the other axis", () => {
  assert.deepEqual(boxZoomAxes(80, 120, "x", false), { x: true, y: false });
  assert.deepEqual(boxZoomAxes(80, 120, "y", false), { x: false, y: true });
  assert.deepEqual(boxZoomAxes(2, 120, "x", false), { x: false, y: false });
});

test("Ctrl switches either one-axis mode to the other axis", () => {
  assert.deepEqual(boxZoomAxes(80, 120, "x", true), { x: false, y: true });
  assert.deepEqual(boxZoomAxes(80, 120, "y", true), { x: true, y: false });
});

test("box mode zooms both axes independently and ignores Ctrl", () => {
  assert.deepEqual(boxZoomAxes(80, -50, "box", false), { x: true, y: true });
  assert.deepEqual(boxZoomAxes(80, -50, "box", true), { x: true, y: true });
  assert.deepEqual(boxZoomAxes(80, MIN_BOX_PX - 1, "box", false), { x: true, y: false });
  assert.deepEqual(boxZoomAxes(2, -3, "box", false), { x: false, y: false });
});

test("zoom buttons use the axes selected by the mode", () => {
  assert.deepEqual(zoomAxes("box", false), { x: true, y: true });
  assert.deepEqual(zoomAxes("x", false), { x: true, y: false });
  assert.deepEqual(zoomAxes("y", false), { x: false, y: true });
});
