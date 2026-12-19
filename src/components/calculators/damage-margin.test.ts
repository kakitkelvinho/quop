import assert from "node:assert/strict";
import { describe, it } from "node:test";

import fc from "fast-check";

import { damageMargin, describeMargin } from "./damage-margin.ts";

describe("damage margin", () => {
  it("is the LIDT over the fluence", () => {
    assert.equal(damageMargin(3, 1), 3);
    assert.equal(damageMargin(1, 4), 0.25);
  });

  it("says nothing without a usable LIDT or fluence", () => {
    assert.equal(damageMargin(null, 1), null);
    assert.equal(damageMargin(0, 1), null);
    assert.equal(damageMargin(-2, 1), null);
    assert.equal(damageMargin(2, 0), null);
    assert.equal(damageMargin(2, Number.NaN), null);
    assert.equal(damageMargin(Number.POSITIVE_INFINITY, 1), null);
  });

  it("times the fluence gives back the LIDT", () => {
    fc.assert(
      fc.property(fc.double({ min: 1e-3, max: 1e3, noNaN: true }), fc.double({ min: 1e-3, max: 1e3, noNaN: true }), (lidt, fluence) => {
        const margin = damageMargin(lidt, fluence)!;
        assert.ok(Math.abs(margin * fluence - lidt) <= 1e-9 * lidt);
      }),
    );
  });

  it("falls by the factor the power rises by, since fluence is proportional to power", () => {
    fc.assert(
      fc.property(fc.double({ min: 1e-3, max: 1e3, noNaN: true }), fc.double({ min: 1e-3, max: 1e3, noNaN: true }), fc.double({ min: 1.1, max: 100, noNaN: true }), (lidt, fluence, gain) => {
        const before = damageMargin(lidt, fluence)!;
        const after = damageMargin(lidt, fluence * gain)!;
        assert.ok(Math.abs(after * gain - before) <= 1e-9 * before);
      }),
    );
  });
});

describe("describing the margin", () => {
  it("writes a margin above 1 as below threshold", () => {
    assert.deepEqual(describeMargin(3.2), { factor: "3.2×", side: "below" });
  });

  it("writes a margin under 1 as above threshold, by how many times", () => {
    assert.deepEqual(describeMargin(0.5), { factor: "2.0×", side: "above" });
    assert.deepEqual(describeMargin(1 / 1.8), { factor: "1.8×", side: "above" });
  });

  it("calls a margin of 1 at threshold", () => {
    assert.equal(describeMargin(1).side, "at");
    assert.equal(describeMargin(1.001).side, "at");
  });
});
