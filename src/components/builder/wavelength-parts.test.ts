import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { settleAims } from "./aim-settling.ts";
import { radiusMm, wavelengthNm } from "./gaussian-beam.ts";
import { readMonitor } from "./monitor.ts";
import { polarizationEllipse } from "./polarization-ellipse.ts";
import { fromYawDeg, fromYawPitchRollDeg } from "./quaternion.ts";
import { parseScene } from "./scene-file.ts";
import { legLight, traceRoutes } from "./trace-routes.ts";
import { traceScene, tracedBeamLengthMm, type TraceSegment } from "./trace-scene.ts";
import { type Beam, type BuilderComponent, type BuilderSceneData, type ComponentType, EMPTY_SCENE, lightColorOf } from "./types.ts";

const part = (id: string, type: ComponentType, x: number, z: number, extra: Partial<BuilderComponent> = {}): BuilderComponent => ({
  id, type, position: [x, 100, z], orientation: fromYawDeg(0), ...extra,
});
const rolled = (rollDeg: number) => ({ orientation: fromYawPitchRollDeg({ yawDeg: 0, pitchDeg: 0, rollDeg }) });
const scene = (...components: BuilderComponent[]): BuilderSceneData => ({ ...EMPTY_SCENE, components });
const settled = (...components: BuilderComponent[]) => settleAims(scene(...components)).scene;
const segmentsOf = (data: BuilderSceneData, laserId = "laser") => traceScene(data).trees.find((tree) => tree.laserId === laserId)!.segments;
const near = (actual: number, expected: number, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} is not ${expected}`);
const nm = (segment: TraceSegment) => Math.round(wavelengthNm(segment.gaussian!));

describe("a quarter-wave plate", () => {
  const through = (...plates: BuilderComponent[]) => segmentsOf(scene(part("laser", "laser-source", 0, 0), ...plates, part("pd", "photodiode", 400, 0))).at(-1)!;

  it("turns level light circular at 45°, and leaves it linear along its axis", () => {
    const circular = polarizationEllipse(through(part("q", "quarter-waveplate", 100, 0, rolled(45))).field!)!;
    const kept = polarizationEllipse(through(part("q", "quarter-waveplate", 100, 0)).field!)!;
    const minorOverMajor = (ellipse: typeof circular) => Math.hypot(...ellipse.minor) / Math.hypot(...ellipse.major);
    near(minorOverMajor(circular), 1);
    near(minorOverMajor(kept), 0);
  });

  it("sends light back from a mirror out of the other port of a polarizing cube", () => {
    const data = scene(
      part("laser", "laser-source", 0, 0), part("cube", "beam-splitter", 100, 0, { cubeMode: "polarizing" }),
      part("q", "quarter-waveplate", 200, 0, rolled(45)), part("m", "mirror-mount", 300, 0, { orientation: fromYawDeg(180) }),
    );
    const out = segmentsOf(data).filter((segment) => segment.toId === null);
    assert.equal(out.length, 1);
    near(out[0].power, 1, 1e-6);
    near(Math.abs(out[0].direction![2]), 1);
  });
});

describe("a dichroic mirror", () => {
  it("sends light by its wavelength and never divides it", () => {
    fc.assert(fc.property(
      fc.integer({ min: 200, max: 5000 }), fc.integer({ min: 200, max: 5000 }), fc.constantFrom<"longer" | "shorter">("longer", "shorter"),
      (beamWavelengthNm, dichroicCutoffNm, dichroicPasses) => {
        const last = segmentsOf(scene(
          part("laser", "laser-source", -200, 0, { beamWavelengthNm, beamWaistMm: 1 }),
          part("d", "dichroic-mirror", 0, 0, { orientation: fromYawDeg(45), dichroicCutoffNm, dichroicPasses }),
        )).at(-1)!;
        const passes = (beamWavelengthNm >= dichroicCutoffNm) === (dichroicPasses === "longer");
        assert.equal(last.arm, passes ? "through" : "reflected");
        near(last.direction![0], passes ? 1 : 0);
        near(last.power, 1, 0.01);
      },
    ));
  });

  for (const order of ["red first", "blue first"]) {
    it(`joins two lasers on one line, aiming the one it reflects (${order})`, () => {
      const lasers = [
        part("red", "laser-source", -200, 0, { beamWavelengthNm: 780 }),
        part("blue", "laser-source", 0, -200, { beamWavelengthNm: 461, orientation: fromYawDeg(-90) }),
      ];
      const data = settled(...(order === "red first" ? lasers : lasers.toReversed()), part("d", "dichroic-mirror", 0, 0, { aim: "pd" }), part("pd", "photodiode", 200, 0));
      for (const id of ["red", "blue"]) {
        const last = segmentsOf(data, id).at(-1)!;
        assert.equal(last.toId, "pd", id);
        near(last.direction![0], 1);
        near(last.toMm[2], 0, 1e-6);
      }
    });
  }

  it("still turns to face light it only passes", () => {
    const { scene: data, statuses } = settleAims(scene(part("laser", "laser-source", -200, 0), part("d", "dichroic-mirror", 0, 0)));
    assert.equal(statuses.get("d")?.kind, "snapped");
    assert.equal(segmentsOf(data).at(-1)!.arm, "through");
  });
});

describe("a nonlinear crystal", () => {
  const bench = (crystal: Partial<BuilderComponent> = {}, laser: Partial<BuilderComponent> = {}) => scene(
    part("laser", "laser-source", 0, 0, laser), part("x", "nonlinear-crystal", 100, 0, crystal), part("pd", "photodiode", 300, 0),
  );
  const outputs = (data: BuilderSceneData) => {
    const after = segmentsOf(data).filter((segment) => segment.fromId === "x");
    return { rest: after.find((segment) => !segment.harmonic), harmonic: after.find((segment) => segment.harmonic === 2) };
  };

  it("makes light at half the wavelength, √2 narrower, crossed to what drives it", () => {
    const { rest, harmonic } = outputs(bench());
    assert.deepEqual([nm(rest!), nm(harmonic!)], [780, 390]);
    near(radiusMm(harmonic!.gaussian!), radiusMm(rest!.gaussian!) / Math.SQRT2);
    near(harmonic!.power, 0.1, 1e-6);
    near(Math.abs(polarizationEllipse(rest!.field!)!.major[2]), 1);
    near(Math.abs(polarizationEllipse(harmonic!.field!)!.major[1]), 1);
    assert.deepEqual([harmonic!.lightFromId, harmonic!.path, rest!.path], ["x", ["laser", "x", "pd"], ["laser", "x", "pd"]]);
  });

  it("follows cos⁴ of the angle to its axis, and loses no power", () => {
    fc.assert(fc.property(fc.double({ min: -90, max: 90, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (rollDeg, doublingEfficiency) => {
      const data = bench({ ...rolled(rollDeg), doublingEfficiency });
      const arriving = segmentsOf(data)[0].power;
      const { rest, harmonic } = outputs(data);
      near(harmonic?.power ?? 0, arriving * doublingEfficiency * Math.cos(rollDeg * Math.PI / 180) ** 4, 1e-6);
      near((harmonic?.power ?? 0) + (rest?.power ?? 0), arriving, 1e-6);
    }));
  });

  it("doubles again in a second crystal turned to the doubled light", () => {
    const data = scene(
      part("laser", "laser-source", 0, 0, { beamWavelengthNm: 1064 }), part("x", "nonlinear-crystal", 100, 0),
      part("y", "nonlinear-crystal", 200, 0, rolled(90)), part("pd", "photodiode", 300, 0),
    );
    const last = segmentsOf(data).filter((segment) => segment.toId === "pd");
    assert.deepEqual(last.map((segment) => [nm(segment), segment.harmonic, segment.lightFromId]).sort((a, b) => Number(a[0]) - Number(b[0])),
      [[266, 4, "y"], [532, 2, "x"], [1064, undefined, undefined]]);
    assert.equal(new Set(last.map((segment) => segment.routeId)).size, 3);
  });

  it("gives each colour its own saved Beam, though both take one path", () => {
    const path = ["laser", "x", "pd"];
    const beams: Beam[] = [{ id: "fundamental", path, color: "#ff0000" }, { id: "doubled", path, color: "#0000ff", harmonic: 2 }];
    for (const order of [beams, beams.toReversed()]) {
      const data = parseScene(JSON.parse(JSON.stringify({ ...bench({ doubledColor: "#123456" }), beams: order })))!;
      const trace = traceScene(data);
      const routes = traceRoutes(trace, data.beams);
      assert.deepEqual(routes.map((route) => [route.beam?.id, route.harmonic]).sort(), [["doubled", 2], ["fundamental", undefined]]);
      for (const beam of data.beams) assert.ok(tracedBeamLengthMm(trace, beam));
      const doubled = routes.find((route) => route.harmonic === 2)!;
      const colours = doubled.segments.map((segment) => {
        const light = legLight(doubled, segment);
        return "beam" in light ? light.beam.color : lightColorOf(data.components, light.lightFromId);
      });
      assert.deepEqual(colours, [lightColorOf(data.components, "laser"), "#0000ff"]);
    }
  });

  it("reads as two spots on a Monitor, named by wavelength and never compared", () => {
    const reading = readMonitor(traceScene(bench()), [200, 100, 0], [1, 0, 0], (id) => id);
    assert.deepEqual(reading.spots.map((spot) => spot.name).sort(), ["390 nm", "780 nm"]);
    assert.deepEqual(reading.pairs, []);
  });

  it("is parted from what drives it by a new dichroic mirror", () => {
    const data = settled(
      part("laser", "laser-source", 0, 0), part("x", "nonlinear-crystal", 100, 0), part("d", "dichroic-mirror", 200, 0),
      part("red", "photodiode", 400, 0),
    );
    const last = segmentsOf(data).filter((segment) => segment.fromId === "d");
    assert.deepEqual(last.map((segment) => [nm(segment), segment.arm]).sort(), [[390, "reflected"], [780, "through"]]);
  });
});
