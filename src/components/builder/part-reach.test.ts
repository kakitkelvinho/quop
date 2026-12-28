import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { MOUSE_REACH_PX, nearestPart, partInBeam, reachFromBeamPx, reachPx, TOUCH_REACH_PX } from "./part-reach.ts";

/** A table of upright posts, each `widthPx` wide and 100 px tall, centred on x. */
const posts = (centres: Record<string, number>, widthPx = 8) => (x: number, y: number) =>
  Object.entries(centres).find(([, centre]) => Math.abs(x - centre) <= widthPx / 2 && Math.abs(y) <= 50)?.[0] ?? null;

describe("nearestPart", () => {
  it("finds a post as thin as 8 px from anywhere within reach", () => {
    fc.assert(fc.property(fc.double({ min: -20, max: 20, noNaN: true }), fc.double({ min: -40, max: 40, noNaN: true }), (x, y) => {
      assert.equal(nearestPart(posts({ periscope: 0 }), x, y, TOUCH_REACH_PX), "periscope");
    }));
  });

  it("leaves bare table alone past its reach", () => {
    assert.equal(nearestPart(posts({ periscope: 0 }), 40, 0, TOUCH_REACH_PX), null);
    assert.equal(nearestPart(posts({ periscope: 0 }), 20, 0, MOUSE_REACH_PX), null);
  });

  it("gives an overlap to the nearer part", () => {
    const pair = posts({ left: 0, right: 40 });
    fc.assert(fc.property(fc.double({ min: 0, max: 40, noNaN: true }), (x) => {
      // within a ring's width of the middle, either is as near
      fc.pre(Math.abs(x - 20) > 4);
      assert.equal(nearestPart(pair, x, 0, TOUCH_REACH_PX), x < 20 ? "left" : "right");
    }));
  });
});

describe("a press on a beam", () => {
  const hit = (distance: number, partId?: string) => ({ distance, eventObject: { userData: partId ? { partId } : {} } });

  it("belongs to the part the beam runs into, not to one far behind it", () => {
    assert.equal(partInBeam([hit(500), hit(512, "lens")], 500), true);
    assert.equal(partInBeam([hit(500), hit(800, "camera")], 500), false);
    assert.equal(partInBeam([hit(500), hit(514)], 500), false);
  });

  it("reaches less far than one on bare table, and not at all with a mouse", () => {
    assert.ok(reachFromBeamPx("touch") < reachPx("touch"));
    assert.equal(reachFromBeamPx("mouse"), 0);
  });
});
