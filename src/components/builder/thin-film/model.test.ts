import assert from "node:assert/strict";
import test from "node:test";

import { compute, customIndex, layerCount, microcavity } from "./model.ts";
import { parseMeasuredCsv } from "./measured.ts";

test("the microcavity has the engine's 35 layers", () => {
  assert.equal(layerCount(microcavity().rows), 35);
});

test("adaptive sampling resolves the 0.5 nm cavity dip at 467.6 nm", () => {
  const result = compute(microcavity());
  assert.ok(result.ok);
  const window = result.points.filter((p) => p.lambda_nm > 440 && p.lambda_nm < 500);
  const dip = window.reduce((a, b) => (b.R < a.R ? b : a));
  assert.ok(Math.abs(dip.lambda_nm - 467.6) < 0.1, `dip at ${dip.lambda_nm}`);
  assert.ok(dip.R < 0.6);
  // the stop band either side is high
  assert.ok(window.some((p) => p.R > 0.95));
});

test("an empty stack and a bad thickness are reported", () => {
  assert.equal(compute({ rows: [], filmMaterial: "MeLPPP" }).ok, false);
  const setup = microcavity();
  setup.rows.push({ kind: "layer", id: "x", material: "SiO2", thicknessNm: -5 });
  assert.equal(compute(setup).ok, false);
});

test("measured CSV: header skipped, percent normalized, sorted", () => {
  const points = parseMeasuredCsv("wavelength,R\n500,50\n450,25\n");
  assert.deepEqual(points, [
    { lambda_nm: 450, R: 0.25 },
    { lambda_nm: 500, R: 0.5 },
  ]);
  assert.equal(parseMeasuredCsv("nothing here"), null);
  assert.equal(parseMeasuredCsv("450,0.2\n500,0.4")?.[1].R, 0.4);
});

test("a custom layer with k > 0 absorbs, and k = 0 stays a plain n", () => {
  assert.equal(customIndex(1.5, 0), 1.5);
  assert.deepEqual(customIndex(1.5, 0.2), [1.5, 0.2]);
  const result = compute({ filmMaterial: "x", rows: [{ kind: "layer", id: "a", material: [2, 0.3], thicknessNm: 100 }] });
  assert.ok(result.ok && result.points.every((p) => p.A > 0.001 && Math.abs(p.R + p.T + p.A - 1) < 1e-9));
});
