import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { slideDownPx, TILT_ENGAGE_PX, TILT_GIVE_UP_PX, tiltedRad, tiltIntent, type Fingers } from "./tilt-gesture.ts";

const START: Fingers = [{ x: 100, y: 300 }, { x: 220, y: 310 }];
const moved = (a: [number, number], b: [number, number]): Fingers => [
  { x: START[0].x + a[0], y: START[0].y + a[1] },
  { x: START[1].x + b[0], y: START[1].y + b[1] },
];

describe("tiltIntent", () => {
  it("is a tilt when both fingers slide up or down together", () => {
    assert.equal(tiltIntent(START, moved([2, -14], [-1, -12])), "tilt");
    assert.equal(tiltIntent(START, moved([0, 12], [3, 15])), "tilt");
  });

  it("leaves pinches, twists and sideways pans alone, however far they go", () => {
    fc.assert(fc.property(fc.double({ min: 0, max: 300, noNaN: true }), fc.constantFrom(-1, 1), (px, way) => {
      const pinch = moved([-px * way, 0], [px * way, 0]);
      const twist = moved([0, -px * way], [0, px * way]);
      const pan = moved([px * way, px * way * 0.4], [px * way, px * way * 0.4]);
      for (const now of [pinch, twist, pan]) {
        assert.notEqual(tiltIntent(START, now), "tilt");
        if (px > TILT_GIVE_UP_PX) assert.equal(tiltIntent(START, now), "other");
      }
    }));
  });

  it("waits for the second finger, and gives up when it stays put", () => {
    assert.equal(tiltIntent(START, moved([0, -TILT_ENGAGE_PX - 4], [0, 0])), "undecided");
    assert.equal(tiltIntent(START, moved([0, -TILT_GIVE_UP_PX - 4], [0, 0])), "other");
  });

  it("pans when the fingers are one above the other", () => {
    const stacked: Fingers = [{ x: 100, y: 200 }, { x: 110, y: 320 }];
    assert.equal(tiltIntent(stacked, [{ x: 100, y: 180 }, { x: 110, y: 300 }]), "other");
  });
});

describe("tiltedRad", () => {
  it("lowers the camera for a slide up, and stays between straight above and the floor limit", () => {
    const max = Math.PI / 2 - 0.05;
    assert.ok(tiltedRad(0.5, -100, 600, max) > 0.5);
    assert.ok(tiltedRad(0.5, 50, 600, max) < 0.5);
    fc.assert(fc.property(fc.double({ min: 0, max, noNaN: true }), fc.double({ min: -2000, max: 2000, noNaN: true }), (polar, slide) => {
      const next = tiltedRad(polar, slide, 600, max);
      assert.ok(next > 0 && next <= max);
    }));
  });

  it("measures the slide at the fingers' midpoint", () => {
    assert.equal(slideDownPx(START, moved([0, 10], [0, 20])), 15);
  });
});
