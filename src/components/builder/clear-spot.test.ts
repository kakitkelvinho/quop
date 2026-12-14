import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CLEAR_SPOT_MAX_STEPS, clearSpot } from "./clear-spot.ts";

// #485: a part picked on a touch screen lands mid-view, but not on top of another part.

const at = (x: number, z: number) => ({ position: [x, 100, z] });

describe("clearSpot", () => {
  it("keeps a spot nothing is near", () => {
    assert.deepEqual(clearSpot([at(200, 0)], 0, 0, 25), [0, 0]);
  });

  it("steps along +X past a part within a grid step in both axes", () => {
    assert.deepEqual(clearSpot([at(0, 0)], 0, 0, 25), [25, 0]);
    assert.deepEqual(clearSpot([at(0, 0), at(25, 10)], 0, 0, 25), [50, 0]);
  });

  it("is not blocked by a part a full step away in either axis", () => {
    assert.deepEqual(clearSpot([at(25, 0)], 0, 0, 25), [0, 0]);
    assert.deepEqual(clearSpot([at(0, 25)], 0, 0, 25), [0, 0]);
  });

  it("gives up after the most steps, on the last spot tried", () => {
    const wall = Array.from({ length: 40 }, (_, k) => at(k * 25, 0));
    assert.deepEqual(clearSpot(wall, 0, 0, 25), [CLEAR_SPOT_MAX_STEPS * 25, 0]);
  });
});
