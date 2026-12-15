import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { aimAt, settleAims } from "./aim-settling.ts";
import { gaussianFromLaser, propagate } from "./gaussian-beam.ts";
import {
  MONITOR_CARD_RADIUS_MM, SPEED_OF_LIGHT_MM_PER_PS, cardAxes, cardIntensity, cardViewHalfMm, legThrough, readGaussian,
  brightestMm, cardProfile, oneOverESquaredRadiusMm, readMonitor, snapOntoLight, spotOverlap,
} from "./monitor.ts";
import { snapMovedMonitors } from "./monitor-snap.ts";
import { dot, fromYawDeg, length, rotate, type Vec3 } from "./quaternion.ts";
import { traceScene, type TraceResult, type TraceSegment } from "./trace-scene.ts";
import { SCENE_VERSION, parseScene, type BuilderComponent, type BuilderSceneData, type ComponentType } from "./types.ts";

const part = (id: string, type: ComponentType, position: Vec3, extra: Partial<BuilderComponent> = {}): BuilderComponent => ({
  id, type, position, orientation: fromYawDeg(0), ...extra,
});

function scene(components: BuilderComponent[]): BuilderSceneData {
  const parsed = parseScene({ version: SCENE_VERSION, components, beams: [] });
  assert.ok(parsed);
  return parsed;
}

