import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { aimAt, catchAims, flipFold, insertIntoAimedPath, settleAims } from "./aim-settling.ts";
import { fromYawDeg, fromYawPitchRollDeg, length, normalize, rotate, type Vec3 } from "./quaternion.ts";
import { traceScene } from "./trace-scene.ts";
import { newComponent, SCENE_VERSION, type Beam, type BuilderComponent, type BuilderSceneData } from "./types.ts";

function part(type: BuilderComponent["type"], id: string, x: number, y: number, z: number): BuilderComponent {
  return { ...newComponent(type, id, x, z), position: [x, y, z] };
}

function scene(components: BuilderComponent[], beams: Beam[] = []): BuilderSceneData {
  return { version: SCENE_VERSION, components, beams, connections: [], frames: [], groups: [] };
}

function at(data: BuilderSceneData, id: string): BuilderComponent {
  const component = data.components.find((entry) => entry.id === id);
  assert.ok(component);
  return component;
}

function near(a: Vec3, b: Vec3, tolerance = 1e-8): void {
  assert.ok(length([a[0] - b[0], a[1] - b[1], a[2] - b[2]]) < tolerance, `${a} differs from ${b}`);
}

describe("aim settling", () => {
  it("settles an aimed path in a few passes and traces through it", () => {
    const data = scene([
      part("laser-source", "laser", 0, 100, 0),
      { ...part("mirror-mount", "m1", 100, 100, 0), aim: "m2" },
      { ...part("mirror-mount", "m2", 100, 100, 100), aim: "pd" },
      part("photodiode", "pd", 200, 100, 100),
    ]);
    const settled = settleAims(data);
    assert.ok(settled.passes <= 4);
    assert.equal(settled.statuses.get("m1")?.kind, "aimed");
    assert.equal(settled.statuses.get("m2")?.kind, "aimed");
    assert.deepEqual(traceScene(settled.scene).trees[0].segments.slice(0, 3).map((segment) => segment.toId), ["m1", "m2", "pd"]);
  });

  it("points a Beam cube's diagonal reflection at its aim while transmitting the other branch", () => {
    const data = scene([
      part("laser-source", "laser", 0, 100, 0),
      { ...part("beam-splitter", "cube", 100, 100, 0), aim: "reflected" },
      part("photodiode", "through", 200, 100, 0),
      { ...part("photodiode", "reflected", 100, 100, 100), orientation: fromYawDeg(90) },
    ]);
    const result = traceScene(settleAims(data).scene);
    assert.ok(result.trees[0].segments.some((segment) => segment.toId === "through"));
    assert.ok(result.trees[0].segments.some((segment) => segment.toId === "reflected"));
  });

  it("flips an unaimed 45° Mirror to the other side and clears an aim", () => {
    const data = scene([part("laser-source", "laser", 0, 100, 0), part("mirror-mount", "m", 100, 100, 0)]);
    const first = traceScene(settleAims(data).scene).trees[0].segments[1];
    const flipped = flipFold(settleAims(data).scene, "m");
    const second = traceScene(settleAims(flipped).scene).trees[0].segments[1];
    assert.ok(first.toMm[2] > 0);
    assert.ok(second.toMm[2] < 0);
    assert.equal(at(flipped, "m").fold, -1);
    assert.equal(at(flipFold(aimAt(data, "m", "laser"), "m"), "m").aim, undefined);
  });

  it("catches a detector on release and follows it when dragged", () => {
    const data = scene([
      part("laser-source", "laser", 0, 100, 0), part("mirror-mount", "m", 100, 100, 0),
      { ...part("photodiode", "pd", 100, 100, 100), orientation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] },
    ]);
    const caught = catchAims(settleAims(data).scene, "pd");
    assert.equal(at(caught, "m").aim, "pd");
    const moved = { ...caught, components: caught.components.map((component) => component.id === "pd" ? { ...component, position: [150, 100, 100] as Vec3 } : component) };
    const settled = settleAims(moved).scene;
    const leaving = traceScene(settled).trees[0].segments.find((segment) => segment.fromId === "m");
    assert.ok(leaving);
    near(normalize([leaving.toMm[0] - leaving.fromMm[0], leaving.toMm[1] - leaving.fromMm[1], leaving.toMm[2] - leaving.fromMm[2]]), normalize([50, 0, 100]));
  });

  it("keeps a flipped Mirror flipped and unaimed when an unrelated Component is dragged", () => {
    const data = scene([
      part("laser-source", "laser", 0, 100, 0), { ...part("mirror-mount", "m", 100, 100, 0), aim: "left" },
      { ...part("photodiode", "left", 100, 100, 100), orientation: fromYawDeg(90) },
      { ...part("photodiode", "right", 100, 100, -100), orientation: fromYawDeg(270) },
      part("photodiode", "other", 300, 100, 300),
    ]);
    const flipped = settleAims(flipFold(settleAims(data).scene, "m")).scene;
    assert.ok(traceScene(flipped).trees[0].segments.some((segment) => segment.fromId === "m" && segment.toId === "right"));
    const dragged = { ...flipped, components: flipped.components.map((component) => component.id === "other" ? { ...component, position: [320, 100, 300] as Vec3 } : component) };
    const released = catchAims(settleAims(dragged).scene, "other");
    assert.equal(at(released, "m").aim, undefined);
    assert.equal(at(released, "m").fold, -1);
  });

  it("re-points an aimed Mirror when another Mirror is inserted into its light", () => {
    const data = scene([
      part("laser-source", "laser", 0, 100, 0),
      { ...part("mirror-mount", "m1", 100, 100, 0), aim: "pd" },
      part("mirror-mount", "m2", 100, 100, 100),
      part("photodiode", "pd", 100, 100, 200),
    ]);
    const next = insertIntoAimedPath(settleAims(data).scene, "m2");
    assert.equal(at(next, "m1").aim, "m2");
  });

  it("freezes its last angle when the aim target is removed", () => {
    const data = scene([
      part("laser-source", "laser", 0, 100, 0),
      { ...part("mirror-mount", "m", 100, 100, 0), aim: "pd" },
      part("photodiode", "pd", 100, 100, 100),
    ]);
    const settled = settleAims(data).scene;
    const without = { ...settled, components: settled.components.filter((component) => component.id !== "pd") };
    const result = settleAims(without);
    assert.deepEqual(at(result.scene, "m").orientation, at(settled, "m").orientation);
    assert.equal(result.statuses.get("m")?.kind, "waiting");
  });

  it("chooses the first Beams box aimer when two aim at the same Mirror", () => {
    const components = [
      part("laser-source", "laser1", 0, 100, 0), part("laser-source", "laser2", 0, 100, 200),
      { ...part("mirror-mount", "m1", 100, 100, 0), aim: "m3" },
      { ...part("mirror-mount", "m2", 100, 100, 200), aim: "m3" },
      { ...part("mirror-mount", "m3", 200, 100, 100), aim: "pd" },
      part("photodiode", "pd", 300, 100, 100),
    ];
    const first = { id: "first", path: ["laser1", "m1", "m3", "pd"], color: "#ffffff" };
    const second = { id: "second", path: ["laser2", "m2", "m3", "pd"], color: "#ffffff" };
    assert.equal(settleAims(scene(components, [first, second])).statuses.get("m3")?.previousId, "m1");
    assert.equal(settleAims(scene(components, [second, first])).statuses.get("m3")?.previousId, "m2");
  });

  for (const type of ["mirror-mount", "beam-splitter"] as const) {
    for (const behind of [false, true]) {
      for (const rises of [false, true]) {
        it(`${type} aims in full 3D ${behind ? "behind" : "ahead"} and ${rises ? "above" : "below"} its incoming Beam`, () => {
          fc.assert(fc.property(
            fc.double({ min: 30, max: 150, noNaN: true }),
            fc.double({ min: 30, max: 100, noNaN: true }),
            fc.double({ min: 30, max: 150, noNaN: true }),
            fc.double({ min: -180, max: 180, noNaN: true }),
            fc.double({ min: -60, max: 60, noNaN: true }),
            (dx, dy, dz, yawDeg, pitchDeg) => {
              const orientation = fromYawPitchRollDeg({ yawDeg, pitchDeg, rollDeg: 23 });
              const outgoing: Vec3 = [behind ? -dx : dx, rises ? dy : -dy, dz];
              const components = [
                part("laser-source", "laser", 0, 0, 0),
                { ...part(type, "optic", 200, 0, 0), aim: "target" },
                part("photodiode", "target", 200 + outgoing[0], outgoing[1], outgoing[2]),
              ].map((component) => {
                const position = rotate(orientation, component.position);
                return { ...component, orientation, position: [position[0], position[1] + 500, position[2]] as Vec3 };
              });
              const data = scene(components);
              const before = structuredClone(data);
              const settled = settleAims(data);
              assert.deepEqual(data, before);
              assert.equal(settled.statuses.get("optic")?.kind, "aimed");
              assert.ok(settled.passes < 8);
              const optic = at(settled.scene, "optic");
              assert.ok(Math.abs(Math.hypot(...optic.orientation) - 1) < 1e-9);
              assert.ok(optic.orientation[3] >= 0);
              const leaving = traceScene(settled.scene).trees[0].segments.find((segment) =>
                segment.fromId === "optic" && segment.toId === "target");
              assert.ok(leaving, "reflected light must reach the target, including after a cube face");
              near(leaving.toMm, at(settled.scene, "target").position, 1e-7);
              near(leaving.direction!, rotate(orientation, normalize(outgoing)), 1e-7);
              assert.deepEqual(settleAims(settled.scene).scene, settled.scene);
            },
          ), { numRuns: 100 });
        });
      }
    }
  }
});

