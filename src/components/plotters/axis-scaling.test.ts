import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { automaticScaleExponent, scalePreview } from "./axis-scaling.ts";

describe("axis scaling", () => {
  it("uses a common engineering exponent for the visible axis", () => {
    assert.equal(automaticScaleExponent(0, 2500), 3);
    assert.equal(automaticScaleExponent(-9000000, 2), 6);
    assert.equal(automaticScaleExponent(-6e-8, 0), -9);
    assert.equal(automaticScaleExponent(0, 3e-19), -21);
    assert.equal(automaticScaleExponent(0, 0), 0);
    assert.equal(automaticScaleExponent(-0.1, 99), 0);
  });
  it("previews the tick value with the axis factor, including negative exponents", () => {
    assert.deepEqual(scalePreview(2500, 3), { original: "2500", scaled: "2.5" });
    assert.deepEqual(scalePreview(-2.5e-6, -6), { original: "−0.0000025", scaled: "−2.5" });
  });
});
