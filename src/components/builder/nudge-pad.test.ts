import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { nudgeButtons } from "./nudge-pad.ts";

const arrows = (camera: [number, number, number, number]) =>
  Object.fromEntries(nudgeButtons(camera).map(({ label, arrowDeg }) => [label, arrowDeg]));
const half = Math.SQRT1_2;

describe("nudgeButtons", () => {
  it("seen from above, X runs across the screen and Z down it", () => {
    const seen = arrows([-half, 0, 0, half]);
    assert.equal(Math.abs(seen["+X"]), 0);
    assert.equal(Math.abs(seen["−X"]), 180);
    assert.equal(seen["+Z"], 90);
    assert.equal(seen["−Z"], -90);
  });

  it("turns the arrows with the view: a quarter turn about Y points +X down or up the screen", () => {
    // from above, then the camera turned 90° about the vertical
    const seen = arrows([-half * half, half * half, half * half, half * half]);
    assert.equal(Math.abs(seen["+X"]), 90);
    assert.equal(seen["−X"], -seen["+X"]);
  });

  it("steps one grid step along the axis it names", () => {
    assert.deepEqual(nudgeButtons([0, 0, 0, 1]).map(({ label, dx, dz }) => [label, dx, dz]), [
      ["−X", -1, 0], ["−Z", 0, -1], ["+Z", 0, 1], ["+X", 1, 0],
    ]);
  });
});
