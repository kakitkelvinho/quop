import { fromYawDeg } from "./quaternion.ts";
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  type BuilderComponent,
  COMPONENT_FIELDS,
  COMPONENT_SPECS,
  type ComponentType,
  DELAY_MIN_PATH_RANGE_MM,
  DELAY_TRAVEL_RANGE_MM,
  type KindField,
  STAGE_MOUNTABLE_TYPES,
  SCENE_VERSION,
  fieldValue,
  kindSince,
  parseScene,
} from "./types.ts";

// COMPONENT_FIELDS describes each optional Component field once. These open
// one-part setups to check that every field is read as its entry says: held
// to its range, given its default through fieldValue when it is missing, and
// ignored in a file from before the version it came in.

const FIELDS = Object.keys(COMPONENT_FIELDS) as KindField[];
const KINDS = Object.keys(COMPONENT_SPECS) as ComponentType[];

/** Every kind that has `field`. */
const kindsWith = (field: KindField) => KINDS.filter((type) => COMPONENT_SPECS[type].fields.includes(field));

/** A usable value for each field, unlike its default where it has one. */
const GOOD: Record<KindField, unknown> = {
  polarizationAngleDeg: 30,
  cubeMode: "polarizing",
  mirrorPhaseDeg: 90,
  faradayAngleDeg: 60,
  aomEfficiency: 0.6,
  aomOrderAngleDeg: 3,
  aim: "host",
  fold: -1,
  edgeSide: -1,
  dichroicCutoffNm: 900,
  dichroicPasses: "shorter",
  doublingEfficiency: 0.4,
  doubledColor: "#00ff88",
  free: true,
  lensShape: "biconvex",
  focalLength: 250,
  cavityLength: 80,
  laserLength: 60,
  objectiveLength: 70,
  opacity: 0.5,
  host: "host",
  mountStage: "host",
  delayMinPathMm: 120,
  delayTravelMm: 300,
  delayStageMm: 40,
  lightColor: "#00ff88",
  lightHidden: true,
  sampleStage: "side",
  stageColor: "#123456",
  stageAxes: "xyz",
  sampleStageLeft: true,
  particleRadius: 5,
  size: [40, 50, 60],
  symbol: "mixer",
  internalPathMm: 500,
  beamWaistMm: 1.5,
  beamWavelengthNm: 1030,
  beamM2: 1.3,
  beamWaistOffsetMm: -40,
  riseMm: 150,
  turnDeg: 45,
  on: false,
  powerMw: 25,
};

/** What a part refers to by id: a cavity for a particle's host. */
function partner(type: ComponentType): Record<string, unknown>[] {
  if (STAGE_MOUNTABLE_TYPES.has(type)) return [{ id: "host", type: "translation-stage", position: [0, 0, 0], orientation: fromYawDeg(0) }];
  if (type === "particle") return [{ id: "host", type: "cavity", position: [0, 100, 0], orientation: fromYawDeg(0) }];
  return [];
}

/** The part `p`, of kind `type` with `extra`, as a setup of `version` opens it. */
function opened(type: ComponentType, extra: Record<string, unknown>, version: number = SCENE_VERSION): BuilderComponent {
  const scene = parseScene({
    version,
    components: [...partner(type), { id: "p", type, position: [0, 100, 0], orientation: fromYawDeg(0), ...extra }],
    beams: [],
  });
  const part = scene?.components.find((component) => component.id === "p");
  assert.ok(part, `${type} opens`);
  return part;
}