describe("a Mirror turned by hand", () => {
  const turned = (orientation: BuilderComponent["orientation"]) => scene([
    part("laser-source", "laser", -200, 100, 0),
    { ...part("mirror-mount", "m", 0, 100, 0), orientation, free: true },
  ]);
  const angles = fc.record({
    yawDeg: fc.integer({ min: -180, max: 180 }),
    pitchDeg: fc.integer({ min: -20, max: 20 }),
    rollDeg: fc.integer({ min: -180, max: 180 }),
  });

  it("turns its front to the light and changes nothing about where or how the light goes", () => {
    fc.assert(fc.property(angles, (turn) => {
      const before = turned(fromYawPitchRollDeg(turn));
      const settled = settleAims(before);
      const [front, old] = [settled.scene, before].map((data) => rotate(at(data, "m").orientation, [1, 0, 0]));
      const legs = (data: BuilderSceneData) => traceScene(data).trees[0].segments;
      // a Mirror edge-on to the light lets it by
      fc.pre(legs(before)[0].toId === "m");
      assert.ok(front[0] <= 1e-6, `front ${front}`);
      near(front.map((value) => Math.abs(value)) as Vec3, old.map((value) => Math.abs(value)) as Vec3);
      const [was, is] = [legs(before), legs(settled.scene)];
      assert.equal(is.length, was.length);
      was.forEach((leg, index) => {
        near(is[index].fromMm, leg.fromMm, 1e-6);
        near(is[index].toMm, leg.toMm, 1e-6);
        assert.equal(is[index].arm, leg.arm);
        assert.ok(leg.field && is[index].field);
        leg.field.forEach((axis, i) => {
          assert.ok(Math.hypot(is[index].field![i].re - axis.re, is[index].field![i].im - axis.im) < 1e-6, "polarization");
        });
      });
      assert.equal(settleAims(settled.scene).scene, settled.scene);
    }));
  });

  it("keeps the angle it was given when its front already faces the light, or no light reaches it", () => {
    const facing = turned(fromYawDeg(150));
    assert.deepEqual(at(settleAims(facing).scene, "m").orientation, fromYawDeg(150));
    const dark = scene([{ ...part("mirror-mount", "m", 0, 100, 0), orientation: fromYawDeg(30), free: true }]);
    assert.deepEqual(at(settleAims(dark).scene, "m").orientation, fromYawDeg(30));
  });
});
