import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import {
  fractionThroughCircle, gaussianFromLaser, propagate, radiusAfterMm, radiusMm, throughThinLens, waistRadiusMm,
  type GaussianBeam, type GaussianLaser,
} from "./gaussian-beam.ts";
import { freeSpace, multiply, thinLens, type RayMatrix } from "./ray-matrix.ts";

function near(actual: number, expected: number, relative = 1e-9) {
  const tolerance = relative * Math.max(Math.abs(expected), 1e-12);
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
}

const laser = fc.record({
  waistRadiusMm: fc.double({ min: 0.05, max: 5, noNaN: true }),
  wavelengthNm: fc.double({ min: 400, max: 1600, noNaN: true }),
  m2: fc.double({ min: 1, max: 3, noNaN: true }),
  waistOffsetMm: fc.double({ min: -500, max: 500, noNaN: true }),
});
const distance = fc.double({ min: -500, max: 2000, noNaN: true });
const focal = fc.double({ min: 20, max: 1000, noNaN: true });

/** The textbook route, with complex numbers: q′ = (Aq + B)/(Cq + D). */
function throughMatrix(beam: GaussianBeam, { a, b, c, d }: RayMatrix): { re: number; im: number } {
  const num = { re: a * beam.zMm + b, im: a * beam.rayleighMm };
  const den = { re: c * beam.zMm + d, im: c * beam.rayleighMm };
  const norm = den.re ** 2 + den.im ** 2;
  return { re: (num.re * den.re + num.im * den.im) / norm, im: (num.im * den.re - num.re * den.im) / norm };
}

const asLaser: GaussianLaser = { waistRadiusMm: 1, wavelengthNm: 800, m2: 1, waistOffsetMm: 0 };

describe("a Gaussian beam from a laser", () => {
  it("has its waist radius where the waist is, and √2 larger one Rayleigh range away", () => {
    fc.assert(fc.property(laser, (l) => {
      const atWaist = propagate(gaussianFromLaser(l), l.waistOffsetMm);
      near(radiusMm(atWaist), l.waistRadiusMm);
      near(radiusMm(propagate(atWaist, atWaist.rayleighMm)), Math.SQRT2 * l.waistRadiusMm);
    }));
  });

  it("spreads at the far-field half angle M²λ/(πw₀)", () => {
    fc.assert(fc.property(laser, (l) => {
      const beam = gaussianFromLaser({ ...l, waistOffsetMm: 0 });
      const far = 1e6 * beam.rayleighMm;
      near(radiusAfterMm(beam, far) / far, (l.m2 * l.wavelengthNm * 1e-6) / (Math.PI * l.waistRadiusMm), 1e-6);
    }));
  });

  it("is the same beam whether propagated in one step or two", () => {
    fc.assert(fc.property(laser, distance, distance, (l, d1, d2) => {
      const beam = gaussianFromLaser(l);
      near(radiusAfterMm(beam, d1 + d2), radiusMm(propagate(propagate(beam, d1), d2)));
    }));
  });

  it("has a Rayleigh range of πw₀²/λ: 3.9 m for a 1 mm waist at 800 nm", () => {
    near(gaussianFromLaser(asLaser).rayleighMm, (Math.PI * 1) / 8e-4);
  });
});

describe("a thin lens", () => {
  it("agrees with (Aq + B)/(Cq + D) for the ray-transfer matrices", () => {
    fc.assert(fc.property(laser, distance, focal, (l, d, f) => {
      const before = propagate(gaussianFromLaser(l), d);
      const after = throughThinLens(before, f);
      const expected = throughMatrix(before, thinLens(f));
      near(after.zMm, expected.re, 1e-7);
      near(after.rayleighMm, expected.im, 1e-7);
    }));
  });

  it("agrees with a matrix for the whole run: free space, lens, free space", () => {
    fc.assert(fc.property(laser, distance, focal, distance, (l, d1, f, d2) => {
      const beam = gaussianFromLaser(l);
      const stepwise = propagate(throughThinLens(propagate(beam, d1), f), d2);
      const expected = throughMatrix(beam, multiply(freeSpace(d2), multiply(thinLens(f), freeSpace(d1))));
      near(stepwise.zMm, expected.re, 1e-6);
      near(stepwise.rayleighMm, expected.im, 1e-6);
    }));
  });

  it("leaves the beam's size just after it alone, and keeps M² and the wavelength", () => {
    fc.assert(fc.property(laser, distance, focal, (l, d, f) => {
      const before = propagate(gaussianFromLaser(l), d);
      const after = throughThinLens(before, f);
      near(radiusMm(after), radiusMm(before), 1e-7);
      assert.equal(after.m2, before.m2);
      assert.equal(after.wavelengthMm, before.wavelengthMm);
    }));
  });

  it("keeps the beam parameter product w₀θ = M²λ/π", () => {
    fc.assert(fc.property(laser, distance, focal, (l, d, f) => {
      const after = throughThinLens(propagate(gaussianFromLaser(l), d), f);
      near(waistRadiusMm(after) ** 2 / after.rayleighMm, (l.m2 * l.wavelengthNm * 1e-6) / Math.PI, 1e-7);
    }));
  });

  it("focuses a collimated beam to a waist M²λf/(πw) at about f", () => {
    const beam = propagate(gaussianFromLaser({ ...asLaser, waistRadiusMm: 2, m2: 1.2 }), 0);
    const after = throughThinLens(beam, 100);
    near(-after.zMm, 100, 1e-3);
    near(waistRadiusMm(after), (1.2 * 8e-4 * 100) / (Math.PI * 2), 1e-3);
  });

  it("images a waist at the front focal plane to infinity: a collimated beam", () => {
    const beam = gaussianFromLaser({ ...asLaser, waistRadiusMm: 0.01, waistOffsetMm: -50 });
    const after = throughThinLens(beam, 50);
    assert.ok(radiusAfterMm(after, 1000) / radiusMm(after) < 1.02);
  });
});

describe("a round hole in a round beam", () => {
  it("passes 1 − e⁻² when the hole's radius is the beam's, and nearly everything at 1.5 times it", () => {
    near(fractionThroughCircle(1, 1), 1 - Math.exp(-2));
    assert.ok(fractionThroughCircle(1, 1.5) > 0.98);
  });

  it("passes more through a wider hole and less of a wider beam", () => {
    fc.assert(fc.property(
      fc.double({ min: 0.1, max: 10, noNaN: true }), fc.double({ min: 0.1, max: 10, noNaN: true }), fc.double({ min: 1.01, max: 3, noNaN: true }),
      (w, a, k) => {
        assert.ok(fractionThroughCircle(w, a * k) >= fractionThroughCircle(w, a));
        assert.ok(fractionThroughCircle(w * k, a) <= fractionThroughCircle(w, a));
      },
    ));
  });
});
