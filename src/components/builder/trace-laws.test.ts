import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { orientationForNormal } from "./aim-settling.ts";
import { determinant, freeSpace, multiply, thinLens } from "./ray-matrix.ts";
import { component, norm2 } from "./polarization.ts";
import { add, fromYawDeg, fromYawPitchRollDeg, normalize, scale } from "./quaternion.ts";
import { traceScene } from "./trace-scene.ts";
import { newComponent, SCENE_VERSION, type BuilderComponent, type BuilderSceneData } from "./types.ts";

const finite = (min: number, max: number) => fc.double({ min, max, noNaN: true });
const near = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-7 * Math.max(1, Math.abs(expected)), `${actual} differs from ${expected}`);
const scene = (components: BuilderComponent[]): BuilderSceneData => ({
  version: SCENE_VERSION, components, beams: [], connections: [], frames: [], groups: [],
});
const part = (type: BuilderComponent["type"], id: string, x: number, y = 100, z = 0): BuilderComponent => ({
  ...newComponent(type, id, x, z), position: [x, y, z],
});

describe("optical laws connected to the tracer", () => {
  it("traces the thin-lens slope and Gaussian q predicted by the same unit-determinant ABCD matrix", () => {
    fc.assert(fc.property(finite(50, 300), finite(50, 500), finite(-2, 2), finite(-0.01, 0.01), finite(0.1, 0.5),
      (distanceMm, focalLength, heightMm, slope, waistMm) => {
        const laser = { ...part("laser-source", "laser", 0, 100 + heightMm),
          orientation: orientationForNormal(normalize([1, slope, 0])), beamWaistMm: waistMm, beamWavelengthNm: 780 };
        const trace = traceScene(scene([laser, { ...part("lens", "lens", distanceMm), focalLength }]));
        const [before, after] = trace.trees[0].segments;
        assert.equal(before.toId, "lens");
        assert.equal(after.fromId, "lens");
        const matrix = multiply(thinLens(focalLength), freeSpace(distanceMm));
        near(determinant(matrix), 1);
        near(before.toMm[1] - 100, matrix.a * heightMm + matrix.b * slope);
        near(after.direction![1] / after.direction![0], matrix.c * heightMm + matrix.d * slope);
        assert.ok(before.gaussian && after.gaussian && after.field);
        // q uses the actual 3D free-space distance, while the paraxial slope uses x.
        const travelMm = Math.hypot(distanceMm, distanceMm * slope);
        const qMatrix = multiply(thinLens(focalLength), freeSpace(travelMm));
        const q = before.gaussian;
        const nr = qMatrix.a * q.zMm + qMatrix.b;
        const ni = qMatrix.a * q.rayleighMm;
        const dr = qMatrix.c * q.zMm + qMatrix.d;
        const di = qMatrix.c * q.rayleighMm;
        near(after.gaussian.zMm, (nr * dr + ni * di) / (dr * dr + di * di));
        near(after.gaussian.rayleighMm, (ni * dr - nr * di) / (dr * dr + di * di));
        near(after.power, 1);
        near(norm2(after.field), 1);
        const longitudinal = component(after.field, after.direction!);
        near(Math.hypot(longitudinal.re, longitudinal.im), 0);
      }), { numRuns: 200 });
  });

  it("traces the Jones half-wave law into the two PBS detector powers", () => {
    fc.assert(fc.property(finite(-90, 90), finite(-90, 90), (sourceAngle, rollDeg) => {
      const trace = traceScene(scene([
        { ...part("laser-source", "laser", 0), polarizationAngleDeg: sourceAngle },
        { ...part("waveplate", "plate", 100), orientation: fromYawPitchRollDeg({ yawDeg: 0, pitchDeg: 0, rollDeg }) },
        { ...part("beam-splitter", "cube", 200), cubeMode: "polarizing" },
        part("photodiode", "through", 300),
        { ...part("photodiode", "reflected", 200, 100, 100), orientation: fromYawDeg(90) },
      ]));
      const segments = trace.trees[0].segments;
      const through = segments.find((entry) => entry.toId === "through");
      const reflected = segments.find((entry) => entry.toId === "reflected");
      const angle = (2 * rollDeg - sourceAngle) * Math.PI / 180;
      near(through?.power ?? 0, Math.cos(angle) ** 2);
      near(reflected?.power ?? 0, Math.sin(angle) ** 2);
      near((through?.power ?? 0) + (reflected?.power ?? 0), 1);
      for (const end of [through, reflected]) if (end) {
        assert.ok(end.field);
        near(norm2(end.field), 1);
        const along = component(end.field, end.direction!);
        near(Math.hypot(along.re, along.im), 0);
      }
    }), { numRuns: 200 });
  });

  it("retraces an oblique Mirror path in 3D when source and detector exchange places", () => {
    fc.assert(fc.property(finite(30, 100), finite(30, 100), finite(-100, -30), (dy, dz, dx) => {
      const centre = [200, 200, 0] as const;
      const direction = normalize([dx, dy, dz]);
      const target = add([...centre], scale(direction, 150));
      const mirror = { ...part("mirror-mount", "mirror", 200, 200),
        orientation: orientationForNormal(normalize([direction[0] - 1, direction[1], direction[2]])) };
      const forward = traceScene(scene([part("laser-source", "laser", 0, 200), mirror,
        { ...part("photodiode", "pd", 0), position: target, orientation: orientationForNormal(direction) }]));
      const backward = traceScene(scene([
        { ...part("laser-source", "laser", 0), position: target, orientation: orientationForNormal(scale(direction, -1)) },
        mirror, { ...part("photodiode", "pd", 0, 200), orientation: fromYawDeg(180) },
      ]));
      assert.deepEqual(forward.trees[0].segments.map((entry) => entry.toId), ["mirror", "pd"]);
      assert.deepEqual(backward.trees[0].segments.map((entry) => entry.toId), ["mirror", "pd"]);
      near(forward.trees[0].segments[1].pathLengthMm, 350);
      near(backward.trees[0].segments[1].pathLengthMm, 350);
      near(backward.trees[0].segments[1].power, 1);
    }));
  });

  it("rotates traced light in the same lab direction on forward and reverse Faraday passes", () => {
    fc.assert(fc.property(finite(-60, 60), finite(20, 70), (sourceAngle, faradayAngleDeg) => {
      const run = (backward: boolean) => traceScene(scene([
        { ...part("laser-source", "laser", backward ? 200 : 0),
          orientation: fromYawDeg(backward ? 180 : 0), polarizationAngleDeg: backward ? 180 - sourceAngle : sourceAngle },
        { ...part("faraday-rotator", "f", 100), faradayAngleDeg },
        { ...part("photodiode", "pd", backward ? 0 : 200), orientation: fromYawDeg(backward ? 180 : 0) },
      ])).trees[0].segments;
      const forward = run(false);
      const backward = run(true);
      for (const segments of [forward, backward]) {
        assert.deepEqual(segments.map((entry) => entry.toId), ["f", "pd"]);
        const after = segments[1];
        assert.ok(after.field);
        const angle = (sourceAngle + faradayAngleDeg) * Math.PI / 180;
        near(after.field[1].re, Math.sin(angle));
        near(after.field[2].re, -Math.cos(angle));
        near(norm2(after.field), 1);
        near(after.power, 1);
      }
    }));
  });

  it("passes the forward isolator path and blocks the return instead of asserting lossless reversibility", () => {
    const trace = traceScene(scene([
      part("laser-source", "laser", 0), part("faraday-isolator", "i", 100), part("mirror-mount", "m", 200),
    ]));
    assert.deepEqual(trace.trees[0].segments.map((entry) => entry.toId), ["i", "m", "i"]);
    assert.ok(trace.checks.some((entry) => entry.kind === "blocked" && entry.componentId === "i"));
    near(trace.trees[0].segments.at(-1)!.power, 1);
  });
});
