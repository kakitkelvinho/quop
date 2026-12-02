import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { fromYawDeg } from "./quaternion.ts";
import { traceScene } from "./trace-scene.ts";
import { DEFAULT_AOM_ORDER_ANGLE_DEG, newComponent, SCENE_VERSION, type BuilderComponent, type BuilderSceneData } from "./types.ts";

function part(type: BuilderComponent["type"], id: string, x: number, z: number, yaw = 0, extra: Partial<BuilderComponent> = {}): BuilderComponent {
  return { ...newComponent(type, id, x, z), position: [x, 100, z], orientation: fromYawDeg(yaw), ...extra };
}

function scene(components: BuilderComponent[]): BuilderSceneData {
  return { version: SCENE_VERSION, components, beams: [], connections: [], frames: [], groups: [] };
}

describe("an AOM built from ordinary parts", () => {
  it("single pass: sends 20 % straight on and 80 % at the order angle toward -z", () => {
    const result = traceScene(scene([
      part("laser-source", "laser", 0, 0),
      part("aom", "aom", 200, 0),
      part("photodiode", "zero", 500, 0),
      part("photodiode", "first", 500, -300 * Math.tan(DEFAULT_AOM_ORDER_ANGLE_DEG * Math.PI / 180), 0),
    ]));
    const reached = (id: string) => result.trees[0].segments.filter((segment) => segment.toId === id);
    assert.ok(Math.abs(reached("zero")[0].power - 0.2) < 1e-9);
    assert.ok(Math.abs(reached("first")[0].power - 0.8) < 1e-9);
  });

  it("double pass: a lens and a mirror send the first order back through the AOM and out along the input, where a cube picks it off", () => {
    const result = traceScene(scene([
      part("laser-source", "laser", 0, 0),
      part("beam-splitter", "cube", 100, 0),
      part("aom", "aom", 200, 0, 0, { aomOrderAngleDeg: 2 }),
      part("lens", "lens", 300, 0, 0, { focalLength: 100 }),
      part("mirror-mount", "mirror", 360, 0),
      part("photodiode", "pickoff", 100, -150, 90),
    ]));
    const segments = result.trees[0].segments;
    const pickoff = segments.filter((segment) => segment.toId === "pickoff");
    // the weaker arrivals took a straight order on one pass; the brightest took the first order on both
    const brightest = pickoff.reduce((best, segment) => segment.power > best.power ? segment : best);
    // half through the cube, 80 % into the first order twice, half of the return reflected to the side
    assert.ok(Math.abs(brightest.power - 0.5 * 0.8 * 0.8 * 0.5) < 1e-9, `${brightest.power}`);
    assert.ok(Math.abs(brightest.fromMm[0] - 100) < 0.5 && Math.abs(brightest.fromMm[2]) < 0.5, "leaves the cube from the input's line");
  });
});
