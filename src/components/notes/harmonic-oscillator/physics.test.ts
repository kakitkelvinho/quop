import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ALL_TERMS, DEFAULT_PARAMS, amplitude, gamma, omega0, phaseLag, qualityFactor, step, type Params, type SimState, type Terms } from "./physics.ts";

const MASS_ONLY: Terms = { spring: false, damping: false, drive: true };
const UNDAMPED: Terms = { spring: true, damping: false, drive: true };
const NO_SPRING: Terms = { spring: false, damping: true, drive: true };

function settle(p: Params, seconds: number): SimState {
  const s: SimState = { x: 1, v: 0, t: 0 };
  while (s.t < seconds) step(s, p, ALL_TERMS, 0.005);
  return s;
}

describe("the damped, driven oscillator", () => {
  it("takes its resonance and width from k/m and b/2m", () => {
    const p: Params = { ...DEFAULT_PARAMS, mass: 2, stiffness: 8, damping: 1 };
    assert.equal(omega0(p), 2);
    assert.equal(gamma(p), 0.25);
    assert.equal(qualityFactor(p), 4);
  });

  it("peaks at F / (b omega0) for weak damping, a quarter turn behind", () => {
    const p: Params = { ...DEFAULT_PARAMS, damping: 0.02 };
    const w = omega0(p);
    assert.ok(Math.abs(amplitude(p, ALL_TERMS, w) - p.drive / (p.damping * w)) < 1e-9);
    assert.ok(Math.abs(phaseLag(p, ALL_TERMS, w) - Math.PI / 2) < 1e-9);
  });

  it("shows the undamped resonance as a spike and the free mass as F / (m Omega^2)", () => {
    const p = DEFAULT_PARAMS;
    assert.ok(amplitude(p, UNDAMPED, omega0(p)) >= 1e9);
    assert.ok(Math.abs(amplitude(p, MASS_ONLY, 2) - p.drive / (p.mass * 4)) < 1e-12);
    assert.equal(phaseLag(p, UNDAMPED, 0.5), 0);
    assert.equal(phaseLag(p, UNDAMPED, 1.5), Math.PI);
  });

  it("lags a damped mass with no spring a quarter turn when slow and a half turn when fast", () => {
    const p = DEFAULT_PARAMS;
    assert.ok(Math.abs(phaseLag(p, NO_SPRING, 1e-6) - Math.PI / 2) < 1e-3);
    assert.ok(Math.abs(phaseLag(p, NO_SPRING, 1e3) - Math.PI) < 1e-2);
    assert.ok(Math.abs(amplitude(p, NO_SPRING, 1) - p.drive / Math.hypot(p.mass, p.damping)) < 1e-12);
  });

  it("settles to the amplitude and phase the formulas give", () => {
    const p: Params = { ...DEFAULT_PARAMS, driveOmega: 1.3 };
    const s = settle(p, 200);
    const expected = amplitude(p, ALL_TERMS, p.driveOmega) * Math.cos(p.driveOmega * s.t - phaseLag(p, ALL_TERMS, p.driveOmega));
    assert.ok(Math.abs(s.x - expected) < 1e-3);
  });

  it("rings down to rest when the drive is off", () => {
    const s: SimState = { x: 1, v: 0, t: 0 };
    const p: Params = { ...DEFAULT_PARAMS, damping: 1 };
    while (s.t < 40) step(s, p, { ...ALL_TERMS, drive: false }, 0.005);
    assert.ok(Math.abs(s.x) < 1e-6 && Math.abs(s.v) < 1e-6);
  });
});
