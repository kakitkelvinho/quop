import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fc from "fast-check";

import { aimAt, catchAims, flipFold, insertIntoAimedPath, settleAims, turnedByHand } from "./aim-settling.ts";
import { periscopeSurfaces } from "./component-surfaces.ts";
import { component as fieldAlong } from "./polarization.ts";
import { add, dot, fromYawDeg, length, scale, toYawPitchRollDeg, type Vec3 } from "./quaternion.ts";
import { traceScene, type TraceSegment } from "./trace-scene.ts";
import {
  PERISCOPE_MIN_RISE_MM,
  SCENE_VERSION,
  periscopeHeightGapMm,
  periscopeRiseMm,
  periscopeTopMirror,
  type BuilderComponent,
  type BuilderSceneData,
} from "./types.ts";

// The one-part Periscope (ADR 0003): two 45° mirrors on one upright post, the
// top one `riseMm` above the lower and turned `turnDeg` from straight on.

const scene = (components: BuilderComponent[]): BuilderSceneData => ({
  version: SCENE_VERSION, components, beams: [], connections: [], frames: [], groups: [],
});

const laser = (position: Vec3 = [0, 100, 0], yaw = 0): BuilderComponent => ({
  id: "laser", type: "laser-source", position, orientation: fromYawDeg(yaw), polarizationAngleDeg: 0,
});

/** A new Periscope as the parts panel places it: unturned, at the beam height, with only what the file holds. */
const periscope = (extra: Partial<BuilderComponent> = {}): BuilderComponent => ({
  id: "periscope", type: "periscope", position: [300, 100, 0], orientation: fromYawDeg(0), ...extra,
});

const block = (id: string, position: Vec3): BuilderComponent => ({ id, type: "beam-block", position, orientation: fromYawDeg(0) });

const segments = (setup: BuilderSceneData): TraceSegment[] => traceScene(setup).trees.flatMap((tree) => tree.segments);
const leaving = (setup: BuilderSceneData) => segments(setup).find((segment) => segment.fromId === "periscope" && segment.toId !== "periscope");
const near = (actual: Vec3 | undefined, expected: Vec3, message?: string) => {
  assert.ok(actual, message);
  assert.ok(length(add(actual, scale(expected, -1))) < 1e-6, `${message ?? ""} ${JSON.stringify(actual)} ≠ ${JSON.stringify(expected)}`);
};

describe("a Periscope placed on a lit line", () => {
  const settled = settleAims(scene([laser(), periscope()])).scene;

  it("turns to face the light and raises it by its rise, sending it on straight", () => {
    const out = leaving(settled);
    near(out?.fromMm, [300, 200, 0], "leaves its top mirror");
    near(out?.direction, [1, 0, 0], "straight on");
  });

  it("counts the leg between its mirrors in the path length", () => {
    const target = settleAims(scene([laser(), periscope(), block("dump", [500, 200, 0])])).scene;
    const reached = segments(target).find((segment) => segment.toId === "dump");
    assert.equal(reached?.pathLengthMm, 300 + 100 + 200);
    assert.deepEqual(reached?.path, ["laser", "periscope", "dump"]);
  });

  it("keeps its post upright: only its yaw turns", () => {
    const part = settled.components.find(({ id }) => id === "periscope")!;
    const { pitchDeg, rollDeg } = toYawPitchRollDeg(part.orientation);
    assert.deepEqual([Math.abs(pitchDeg), Math.abs(rollDeg)], [0, 0]);
  });

  it("keeps a hand-turned yaw while it is free", () => {
    const free = settleAims(scene([laser(), turnedByHand(periscope({ orientation: fromYawDeg(30) }))])).scene;
    assert.deepEqual(free.components[1].orientation, fromYawDeg(30));
  });
});

describe("a Periscope's turn", () => {
  const traced = (extra: Partial<BuilderComponent>) => leaving(settleAims(scene([laser(), periscope(extra)])).scene);

  it("sends the light left for a positive turn and right for a negative one, always level", () => {
    near(traced({ turnDeg: 90 })?.direction, [0, 0, -1], "90° left of +x is −z");
    near(traced({ turnDeg: -90 })?.direction, [0, 0, 1], "90° right of +x is +z");
    near(traced({ turnDeg: 30 })?.direction, [Math.cos(Math.PI / 6), 0, -Math.sin(Math.PI / 6)]);
  });

  it("steps straight on, then 90° left, then 90° right with F", () => {
    let setup = scene([laser(), periscope()]);
    const turns = [0, 0, 0].map(() => {
      setup = flipFold(setup, "periscope");
      return setup.components[1].turnDeg;
    });
    assert.deepEqual(turns, [90, -90, 0]);
  });

  it("is overwritten by an aim, which F lets go of", () => {
    const aimed = settleAims(aimAt(scene([laser(), periscope({ turnDeg: -45 }), block("dump", [300, 200, -250])]), "periscope", "dump")).scene;
    assert.equal(aimed.components[1].turnDeg, 90);
    near(leaving(aimed)?.direction, [0, 0, -1]);
    const flipped = flipFold(aimed, "periscope").components[1];
    assert.equal(flipped.aim, undefined);
  });
});

