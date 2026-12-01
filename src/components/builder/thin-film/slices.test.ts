import assert from "node:assert/strict";
import test from "node:test";

import { microcavity } from "./model.ts";
import { tickStepNm, toSlices, totalThicknessNm } from "./slices.ts";

test("microcavity flattens to 35 slices with one film at slice 15 (engine index 14)", () => {
  const slices = toSlices(microcavity().rows, "MeLPPP");
  assert.equal(slices.length, 35);
  assert.deepEqual(slices.flatMap((s, i) => (s.isFilm ? [i + 1] : [])), [15]);
});

test("slices stack without gaps and sum to the total", () => {
  const slices = toSlices(microcavity().rows, "MeLPPP");
  slices.slice(1).forEach((s, i) => assert.ok(Math.abs(s.topNm - (slices[i].topNm + slices[i].thicknessNm)) < 1e-9));
  assert.ok(Math.abs(totalThicknessNm(slices) - 2360.9) < 0.1);
});

test("repeat copies are marked once each", () => {
  const marks = toSlices(microcavity().rows, "MeLPPP").filter((s) => s.repeatOf);
  assert.equal(marks.length, 6 + 9);
});

test("depth ticks are round and about five over the stack", () => {
  assert.equal(tickStepNm(2361), 500);
  assert.equal(tickStepNm(0), 100);
});

test("editing an inner layer changes every copy; the repeat count changes the slice count", async () => {
  const { findLayer, setRepeatCount, updateLayer } = await import("./slices.ts");
  const rows = microcavity().rows;
  const found = findLayer(rows, toSlices(rows, "MeLPPP")[0].rowId);
  assert.ok(found?.block);
  const thicker = updateLayer(rows, found.layer.id, { thicknessNm: 100 });
  assert.equal(toSlices(thicker, "MeLPPP").filter((s) => s.thicknessNm === 100).length, 6);
  assert.equal(toSlices(setRepeatCount(rows, found.block.id, 2), "MeLPPP").length, 35 - 4 * 2);
  assert.equal(findLayer(rows, "nope"), null);
});
