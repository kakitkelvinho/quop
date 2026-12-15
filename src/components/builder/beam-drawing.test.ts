import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { gaussianFromLaser, radiusAfterMm } from "./gaussian-beam.ts";
import {
  BEAM_SIZE_RANGE,
  DEFAULT_BEAM_SIZE,
  DRAWN_RADIUS_RANGE_MM,
  POWER_OPACITY_FLOOR,
  drawnRadiusMm,
  powerOpacity,
  powerShares,
  tubeRings,
} from "./beam-drawing.ts";

describe("powerOpacity", () => {
  it("follows the issue's table: 100% → 1, 10% → 0.75, 1% → 0.5, 0.1% and less → 0.25", () => {
    assert.equal(powerOpacity(1), 1);
    assert.ok(Math.abs(powerOpacity(0.1) - 0.75) < 1e-12);
    assert.ok(Math.abs(powerOpacity(0.01) - 0.5) < 1e-12);
    assert.ok(Math.abs(powerOpacity(0.001) - 0.25) < 1e-12);
    assert.equal(powerOpacity(1e-6), POWER_OPACITY_FLOOR);
    assert.equal(powerOpacity(0), POWER_OPACITY_FLOOR);
  });

  it("never falls as power rises, and stays within the floor and 1", () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (a, b) => {
      const [low, high] = a <= b ? [a, b] : [b, a];
      assert.ok(powerOpacity(low) <= powerOpacity(high));
      assert.ok(powerOpacity(low) >= POWER_OPACITY_FLOOR && powerOpacity(high) <= 1);
    }));
  });
});

describe("drawnRadiusMm", () => {
  it("scales the real radius by the Beam size, held to the drawn range", () => {
    assert.equal(drawnRadiusMm(0.5, DEFAULT_BEAM_SIZE), 2);
    assert.equal(drawnRadiusMm(0.01, DEFAULT_BEAM_SIZE), DRAWN_RADIUS_RANGE_MM[0]);
    assert.equal(drawnRadiusMm(5, BEAM_SIZE_RANGE[1]), DRAWN_RADIUS_RANGE_MM[1]);
  });
});

describe("powerShares", () => {
  it("keeps each laser's own share while any lit laser has no power", () => {
    const share = powerShares([{ id: "a", powerMw: 10 }, { id: "b" }]);
    assert.equal(share("a", 0.5), 0.5);
    assert.equal(share("b", 0.5), 0.5);
  });

  it("compares lasers in mW once every lit laser has a power", () => {
    const share = powerShares([{ id: "a", powerMw: 100 }, { id: "b", powerMw: 1 }]);
    assert.equal(share("a", 0.5), 0.5);
    assert.equal(share("b", 1), 0.01);
  });
});

describe("tubeRings", () => {
  const laser = { waistRadiusMm: 0.5, wavelengthNm: 780, m2: 1, waistOffsetMm: 0 };

  it("runs from the leg's start to its end, following the beam's radius", () => {
    const beam = gaussianFromLaser(laser);
    const rings = tubeRings(beam, 2000, DEFAULT_BEAM_SIZE);
    assert.equal(rings[0].alongMm, 0);
    assert.equal(rings.at(-1)!.alongMm, 2000);
    for (const ring of rings) assert.equal(ring.radiusMm, drawnRadiusMm(radiusAfterMm(beam, ring.alongMm), DEFAULT_BEAM_SIZE));
  });

  it("puts a ring at a waist that lies on the leg, so a focus is drawn at its narrowest", () => {
    const converging = gaussianFromLaser({ ...laser, waistOffsetMm: 333 });
    const rings = tubeRings(converging, 1000, DEFAULT_BEAM_SIZE);
    const narrowest = rings.reduce((best, ring) => ring.radiusMm < best.radiusMm ? ring : best);
    assert.equal(narrowest.alongMm, 333);
  });
});