describe("a Periscope aimed at a part at another height", () => {
  const target = block("dump", [600, 160, 0]);
  const aimed = settleAims(aimAt(scene([laser(), periscope(), target]), "periscope", "dump")).scene;
  const part = aimed.components[1];

  it("still sends its light level, so it misses, and says by how much", () => {
    assert.equal(periscopeHeightGapMm(part, target.position), -40);
    assert.equal(segments(aimed).some((segment) => segment.toId === "dump"), false);
  });

  it("reaches it once the rise is matched", () => {
    const matched = settleAims({ ...aimed, components: aimed.components.map((entry) =>
      entry.id === "periscope" ? { ...entry, riseMm: periscopeRiseMm(entry) + periscopeHeightGapMm(entry, target.position) } : entry,
    ) }).scene;
    assert.equal(periscopeHeightGapMm(matched.components[1], target.position), 0);
    assert.equal(segments(matched).find((segment) => segment.toId === "dump")?.pathLengthMm, 300 + 60 + 300);
  });
});

describe("a Periscope's rise", () => {
  it("goes down when negative", () => {
    const out = leaving(settleAims(scene([laser(), periscope({ riseMm: -50 })])).scene);
    near(out?.fromMm, [300, 50, 0]);
    near(out?.direction, [1, 0, 0]);
  });

  it("is never smaller than the gap between its clamps, and never puts its top mirror under a post's reach", () => {
    assert.equal(periscopeRiseMm(periscope({ riseMm: 0 })), PERISCOPE_MIN_RISE_MM);
    assert.equal(periscopeRiseMm(periscope({ riseMm: -10 })), -PERISCOPE_MIN_RISE_MM);
    assert.equal(periscopeRiseMm(periscope({ riseMm: -300 })), 27 - 100);
  });

  it("traces light that enters at the top mirror down and out past the lower one", () => {
    const settled = settleAims(scene([laser(), periscope()])).scene;
    const down = scene([laser([600, 200, 0], 180), settled.components[1]]);
    const out = leaving(down);
    near(out?.fromMm, [300, 100, 0], "leaves the lower mirror");
    near(out?.direction, [-1, 0, 0], "back toward where the forward light came from");
    const between = segments(down).find((segment) => segment.fromId === "periscope" && segment.toId === "periscope");
    assert.equal(between?.pathLengthMm, 300 + 100);
  });
});

describe("polarisation through a Periscope", () => {
  const out = (turnDeg: number) => leaving(settleAims(scene([laser(), periscope({ turnDeg })])).scene)!;

  it("is unchanged straight on and turned 90° by a 90° turn", () => {
    // the laser's light is horizontal, along −z for light along +x
    assert.ok(Math.abs(Math.abs(fieldAlong(out(0).field!, [0, 0, 1]).re) - 1) < 1e-9);
    assert.ok(Math.abs(Math.abs(fieldAlong(out(90).field!, [0, 1, 0]).re) - 1) < 1e-9, "vertical after a 90° turn");
  });

  it("turns by the same angle as the light, for any turn", () => {
    fc.assert(fc.property(fc.double({ min: -179, max: 179, noNaN: true }), (turnDeg) => {
      const segment = out(turnDeg);
      const vertical = Math.abs(fieldAlong(segment.field!, [0, 1, 0]).re);
      assert.ok(Math.abs(vertical - Math.abs(Math.sin((turnDeg * Math.PI) / 180))) < 1e-9);
    }), { numRuns: 60 });
  });
});

describe("Periscope surfaces", () => {
  const rise = fc.double({ min: -300, max: 300, noNaN: true }).filter((value) => Math.abs(value) >= PERISCOPE_MIN_RISE_MM);
  const turn = fc.double({ min: -180, max: 180, noNaN: true });

  it("send light arriving along −x up or down to the top mirror and out level along the turn", () => {
    fc.assert(fc.property(rise, turn, (riseMm, turnDeg) => {
      const [lower, upper] = periscopeSurfaces(riseMm, turnDeg);
      const reflect = (d: Vec3, n: Vec3): Vec3 => add(d, scale(n, -2 * dot(d, n)));
      const up = reflect([-1, 0, 0], lower.normal);
      near(up, [0, Math.sign(riseMm), 0]);
      const turnRad = (turnDeg * Math.PI) / 180;
      near(reflect(up, upper.normal), [-Math.cos(turnRad), 0, Math.sin(turnRad)]);
      assert.deepEqual(upper.positionMm, [0, riseMm, 0]);
    }));
  });
});

describe("Periscope aims", () => {
  it("lead the next part from its top mirror", () => {
    const mirror: BuilderComponent = { id: "m", type: "mirror-mount", position: [500, 200, 0], orientation: fromYawDeg(0), aim: "dump" };
    const settled = settleAims(scene([laser(), periscope(), mirror, block("dump", [500, 200, 300])])).scene;
    const part = settled.components.find(({ id }) => id === "m")!;
    assert.equal(Math.abs(toYawPitchRollDeg(part.orientation).pitchDeg) < 1e-9, true, "a level fold, with no pitch toward the lower mirror");
    assert.ok(segments(settled).some((segment) => segment.toId === "dump"));
  });

  it("are never caught from its own light, nor set to itself when it is placed in an aimed path", () => {
    const settled = settleAims(scene([laser(), periscope(), block("dump", [500, 200, 0])])).scene;
    assert.equal(catchAims(settled, "periscope").components[1].aim, undefined);
    assert.equal(insertIntoAimedPath(settled, "periscope").components[1].aim, undefined);
  });

  it("stand where the top mirror is", () => {
    assert.deepEqual(periscopeTopMirror(periscope({ riseMm: 120 })), [300, 220, 0]);
  });
});
