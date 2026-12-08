import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { settleAims } from "./aim-settling.ts";
import { fromYawDeg, fromYawPitchRollDeg, length, normalize, rotate, type Vec3 } from "./quaternion.ts";
import { traceScene } from "./trace-scene.ts";
import { derivedAngleBeam, newComponent, SCENE_VERSION, settleAngles, type BuilderComponent, type BuilderSceneData } from "./types.ts";

function scene(components: BuilderComponent[]): BuilderSceneData {
  return { version: SCENE_VERSION, components, beams: [], connections: [], frames: [], groups: [] };
}

function near(actual: Vec3, expected: Vec3): void {
  assert.ok(length(actual.map((value, axis) => value - expected[axis]) as Vec3) < 1e-8,
    `${actual} differs from ${expected}`);
}

describe("a Beam block faces incoming light with its wide absorbing face", () => {
  for (const yaw of [0, 90, 180, 270, 35]) {
    it(`faces and blocks a traced Beam arriving at yaw ${yaw}, even when initially edge-on`, () => {
      const orientation = fromYawDeg(yaw);
      const direction = rotate(orientation, [1, 0, 0]);
      const laser = { ...newComponent("laser-source", "laser", 0, 0), orientation };
      const dump = { ...newComponent("beam-block", "dump", 0, 0),
        position: direction.map((value, axis) => value * 200 + (axis === 1 ? 100 : 0)) as Vec3,
        orientation: fromYawDeg(yaw + 90) };
      const data = scene([laser, dump]);
      const settled = settleAims(data).scene;
      near(rotate(settled.components[1].orientation, [-1, 0, 0]), direction.map((value) => -value) as Vec3);
      assert.ok(traceScene(settled).checks.some((check) => check.kind === "blocked" && check.componentId === "dump"));
      assert.equal(settleAims(settled).scene, settled);
      assert.deepEqual(data.components[1], dump);
    });
  }

  it("faces a pitched Beam in 3D", () => {
    const orientation = fromYawPitchRollDeg({ yawDeg: 30, pitchDeg: 45, rollDeg: 0 });
    const direction = rotate(orientation, [1, 0, 0]);
    const laser = { ...newComponent("laser-source", "laser", 0, 0), orientation };
    const dump = { ...newComponent("beam-block", "dump", 0, 0),
      position: direction.map((value, axis) => value * 200 + (axis === 1 ? 100 : 0)) as Vec3 };
    const settled = settleAims(scene([laser, dump])).scene;
    near(rotate(settled.components[1].orientation, [-1, 0, 0]), direction.map((value) => -value) as Vec3);
    assert.ok(traceScene(settled).checks.some((check) => check.kind === "blocked" && check.componentId === "dump"));
  });

  it("follows the preceding Mirror when its aimed dump moves", () => {
    const data = scene([
      newComponent("laser-source", "laser", 0, 0),
      { ...newComponent("mirror-mount", "mirror", 200, 0), aim: "dump" },
      newComponent("beam-block", "dump", 200, 200),
    ]);
    const first = settleAims(data).scene;
    const moved = { ...first, components: first.components.map((component) => component.id === "dump"
      ? { ...component, position: [300, 150, 200] as Vec3 } : component) };
    const settled = settleAims(moved).scene;
    near(rotate(settled.components[2].orientation, [-1, 0, 0]), normalize([-100, -50, -200]));
    assert.ok(traceScene(settled).checks.some((check) => check.kind === "blocked" && check.componentId === "dump"));
  });

  it("faces the last stop of a saved Beam in the drawn-Beam view", () => {
    const data = scene([newComponent("laser-source", "laser", 0, 200), newComponent("beam-block", "dump", 0, 0)]);
    data.beams = [{ id: "beam", path: ["laser", "dump"], color: "#ffffff" }];
    const settled = settleAngles(data);
    near(rotate(settled.components[1].orientation, [-1, 0, 0]), [0, 0, 1]);
    assert.equal(derivedAngleBeam(data.beams, data.components[1])?.id, "beam");
  });

  it("does not turn toward a traced Beam that misses its height", () => {
    const data = scene([newComponent("laser-source", "laser", 0, 0),
      { ...newComponent("beam-block", "dump", 200, 0), position: [200, 160, 0] as Vec3,
        orientation: fromYawDeg(35) }]);
    assert.equal(settleAims(data).scene, data);
  });

  it("keeps its hand-set orientation at the start of a saved Beam", () => {
    const data = scene([{ ...newComponent("beam-block", "dump", 0, 0), orientation: fromYawDeg(35) },
      newComponent("photodiode", "pd", 200, 0)]);
    data.beams = [{ id: "beam", path: ["dump", "pd"], color: "#ffffff" }];
    assert.deepEqual(settleAngles(data).components[0], data.components[0]);
    assert.equal(derivedAngleBeam(data.beams, data.components[0]), undefined);
  });

  it("keeps its orientation when no light reaches it", () => {
    const dump = { ...newComponent("beam-block", "dump", 0, 0), orientation: fromYawDeg(35) };
    const data = scene([dump]);
    assert.equal(settleAims(data).scene, data);
    assert.equal(settleAngles(data), data);
  });
});
