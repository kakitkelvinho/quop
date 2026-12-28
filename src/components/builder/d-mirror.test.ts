import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { flipFold, settleAims } from "./aim-settling.ts";
import { D_MIRROR_EDGE_MM } from "./component-surfaces.ts";
import { fractionPastEdge } from "./gaussian-beam.ts";
import { fromYawDeg } from "./quaternion.ts";
import { traceScene } from "./trace-scene.ts";
import { type BuilderComponent, type BuilderSceneData, type ComponentType, EMPTY_SCENE } from "./types.ts";

const part = (id: string, type: ComponentType, x: number, z: number, extra: Partial<BuilderComponent> = {}): BuilderComponent => ({
  id, type, position: [x, 100, z], orientation: fromYawDeg(0), ...extra,
});
const scene = (...components: BuilderComponent[]): BuilderSceneData => ({ ...EMPTY_SCENE, components });
const settled = (...components: BuilderComponent[]) => settleAims(scene(...components)).scene;
const lastStop = (data: BuilderSceneData, laserId: string) =>
  traceScene(data).trees.find((tree) => tree.laserId === laserId)!.segments.at(-1)!;
const checks = (data: BuilderSceneData, kind: string) => traceScene(data).checks.filter((check) => check.kind === kind);
/** From the centre of a 45° D mirror to its edge, square to the light. */
const EDGE_AT_45_MM = D_MIRROR_EDGE_MM * Math.SQRT1_2;

describe("a D mirror", () => {
  for (const order of ["picked light first", "passing light first"]) {
    it(`picks one beam off and lets its neighbour 10 mm away by (${order})`, () => {
      const lasers = [part("pick", "laser-source", -200, 0), part("by", "laser-source", -200, -10)];
      const data = settled(
        ...(order === "picked light first" ? lasers : lasers.toReversed()),
        part("d", "d-mirror", 0, 0), part("pd", "photodiode", 0, 200, { orientation: fromYawDeg(-90) }), part("far", "photodiode", 200, -10),
      );
      assert.equal(lastStop(data, "pick").toId, "pd");
      assert.equal(lastStop(data, "by").toId, "far");
      assert.ok(Math.abs(lastStop(data, "by").power - 1) < 1e-6);
      assert.deepEqual(traceScene(data).checks, []);
    });
  }

  it("reflects light on its glass, lets light by its straight edge, and reports a miss past its rim", () => {
    fc.assert(fc.property(fc.constantFrom<1 | -1>(1, -1), fc.double({ min: -8, max: 8, noNaN: true }), (edgeSide, offsetMm) => {
      fc.pre(Math.abs(Math.abs(offsetMm) - EDGE_AT_45_MM) > 1e-6);
      // Fold +1 at 45°: the straight edge, on local +z, is toward −z on the Table.
      const [mirror] = settled(part("d", "d-mirror", 0, 0, { edgeSide }), part("guide", "laser-source", -200, 0)).components;
      const data = scene(part("laser", "laser-source", -200, offsetMm), mirror);
      const towardEdgeMm = -edgeSide * offsetMm;
      // The Reference point is midway across the glass, so its rim is as far the other way.
      assert.equal(traceScene(data).trees[0].segments[0].toId, Math.abs(towardEdgeMm) > EDGE_AT_45_MM ? null : "d");
      assert.equal(checks(data, "missed-aperture").length, towardEdgeMm < -EDGE_AT_45_MM ? 1 : 0);
    }));
  });

  it("clips what falls beyond its edge, and takes the same share from light passing at that distance", () => {
    const wide = { beamWaistMm: 3, beamWavelengthNm: 780 };
    const mirror = settled(part("d", "d-mirror", 0, 0), part("guide", "laser-source", -200, 0)).components[0];
    const passing = scene(part("laser", "laser-source", -200, -EDGE_AT_45_MM - 2, wide), mirror, part("pd", "filter", 200, -EDGE_AT_45_MM - 2), part("end", "camera", 300, -EDGE_AT_45_MM - 2));
    const share = fractionPastEdge(3, 2);
    assert.ok(Math.abs(lastStop(passing, "laser").power - share) < 0.002, `${lastStop(passing, "laser").power} is not ${share}`);
    assert.match(checks(passing, "clipped")[0].message, /^d: its edge clips 9% of the light passing it$/);
    const cut = scene(part("laser", "laser-source", -200, -EDGE_AT_45_MM + 0.001, { beamWaistMm: 0.5 }), mirror);
    assert.ok(Math.abs(lastStop(cut, "laser").power - 0.5) < 0.01);
    assert.equal(checks(cut, "clipped").length, 1);
  });

  it("keeps its straight edge away from the reflected light when flipped", () => {
    const start = scene(part("laser", "laser-source", -200, 0), part("by", "laser-source", -200, 10), part("d", "d-mirror", 0, 0));
    const flipped = settleAims(flipFold(start, "d")).scene;
    const leaving = lastStop(flipped, "laser").direction!;
    assert.ok(leaving[2] < -0.99);
    assert.deepEqual(lastStop(flipped, "by").path, ["by"]);
  });
});

describe("the share of a Gaussian past a straight edge", () => {
  it("is half at the centre, all of it far inside, and sums to one across the edge", () => {
    assert.ok(Math.abs(fractionPastEdge(1, 0) - 0.5) < 1e-6);
    assert.ok(Math.abs(fractionPastEdge(1, 5) - 1) < 1e-6);
    // ½·erfc(1/√2): one standard deviation of a Gaussian whose 1/e² radius is 2σ
    assert.ok(Math.abs(fractionPastEdge(2, -1) - 0.158655) < 1e-5);
    fc.assert(fc.property(fc.double({ min: 0.01, max: 20, noNaN: true }), fc.double({ min: -30, max: 30, noNaN: true }), (w, d) =>
      Math.abs(fractionPastEdge(w, d) + fractionPastEdge(w, -d) - 1) < 1e-9));
  });
});