function near(actual: number, expected: number, tolerance = 1e-9) {
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${actual} is not ${expected}`);
}

/** A level leg along +x at height 100 and z = `z`, for readings that need no real trace. */
function leg(fromX: number, toX: number, extra: Partial<TraceSegment> & { z?: number } = {}): TraceSegment {
  const { z = 0, ...rest } = extra;
  return {
    fromMm: [fromX, 100, z], toMm: [toX, 100, z], direction: [1, 0, 0], fromId: rest.path?.at(-1) ?? "laser", toId: null,
    path: ["laser"], power: 1, pathLengthMm: toX, startPathLengthMm: fromX, arm: "through",
    gaussian: gaussianFromLaser({ waistRadiusMm: 0.5, wavelengthNm: 780, m2: 1, waistOffsetMm: 0 }), ...rest,
  };
}

const traceOf = (...trees: { laserId: string; segments: TraceSegment[] }[]): TraceResult => ({ trees, checks: [], matchedDrawnBeamIds: [] });

describe("a Gaussian beam read at a Monitor", () => {
  const beam = gaussianFromLaser({ waistRadiusMm: 0.5, wavelengthNm: 780, m2: 1, waistOffsetMm: 0 });

  it("at the waist: radius w₀, waist here, flat wavefront", () => {
    const reading = readGaussian(beam);
    near(reading.radiusMm, 0.5);
    near(reading.waistRadiusMm, 0.5);
    assert.equal(reading.waistAheadMm, 0);
    assert.equal(reading.curvatureMm, Infinity);
    near(reading.wavelengthNm, 780);
  });

  it("one Rayleigh range on: radius √2·w₀, waist z_R behind, R = 2z_R", () => {
    const reading = readGaussian(propagate(beam, beam.rayleighMm));
    near(reading.radiusMm, Math.SQRT2 * 0.5);
    near(reading.waistAheadMm, -beam.rayleighMm);
    near(reading.curvatureMm, 2 * beam.rayleighMm);
  });

  it("reports the same waist, at the same place, from anywhere on one free-space stretch", () => {
    fc.assert(fc.property(
      fc.double({ min: 0.05, max: 3, noNaN: true }),
      fc.double({ min: -2000, max: 2000, noNaN: true }),
      fc.double({ min: -2000, max: 2000, noNaN: true }),
      (waist, a, b) => {
        const start = gaussianFromLaser({ waistRadiusMm: waist, wavelengthNm: 1064, m2: 1.2, waistOffsetMm: 0 });
        const [first, second] = [readGaussian(propagate(start, a)), readGaussian(propagate(start, b))];
        near(first.waistRadiusMm, second.waistRadiusMm, 1e-9);
        near(a + first.waistAheadMm, b + second.waistAheadMm, 1e-6);
        near(first.rayleighMm, second.rayleighMm, 1e-9);
      },
    ));
  });
});

describe("the overlap of two spots", () => {
  it("is 1 for identical spots and symmetric, never above 1", () => {
    near(spotOverlap(0.4, 0.4, 0), 1);
    fc.assert(fc.property(
      fc.double({ min: 0.01, max: 5, noNaN: true }),
      fc.double({ min: 0.01, max: 5, noNaN: true }),
      fc.double({ min: 0, max: 10, noNaN: true }),
      (a, b, d) => {
        near(spotOverlap(a, b, d), spotOverlap(b, a, d));
        assert.ok(spotOverlap(a, b, d) <= 1 + 1e-12);
      },
    ));
  });

  it("falls as exp(−2d²/(w₁² + w₂²)) for equal spots offset by d", () => {
    near(spotOverlap(0.5, 0.5, 0.3), Math.exp((-2 * 0.3 ** 2) / (2 * 0.5 ** 2)));
  });

  it("falls with a size mismatch alone: (2w₁w₂/(w₁² + w₂²))²", () => {
    near(spotOverlap(1, 2, 0), (4 / 5) ** 2);
  });
});

describe("the card", () => {
  it("has a level horizontal axis and an up axis square to the light, for any direction", () => {
    fc.assert(fc.property(fc.tuple(fc.double({ min: -1, max: 1, noNaN: true }), fc.double({ min: -1, max: 1, noNaN: true }), fc.double({ min: -1, max: 1, noNaN: true })), (raw) => {
      fc.pre(length(raw as Vec3) > 1e-3);
      const n = raw as Vec3;
      const { across, up } = cardAxes(n);
      near(length(across), 1);
      near(length(up), 1);
      near(dot(across, up), 0, 1e-9);
      near(dot(across, n) / length(n), 0, 1e-9);
      near(dot(up, n) / length(n), 0, 1e-9);
    }));
  });

  it("reads a spot at its offset: across is horizontal, up is up", () => {
    const { spots } = readMonitor(traceOf({ laserId: "laser", segments: [leg(0, 500, { z: -2 })] }), [200, 99, 0], [1, 0, 0]);
    assert.equal(spots.length, 1);
    near(spots[0].offsetMm[1], 1);
    near(Math.abs(spots[0].offsetMm[0]), 2);
  });

  it("ignores light that lands outside its 1″", () => {
    const { spots } = readMonitor(traceOf({ laserId: "laser", segments: [leg(0, 500, { z: MONITOR_CARD_RADIUS_MM + 0.1 })] }), [200, 100, 0], [1, 0, 0]);
    assert.deepEqual(spots, []);
  });

  it("ignores a leg that ends before the card or starts after it", () => {
    const trace = traceOf({ laserId: "laser", segments: [leg(0, 150), leg(250, 500)] });
    assert.deepEqual(readMonitor(trace, [200, 100, 0], [1, 0, 0]).spots, []);
  });

  it("adds intensities, and frames every spot", () => {
    const { spots } = readMonitor(traceOf({ laserId: "laser", segments: [leg(0, 500), leg(0, 500, { z: 3, path: ["laser", "m"] })] }), [200, 100, 0], [1, 0, 0]);
    const at = cardIntensity(spots, 0, 0);
    near(at, cardIntensity([spots[0]], 0, 0) + cardIntensity([spots[1]], 0, 0));
    assert.ok(cardViewHalfMm(spots) >= 3 + 2 * spots[1].gaussian!.radiusMm);
    assert.ok(cardViewHalfMm(spots) <= MONITOR_CARD_RADIUS_MM);
  });
});

describe("several spots on one card", () => {
  it("names each after the first part where its path differs, with Δ path and Δ t", () => {
    const trace = traceOf({
      laserId: "laser",
      segments: [
        leg(0, 500, { path: ["laser", "bs", "delay"], startPathLengthMm: 300 }),
        leg(0, 500, { path: ["laser", "bs", "m3"], startPathLengthMm: 280, z: 0.1 }),
      ],
    });
    const names: Record<string, string> = { delay: "Delay line", m3: "M3" };
    const reading = readMonitor(trace, [100, 100, 0], [1, 0, 0], (id) => names[id] ?? id);
    assert.deepEqual(reading.spots.map((spot) => spot.name), ["via Delay line", "via M3"]);
    assert.deepEqual(reading.spots.map((spot) => spot.pathLengthMm), [400, 380]);
    assert.deepEqual(reading.spots.map((spot) => spot.deltaPathMm), [20, 0]);
    assert.equal(reading.pairs.length, 1);
    near(reading.pairs[0].deltaTimePs, 20 / SPEED_OF_LIGHT_MM_PER_PS);
    assert.ok(reading.pairs[0].overlap > 0.9);
  });

  it("reads light that came back through the card as pass 1 and pass 2", () => {
    const trace = traceOf({
      laserId: "laser",
      segments: [
        leg(0, 500, { path: ["laser"] }),
        { ...leg(0, 500, { path: ["laser", "mirror"], startPathLengthMm: 800 }), fromMm: [500, 100, 0], toMm: [0, 100, 0], direction: [-1, 0, 0] },
      ],
    });
    const reading = readMonitor(trace, [100, 100, 0], [1, 0, 0]);
    assert.deepEqual(reading.spots.map((spot) => [spot.name, spot.pathLengthMm]), [["pass 1", 100], ["pass 2", 1200]]);
  });

  it("says which pass comes toward the viewer and which goes away", () => {
    const trace = traceOf({
      laserId: "laser",
      segments: [
        leg(0, 500, { path: ["laser"] }),
        { ...leg(0, 500, { path: ["laser", "mirror"], startPathLengthMm: 800 }), fromMm: [500, 100, 0], toMm: [0, 100, 0], direction: [-1, 0, 0] },
      ],
    });
    assert.deepEqual(readMonitor(trace, [100, 100, 0], [1, 0, 0]).spots.map((spot) => spot.towardViewer), [true, false]);
    assert.deepEqual(readMonitor(trace, [100, 100, 0], [-1, 0, 0]).spots.map((spot) => spot.towardViewer), [false, true]);
  });

  it("draws the field on the card in its axes: vertical light stands up, circular light is round", () => {
    const vertical = readMonitor(traceOf({ laserId: "laser", segments: [leg(0, 500, { field: [{ re: 0, im: 0 }, { re: 1, im: 0 }, { re: 0, im: 0 }] })] }), [100, 100, 0], [1, 0, 0]);
    const linear = vertical.spots[0].polarizationOnCard!;
    near(Math.abs(linear.major[0]), 0);
    near(Math.abs(linear.major[1]), 1);
    assert.deepEqual(linear.minor.map(Math.abs), [0, 0]);
    const h = Math.SQRT1_2;
    const circular = readMonitor(traceOf({ laserId: "laser", segments: [leg(0, 500, { field: [{ re: 0, im: 0 }, { re: h, im: 0 }, { re: 0, im: h }] })] }), [100, 100, 0], [1, 0, 0]).spots[0].polarizationOnCard!;
    near(Math.hypot(...circular.major), Math.hypot(...circular.minor), 1e-6);
  });

  it("never compares light from different lasers", () => {
    const trace = traceOf(
      { laserId: "a", segments: [leg(0, 500)] },
      { laserId: "b", segments: [leg(0, 500, { z: 0.2 })] },
    );
    const reading = readMonitor(trace, [100, 100, 0], [1, 0, 0]);
    assert.equal(reading.spots.length, 2);
    assert.deepEqual(reading.pairs, []);
    assert.ok(reading.spots.every((spot) => spot.name === undefined && spot.deltaPathMm === undefined));
    near(reading.totalPower, 2);
  });
});

describe("placing a Monitor", () => {
  const trace = traceOf({ laserId: "laser", segments: [leg(0, 500)] });

  it("snaps onto light within 5 mm in the table plane, at the light's height", () => {
    const snapped = snapOntoLight(trace, 200, 4);
    assert.deepEqual(snapped?.position, [200, 100, 0]);
    assert.deepEqual(snapped?.direction, [1, 0, 0]);
  });

  it("stays where it was dropped when no light is that close", () => {
    assert.equal(snapOntoLight(trace, 200, 6), undefined);
  });

  it("finds the leg it sits on", () => {
    assert.equal(legThrough(trace, [200, 100, 0])?.gapMm, 0);
    assert.equal(legThrough(trace, [200, 100, 20]), undefined);
  });
});

describe("a Monitor in a traced Setup", () => {
  const laser = part("laser", "laser-source", [0, 100, 0], { beamWaistMm: 1, beamWavelengthNm: 780, beamWaistOffsetMm: 0 });

  it("leaves every leg, power, polarization and q exactly as without it", () => {
    fc.assert(fc.property(fc.double({ min: 10, max: 390, noNaN: true }), fc.double({ min: -10, max: 10, noNaN: true }), (x, z) => {
      const parts = [laser, part("lens", "lens", [200, 100, 0], { focalLength: 100 }), part("pd", "photodiode", [400, 100, 0], { orientation: fromYawDeg(0) })];
      const without = traceScene(scene(parts));
      const withMonitor = traceScene(scene([...parts, part("monitor", "monitor", [x, 100, z])]));
      assert.deepEqual(withMonitor.trees, without.trees);
    }));
  });

  it("finds the focus of a lens: the same waist place from either side", () => {
    const parts = [laser, part("lens", "lens", [200, 100, 0], { focalLength: 100 }), part("pd", "photodiode", [600, 100, 0])];
    const trace = traceScene(scene(parts));
    const [before, after] = [250, 350].map((x) => readMonitor(trace, [x, 100, 0], [1, 0, 0]).spots[0].gaussian!);
    near(250 + before.waistAheadMm, 350 + after.waistAheadMm, 1e-6);
    // A 1 mm waist at 780 nm has z_R ≈ 4 m, so the focus is within a fraction of a mm of f.
    near(250 + before.waistAheadMm, 300, 1e-3);
    assert.ok(before.curvatureMm < 0, "converging before the focus");
    assert.ok(after.curvatureMm > 0, "diverging after it");
    near(before.waistRadiusMm, after.waistRadiusMm);
  });

  it("reads the split power on each arm of a Beam cube", () => {
    const cube = part("cube", "beam-splitter", [200, 100, 0]);
    const trace = traceScene(scene([laser, cube]));
    // Legs between the cube's faces stay inside it; the two arms are the legs that leave it.
    const arms = trace.trees[0].segments.filter((segment) => segment.fromId === "cube" && segment.toId === null);
    assert.equal(arms.length, 2);
    for (const arm of arms) {
      const direction = arm.direction!;
      const centre: Vec3 = [arm.fromMm[0] + 100 * direction[0], arm.fromMm[1] + 100 * direction[1], arm.fromMm[2] + 100 * direction[2]];
      const { spots } = readMonitor(trace, centre, direction);
      assert.equal(spots.length, 1);
      near(spots[0].power, 0.5, 1e-6);
    }
  });

  it("reads both arms where a Mach–Zehnder recombines, with Δ and overlap", () => {
    const built = settleAims(scene([
      laser,
      part("bs1", "beam-splitter", [200, 100, 0], { aim: "m2" }),
      part("m1", "mirror-mount", [400, 100, 0], { aim: "bs2" }),
      part("m2", "mirror-mount", [200, 100, -200], { aim: "bs2" }),
      part("bs2", "beam-splitter", [400, 100, -200], { aim: "pd" }),
      part("pd", "photodiode", [600, 100, -200]),
    ])).scene;
    const trace = traceScene(built);
    const out = trace.trees[0].segments.find((segment) => segment.fromId === "bs2" && segment.toId === "pd");
    assert.ok(out, "light leaves the second cube toward the detector");
    const reading = readMonitor(trace, [500, 100, -200], out.direction!, (id) => id.toUpperCase());
    assert.equal(reading.spots.length, 2);
    assert.deepEqual(reading.spots.map((spot) => spot.name).sort(), ["via M1", "via M2"]);
    near(reading.pairs[0].deltaPathMm, 0, 1e-6);
    near(reading.pairs[0].overlap, 1, 1e-6);
  });
});

describe("a settled Monitor", () => {
  it("turns square to the light it sits on, level or rising", () => {
    const parts = [
      part("laser", "laser-source", [0, 100, 0]),
      part("lower", "mirror-mount", [100, 100, 0], { aim: "upper" }),
      part("upper", "mirror-mount", [100, 200, 0], { aim: "pd" }),
      part("pd", "photodiode", [200, 200, 0]),
      part("level", "monitor", [50, 100, 0], { orientation: fromYawDeg(70) }),
      part("rising", "monitor", [100, 150, 0]),
      part("dark", "monitor", [400, 100, 800], { orientation: fromYawDeg(30) }),
    ];
    const settled = settleAims(scene(parts)).scene;
    const facing = (id: string) => rotate(settled.components.find((component) => component.id === id)!.orientation, [1, 0, 0]);
    near(dot(facing("level"), [1, 0, 0]), 1);
    near(dot(facing("rising"), [0, 1, 0]), 1);
    assert.deepEqual(settled.components.find((component) => component.id === "dark")!.orientation, fromYawDeg(30));
  });
});

describe("snapping Monitors as they move", () => {
  const laser = part("laser", "laser-source", [0, 100, 0]);
  const base = scene([laser, part("pd", "photodiode", [400, 100, 0])]);

  it("puts a newly placed Monitor on the light near it, at the light's height", () => {
    const next = { ...base, components: [...base.components, part("m", "monitor", [200, 60, 3])] };
    const snapped = snapMovedMonitors(base, next).components.find((component) => component.id === "m")!;
    assert.deepEqual(snapped.position, [200, 100, 0]);
  });

  it("leaves a Monitor that did not move, even when the light has gone", () => {
    const withMonitor = { ...base, components: [...base.components, part("m", "monitor", [200, 100, 3])] };
    const laserMoved = { ...withMonitor, components: withMonitor.components.map((component) => component.id === "laser" ? { ...component, position: [0, 100, 50] as Vec3 } : component) };
    assert.equal(snapMovedMonitors(withMonitor, laserMoved), laserMoved);
  });

  it("leaves a Monitor dropped away from the light where it was dropped", () => {
    const next = { ...base, components: [...base.components, part("m", "monitor", [200, 100, 30])] };
    assert.equal(snapMovedMonitors(base, next), next);
  });
});

describe("the card's line profiles", () => {
  it("measure a lone spot's 1/e² radius in x and y", () => {
    const { spots } = readMonitor(traceOf({ laserId: "laser", segments: [leg(0, 500, { z: -1 })] }), [200, 100, 0], [1, 0, 0]);
    const centre = brightestMm(spots);
    const w = spots[0].gaussian!.radiusMm;
    for (const axis of ["x", "y"] as const) near(oneOverESquaredRadiusMm(cardProfile(spots, axis, centre, 4 * w, 801))!, w, 1e-3);
  });

  it("reports no radius for a profile that never falls to 1/e²", () => {
    assert.equal(oneOverESquaredRadiusMm([{ mm: 0, intensity: 1 }, { mm: 1, intensity: 0.9 }]), undefined);
  });
});

describe("a Monitor with no light", () => {
  it("is listed in Traced Beam checks", () => {
    const { checks } = traceScene(scene([part("laser", "laser-source", [0, 100, 0]), part("dark", "monitor", [200, 100, 50], { label: "M1" })]));
    assert.deepEqual(checks.filter((check) => check.componentId === "dark").map((check) => check.message), ["M1: no light here"]);
  });
});

describe("a Monitor is never an aim target", () => {
  it("aimAt leaves a Mirror unaimed when asked to aim at a Monitor", () => {
    const before = scene([part("laser", "laser-source", [0, 100, 0]), part("m", "mirror-mount", [200, 100, 0]), part("mon", "monitor", [200, 100, 100])]);
    assert.equal(aimAt(before, "m", "mon"), before);
  });
});
