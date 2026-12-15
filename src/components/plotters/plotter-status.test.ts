import assert from "node:assert/strict";
import { test } from "node:test";

import { formatFitsValue, tableStatus } from "./plotter-status.ts";

test("table status gives the count and any skipped rows once", () => {
  assert.equal(tableStatus(1024), "1024 rows");
  assert.equal(tableStatus(1024, 3), "1024 rows · 3 skipped");
  assert.equal(tableStatus(0), "0 rows");
  assert.equal(tableStatus(7, 0, "points"), "7 points");
});

test("FITS values use four significant figures without padding", () => {
  for (const [value, expected] of [
    [327, "327"], [453, "453"], [0, "0"], [-0, "0"],
    [123456789, "123500000"], [1.23456e22, "1.235e+22"],
    [2.1e-5, "0.000021"], [2.12345e-8, "2.123e-8"],
    [-0.123456, "-0.1235"], [-98765.4, "-98770"],
    [NaN, "NaN"], [Infinity, "NaN"],
  ] as const) assert.equal(formatFitsValue(value), expected);
});
