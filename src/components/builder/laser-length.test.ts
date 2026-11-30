import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { connectionJack } from "./connection-jacks.ts";
import { laserLayout, LASER_BODY_MM, LASER_EMITTER } from "./model-dimensions.ts";
import { fromYawDeg } from "./quaternion.ts";
import {
  DEFAULT_LASER_LENGTH_MM,
  LASER_LENGTH_RANGE_MM,
  bodyCentre,
  componentRadius,
  componentReferenceX,
  laserLengthMm,
  parseScene,
  type BuilderComponent,
} from "./types.ts";

// A laser's head can be shortened (a diode module) or lengthened. Only the
// head changes; the beam leaves from the same place, because a part is placed
// by its port.

const laser = (extra: Partial<BuilderComponent> = {}): BuilderComponent => ({
  id: "l",
  type: "laser-source",
  position: [0, 100, 0],
  orientation: fromYawDeg(0),
  ...extra,
});

describe("laser head length", () => {
  it("the default head is drawn exactly where it always was", () => {
    assert.equal(DEFAULT_LASER_LENGTH_MM, LASER_BODY_MM);
    const layout = laserLayout(LASER_BODY_MM);
    assert.equal(layout.emitterX, 50);
    assert.equal(layout.faceX, 56);
    assert.equal(layout.arrowX, 64);
    assert.equal(layout.arrowTipX, 70);
    assert.equal(layout.backX, -48);
    assert.equal(componentReferenceX(laser()), 56);
    assert.equal(componentRadius(laser()), 60);
  });

  it("a shorter head keeps the emitter and arrow their size, and rides them on its front", () => {
    const short = laserLayout(40);
    assert.equal(short.faceX - short.frontX, 8);
    assert.equal(short.arrowTipX - short.faceX, 14);
    assert.equal(short.backX, -20);
  });

  it("the beam leaves from the part's position whatever the length", () => {
    // the body is drawn behind the port, so a shorter head draws its back nearer to it
    const longHead = bodyCentre(laser({ laserLength: 200 }));
    const shortHead = bodyCentre(laser({ laserLength: 40 }));
    assert.equal(longHead[0], -108);
    assert.equal(shortHead[0], -28);
    // the front face is the same distance from the centre in both: the port
    assert.equal(longHead[0] + laserLayout(200).faceX, 0);
    assert.equal(shortHead[0] + laserLayout(40).faceX, 0);
  });

  it("holds the length to its range, and reads a missing one as the default", () => {
    assert.equal(laserLengthMm(laser()), DEFAULT_LASER_LENGTH_MM);
    assert.equal(laserLengthMm(laser({ laserLength: 5 })), LASER_LENGTH_RANGE_MM[0]);
    assert.equal(laserLengthMm(laser({ laserLength: 5000 })), LASER_LENGTH_RANGE_MM[1]);
  });

  it("the selection ring follows the head, down to a mirror's", () => {
    assert.equal(componentRadius(laser({ laserLength: 200 })), 112);
    assert.equal(componentRadius(laser({ laserLength: LASER_LENGTH_RANGE_MM[0] })), 34);
  });

  it("at the shortest head the emitter still sits inside the body, not out of its back", () => {
    const { frontX, emitterX, backX } = laserLayout(LASER_LENGTH_RANGE_MM[0]);
    assert.ok(emitterX - LASER_EMITTER.length / 2 >= backX);
    assert.equal(LASER_LENGTH_RANGE_MM[0], 20);
    assert.equal(frontX - backX, 20);
  });

  it("the fibre leaves the arrow's tip and the cable the head's back, at any length", () => {
    const part = laser({ laserLength: 40 });
    assert.deepEqual(connectionJack(part, "fiber", 0)?.at, [laserLayout(40).arrowTipX, 100, 0]);
    assert.deepEqual(connectionJack(part, "cable", 0)?.at, [-20, 100, 0]);
  });

  it("is saved and opened, and a file from before it opens at the default", () => {
    const open = (extra: Record<string, unknown>, version: number) =>
      parseScene({ version, components: [{ id: "l", type: "laser-source", position: [0, 100, 0], orientation: [0, 0, 0, 1], ...extra }], beams: [] })!
        .components[0];
    assert.equal(open({ laserLength: 40 }, 23).laserLength, 40);
    assert.equal(open({ laserLength: 40 }, 22).laserLength, undefined);
    assert.equal(open({}, 22).laserLength, undefined);
  });
});
