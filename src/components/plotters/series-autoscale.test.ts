import assert from "node:assert/strict";
import { test } from "node:test";
import { autoscaleYBounds } from "./series-autoscale.ts";

test("fits only the selected series' visible points with padding on both sides", () => {
  const series = { label: "Signal", points: [{ x: 0, y: -1000 }, { x: 1, y: 10 }, { x: 2, y: 20 }, { x: 3, y: 1000 }] };
  assert.deepEqual(autoscaleYBounds(series, { xMin: 1, xMax: 2 }, 8), { yMin: 9.2, yMax: 20.8 });
  assert.deepEqual(autoscaleYBounds(series, { xMin: 1, xMax: 2 }, 0), { yMin: 10, yMax: 20 });
});

test("flat series and single points retain a nonzero range even without padding", () => {
  for (const y of [0, -5, 1e-8]) {
    const bounds = autoscaleYBounds({ label: "Flat", points: [{ x: 1, y }] }, { xMin: 0, xMax: 2 }, 0)!;
    assert.ok(bounds.yMin < y && bounds.yMax > y);
  }
});

test("ignores invalid coordinates and falls back to the full series across a gap", () => {
  const series = { label: "Gaps", points: [{ x: 0, y: -20 }, { x: 10, y: -10 }, { x: NaN, y: 1000 }, { x: 5, y: Infinity }] };
  assert.deepEqual(autoscaleYBounds(series, { xMin: 4, xMax: 6 }, 10), { yMin: -21, yMax: -9 });
  assert.equal(autoscaleYBounds({ label: "Empty", points: [] }, { xMin: 0, xMax: 1 }, 8), null);
});
