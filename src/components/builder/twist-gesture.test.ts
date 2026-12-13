import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { startTwist, stepTwist, touchAngleRad, TWIST_ENGAGE_RAD, wrapRad } from "./twist-gesture.ts";

const EPS = 1e-9;
/** finger steps small enough that no step is mistaken for a wrap the other way */
const step = fc.double({ min: -0.5, max: 0.5, noNaN: true });
const angle = fc.double({ min: -Math.PI, max: Math.PI, noNaN: true });

function run(start: number, steps: number[]) {
  let twist = startTwist(start);
  let angleRad = start;
  let turnedRad = 0;
  for (const stepRad of steps) {
    angleRad += stepRad;
    const next = stepTwist(twist, angleRad);
    twist = next.twist;
    turnedRad += next.turnRad;
  }
  return { twist, turnedRad };
}

describe("touchAngleRad", () => {
  it("is clockwise positive on a screen whose y points down", () => {
    assert.equal(touchAngleRad({ x: 0, y: 0 }, { x: 1, y: 0 }), 0);
    assert.ok(Math.abs(touchAngleRad({ x: 0, y: 0 }, { x: 0, y: 1 }) - Math.PI / 2) < EPS);
  });
});

describe("wrapRad", () => {
  it("lands in (−π, π] and differs by whole turns", () => {
    fc.assert(
      fc.property(fc.double({ min: -100, max: 100, noNaN: true }), (raw) => {
        const wrapped = wrapRad(raw);
        assert.ok(wrapped > -Math.PI - EPS && wrapped <= Math.PI + EPS);
        const turns = (raw - wrapped) / (2 * Math.PI);
        assert.ok(Math.abs(turns - Math.round(turns)) < 1e-9);
      }),
    );
  });
});

describe("stepTwist", () => {
  it("turns nothing while the fingers stay inside the threshold", () => {
    fc.assert(
      fc.property(angle, fc.array(step, { maxLength: 30 }), (start, steps) => {
        let total = 0;
        for (const stepRad of steps) {
          total += stepRad;
          if (Math.abs(total) >= TWIST_ENGAGE_RAD) return;
        }
        assert.equal(run(start, steps).turnedRad, 0);
      }),
    );
  });

  it("once engaged, has turned the fingers' twist less the threshold, without a jump", () => {
    fc.assert(
      fc.property(angle, fc.array(step, { minLength: 1, maxLength: 30 }), (start, steps) => {
        const { twist, turnedRad } = run(start, steps);
        if (!twist.engaged) return;
        // the threshold was taken off on the side the twist first crossed it
        const crossed = steps.reduce<{ total: number; sign: number }>(
          (acc, stepRad) => {
            const total = acc.total + stepRad;
            return { total, sign: acc.sign || (Math.abs(total) >= TWIST_ENGAGE_RAD ? Math.sign(total) : 0) };
          },
          { total: 0, sign: 0 },
        );
        assert.ok(Math.abs(turnedRad - (twist.twistedRad - crossed.sign * TWIST_ENGAGE_RAD)) < 1e-9);
      }),
    );
  });

  it("follows the fingers across the ±π seam", () => {
    const first = stepTwist(startTwist(Math.PI - 0.1), -Math.PI + 0.1);
    assert.ok(Math.abs(first.twist.twistedRad - 0.2) < EPS);
  });
});
