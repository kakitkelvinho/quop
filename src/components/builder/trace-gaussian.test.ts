import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { gaussianFromLaser, propagate, radiusAfterMm, radiusMm, throughThinLens } from "./gaussian-beam.ts";
import { fromYawDeg } from "./quaternion.ts";
import { segmentRadiusMm, traceScene } from "./trace-scene.ts";
import type { BuilderComponent, BuilderSceneData, ComponentType } from "./types.ts";
import { SCENE_VERSION, parseScene } from "./types.ts";

const part = (id: string, type: ComponentType, x: number, extra: Partial<BuilderComponent> = {}): BuilderComponent => ({
  id, type, position: [x, 100, 0], orientation: fromYawDeg(0), ...extra,
});

function scene(components: BuilderComponent[]): BuilderSceneData {
  const parsed = parseScene({ version: SCENE_VERSION, components, beams: [] });
  assert.ok(parsed);
  return parsed;
}

function near(actual: number, expected: number, relative = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= relative * Math.abs(expected), `${actual} is not ${expected}`);
}

// A 1 mm waist at 780 nm has a 4 m Rayleigh range: a beam this size crosses a table without changing.
const laser = (extra: Partial<BuilderComponent> = {}) => part("laser", "laser-source", 0, extra);

describe("the traced Gaussian beam", () => {
  it("grows in free space as the textbook w(z) from the laser's waist", () => {
    const { trees } = traceScene(scene([laser({ beamWaistMm: 1, beamWavelengthNm: 780, beamWaistOffsetMm: 0 }), part("pd", "photodiode", 2000)]));
    const [segment] = trees[0].segments;
    assert.ok(segment.gaussian);
    const rayleighMm = (Math.PI * 1) / 780e-6;
    near(radiusAfterMm(segment.gaussian, 2000), Math.hypot(1, 2000 / rayleighMm));
  });

  it("starts each segment where the last ended, so a mirror and a window leave it alone", () => {
    const { trees } = traceScene(scene([
      laser(), part("w", "filter", 300), part("pd", "photodiode", 900),
    ]));
    const [first, second] = trees[0].segments;
    assert.ok(first.gaussian && second.gaussian);
    near(radiusMm(second.gaussian), radiusAfterMm(first.gaussian, 300));
    assert.equal(second.gaussian.rayleighMm, first.gaussian.rayleighMm);
  });

  it("is focused by a lens, as the thin-lens ABCD law says", () => {
    const l = laser({ beamWaistMm: 2 });
    const { trees } = traceScene(scene([l, part("lens", "lens", 400, { focalLength: 150 }), part("pd", "photodiode", 800)]));
    const [, after] = trees[0].segments;
    const beam = gaussianFromLaser({ waistRadiusMm: 2, wavelengthNm: 780, m2: 1, waistOffsetMm: 0 });
    const expected = throughThinLens(propagate(beam, 400), 150);
    assert.ok(after.gaussian);
    near(after.gaussian.zMm, expected.zMm, 1e-9);
    near(after.gaussian.rayleighMm, expected.rayleighMm, 1e-9);
    assert.ok(radiusAfterMm(after.gaussian, 150) < 0.1 * 2, "a 2 mm beam through f = 150 is far smaller at the focus");
  });

  it("goes through a beam splitter into both arms unchanged", () => {
    const { trees } = traceScene(scene([laser(), part("bs", "beam-splitter", 300), part("pd", "photodiode", 700)]));
    // the two halves leave the cube's diagonal together, so they start with the same q
    const arms = trees[0].segments.filter((segment) => segment.power === 0.5 && segment.fromId === "bs");
    const through = arms.find((segment) => segment.arm === "through");
    const reflected = arms.find((segment) => segment.arm === "reflected");
    assert.deepEqual(through?.gaussian, reflected?.gaussian);
  });

  it("follows the laser's waist position: a waist 500 mm downstream is smallest there", () => {
    const { trees } = traceScene(scene([laser({ beamWaistMm: 0.3, beamWaistOffsetMm: 500 }), part("pd", "photodiode", 1000)]));
    const [segment] = trees[0].segments;
    near(radiusAfterMm(segment.gaussian!, 500), 0.3);
    assert.ok(radiusMm(segment.gaussian!) > 0.3);
  });
});

describe("the clipped check", () => {
  const clipped = (components: BuilderComponent[]) => traceScene(scene(components)).checks.filter((check) => check.kind === "clipped");

  it("is silent for a default beam on a bench of ordinary optics", () => {
    assert.deepEqual(clipped([laser(), part("m", "mirror-mount", 300), part("lens", "lens", 600), part("pd", "photodiode", 900)]), []);
  });

  it("names a lens too small for the beam, with the share lost", () => {
    // 20 mm waist radius against a 12.7 mm radius lens: 1 − exp(−2·12.7²/20²) is 55% lost
    const [check] = clipped([laser({ beamWaistMm: 20, beamWavelengthNm: 780 }), part("lens", "lens", 200, { label: "L1" })]);
    assert.equal(check.componentId, "lens");
    assert.match(check.message, /^L1: clips \d+% of the beam$/);
  });

  it("reads the beam radius at the optic, not at the laser: a beam that has spread clips later", () => {
    const small = { beamWaistMm: 0.01, beamWavelengthNm: 1000 };
    assert.deepEqual(clipped([laser(small), part("lens", "lens", 5)]), []);
    assert.equal(clipped([laser(small), part("lens", "lens", 5000)]).length, 1);
  });

  it("finds a beam wider than a photodiode's chip", () => {
    assert.equal(clipped([laser({ beamWaistMm: 4 }), part("pd", "photodiode", 300)]).length, 1);
  });
});

describe("a clipped beam's power", () => {
  const powerAfter = (components: BuilderComponent[], from: string) =>
    traceScene(scene(components)).trees[0].segments.find((segment) => segment.fromId === from)?.power;

  it("leaves a lens as 1 − exp(−2a²/w²) of what arrived, and stays 1 when nothing is clipped", () => {
    // 20 mm waist at the lens face against its 12.7 mm radius
    near(powerAfter([laser({ beamWaistMm: 20, beamWaistOffsetMm: -200 }), part("lens", "lens", 0.001)], "lens")!, 1 - Math.exp((-2 * 12.7 ** 2) / 20 ** 2), 1e-3);
    assert.equal(powerAfter([laser(), part("lens", "lens", 300)], "lens"), 1);
  });

  it("is lost only once: a polarizer after a clip does not count it as absorbed", () => {
    const result = traceScene(scene([laser({ beamWaistMm: 20 }), part("lens", "lens", 100), part("p", "polarizer", 300)]));
    assert.ok(!result.losses?.some((loss) => loss.componentId === "p" && loss.power > 0.5));
  });
});

describe("a segment's beam radius", () => {
  it("is w(z) at its start and, one segment length on, at its end", () => {
    const { trees } = traceScene(scene([laser({ beamWaistMm: 1, beamWavelengthNm: 780 }), part("pd", "photodiode", 2000)]));
    const [segment] = trees[0].segments;
    const rayleighMm = (Math.PI * 1) / 780e-6;
    near(segmentRadiusMm(segment, "start")!, 1);
    near(segmentRadiusMm(segment, "end")!, Math.hypot(1, 2000 / rayleighMm));
  });
});