describe("COMPONENT_FIELDS", () => {
  it("describes every field some kind has, and every field it describes belongs to a kind", () => {
    for (const type of KINDS) {
      for (const field of COMPONENT_SPECS[type].fields) assert.ok(field in COMPONENT_FIELDS, `${type}: ${field}`);
    }
    for (const field of FIELDS) assert.ok(kindsWith(field).length > 0, field);
  });

  it("reads a usable value as it is", () => {
    for (const field of FIELDS) {
      for (const type of kindsWith(field)) {
        // a sample's stage is on its left only when it stands beside it
        const extra = field === "sampleStageLeft" ? { sampleStage: "side", [field]: GOOD[field] } : { [field]: GOOD[field] };
        assert.deepEqual(opened(type, extra)[field], GOOD[field], `${type}: ${field}`);
      }
    }
  });

  it("holds a value out of range to the range", () => {
    for (const field of FIELDS) {
      const { read } = COMPONENT_FIELDS[field];
      if (read.as !== "number" && read.as !== "vec3") continue;
      const [min, max] = read.range;
      for (const type of kindsWith(field)) {
        const low: unknown = read.as === "vec3" ? [min - 1, min - 1, min - 1] : min - 1;
        const high: unknown = read.as === "vec3" ? [max + 1, max + 1, max + 1] : max + 1;
        assert.deepEqual(opened(type, { [field]: low })[field], read.as === "vec3" ? [min, min, min] : min, `${type}: ${field} low`);
        assert.deepEqual(opened(type, { [field]: high })[field], read.as === "vec3" ? [max, max, max] : max, `${type}: ${field} high`);
      }
    }
  });

  it("holds a delay line's settings to their ranges, its stage within its travel", () => {
    const low = opened("delay-line", { delayMinPathMm: -5, delayTravelMm: -5, delayStageMm: -5 });
    assert.equal(low.delayMinPathMm, DELAY_MIN_PATH_RANGE_MM[0]);
    assert.equal(low.delayTravelMm, DELAY_TRAVEL_RANGE_MM[0]);
    assert.equal(low.delayStageMm, 0);
    const high = opened("delay-line", { delayMinPathMm: 1e9, delayTravelMm: 1e9, delayStageMm: 1e9 });
    assert.equal(high.delayMinPathMm, DELAY_MIN_PATH_RANGE_MM[1]);
    assert.equal(high.delayTravelMm, DELAY_TRAVEL_RANGE_MM[1]);
    assert.equal(high.delayStageMm, DELAY_TRAVEL_RANGE_MM[1]);
    assert.equal(opened("delay-line", { delayTravelMm: 100, delayStageMm: 150 }).delayStageMm, 100);
  });

  it("leaves out a value it can't use", () => {
    const unusable: Partial<Record<KindField, unknown>> = {
      aim: 7,
      fold: 0,
      edgeSide: 0,
      dichroicCutoffNm: "600",
      dichroicPasses: "both",
      doublingEfficiency: "half",
      doubledColor: "url(https://example.com)",
      free: false,
      focalLength: "100",
      cavityLength: Number.NaN,
      laserLength: "long",
      objectiveLength: null,
      opacity: "half",
      host: 7,
      mountStage: 7,
      delayMinPathMm: "50",
      delayTravelMm: {},
      delayStageMm: false,
      lightColor: "url(https://example.com)",
      lightHidden: "true",
      sampleStage: "above",
      stageColor: 0x123456,
      stageAxes: "xx",
      sampleStageLeft: 1,
      particleRadius: Infinity,
      size: [1, 2],
      internalPathMm: "0",
      symbol: "not-a-symbol",
    };
    for (const [field, value] of Object.entries(unusable) as [KindField, unknown][]) {
      for (const type of kindsWith(field)) {
        assert.equal(opened(type, { [field]: value })[field], undefined, `${type}: ${field}`);
      }
    }
  });

  it("gives a lens a shape whatever the file says, the default when it has none it knows", () => {
    assert.equal(opened("lens", {}).lensShape, "plano-convex");
    assert.equal(opened("lens", { lensShape: "meniscus" }).lensShape, "plano-convex");
  });

  it("stores nothing for a missing field but the lens's shape, and fieldValue gives the default", () => {
    for (const field of FIELDS) {
      const spec = COMPONENT_FIELDS[field] as { default?: unknown };
      for (const type of kindsWith(field)) {
        const part = opened(type, {});
        if (field !== "lensShape") assert.equal(part[field], undefined, `${type}: ${field} stored`);
        assert.deepEqual(fieldValue(part, field), spec.default, `${type}: ${field}`);
      }
    }
  });

  it("gives a part's own value over the default", () => {
    for (const field of FIELDS) {
      for (const type of kindsWith(field)) {
        const part = { id: "p", type, position: [0, 100, 0], orientation: fromYawDeg(0), [field]: GOOD[field] } as BuilderComponent;
        assert.deepEqual(fieldValue(part, field), GOOD[field], `${type}: ${field}`);
      }
    }
  });

  it("ignores a field in a file from before its version, and reads it from that version on", () => {
    const versioned = FIELDS.filter((field) => "since" in COMPONENT_FIELDS[field]);
    assert.deepEqual(versioned, ["polarizationAngleDeg", "cubeMode", "mirrorPhaseDeg", "faradayAngleDeg", "aomEfficiency", "aomOrderAngleDeg", "dichroicCutoffNm", "dichroicPasses", "doublingEfficiency", "doubledColor", "aim", "fold", "edgeSide", "free", "riseMm", "turnDeg", "laserLength", "beamWaistMm", "beamWavelengthNm", "beamM2", "beamWaistOffsetMm", "on", "powerMw", "objectiveLength", "mountStage", "sampleStage", "stageColor", "stageAxes", "sampleStageLeft", "symbol"]);
    for (const field of versioned) {
      const { since } = COMPONENT_FIELDS[field] as { since: number };
      const extra = field === "sampleStageLeft" ? { sampleStage: "side", [field]: GOOD[field] } : { [field]: GOOD[field] };
      for (const type of kindsWith(field)) {
        // a kind newer than the field has no file from before it
        if (since > kindSince(type)) assert.equal(opened(type, extra, since - 1)[field], undefined, `${type}: ${field} before ${since}`);
        const from = Math.max(since, kindSince(type));
        assert.deepEqual(opened(type, extra, from)[field], GOOD[field], `${type}: ${field} at ${from}`);
      }
    }
  });
});
