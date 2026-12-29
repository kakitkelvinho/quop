// What each kind of component is: COMPONENT_SPECS and the optional fields in COMPONENT_FIELDS.
// The two refer to each other, so they share a module rather than import in a cycle.
// setup-brief.ts describes the setup file from these; a new saved field won't typecheck there
// until the brief has a line for it.

import {
  laserLayout, LASER_BODY_MM, CAMERA_MOUNT_RING, SPECTROMETER_PORT, SPCM_FACE_X, FC_FLANGE_DEPTH_MM,
  FC_BARREL_LENGTH_MM, FC_TIP_LENGTH_MM,
} from "./model-dimensions.ts";
import { fromYawDeg } from "./quaternion.ts";
import {
  noSurfaces, mirrorSurfaces, dMirrorSurfaces, dichroicSurfaces, beamCubeSurfaces, lensSurfaces, WAVEPLATE_SURFACES,
  QUARTER_WAVEPLATE_SURFACES, NONLINEAR_CRYSTAL_SURFACES, POLARIZER_SURFACES,
  FILTER_SURFACES, IRIS_SURFACES, FIBRE_COLLIMATOR_SURFACES, TRAP_SURFACES, CAVITY_SURFACES,
  PARTICLE_SURFACES, detectorSurfaces, TIME_TAGGER_SURFACES, BEAM_BLOCK_SURFACES, OBJECTIVE_SURFACES,
  SAMPLE_SURFACES, rectangularSurface, AOM_SURFACES, EOM_SURFACES, ISOLATOR_SURFACES,
  FARADAY_ROTATOR_SURFACES, delayLineSurfaces, periscopeSurfaces,
} from "./component-surfaces.ts";
import type { Surface } from "./surface.ts";
import {
  BLOCK_SYMBOLS, blockSize, type BuilderComponent, type ComponentType, SCOPE_BLOCK_SIZE_MM,
  STAGE_AXIS_OPTIONS, SYMBOL_BLOCK_SIZE_MM, type Vec3,
} from "./scene-model.ts";
import {
  AOM_EFFICIENCY_RANGE, AOM_ORDER_ANGLE_RANGE_DEG, BEAM_M2_RANGE, BEAM_WAIST_OFFSET_RANGE_MM,
  BEAM_WAIST_RANGE_MM, BEAM_WAVELENGTH_RANGE_NM, BLOCK_SIZE_MM, BLOCK_SIZE_RANGE_MM, CAVITY_LENGTH_RANGE_MM,
  DEFAULT_DICHROIC_CUTOFF_NM, DEFAULT_DOUBLED_COLOR, DEFAULT_DOUBLING_EFFICIENCY, DOUBLING_EFFICIENCY_RANGE,
  clamp, DEFAULT_AOM_EFFICIENCY, DEFAULT_AOM_ORDER_ANGLE_DEG, DEFAULT_BEAM_WAIST_MM,
  DEFAULT_BEAM_WAVELENGTH_NM, DEFAULT_BLOCK_COLOR, DEFAULT_CAVITY_LENGTH_MM, DEFAULT_FOCAL_LENGTH_MM,
  DEFAULT_LASER_LENGTH_MM, DEFAULT_LIGHT_COLOR, DEFAULT_MOUNT_COLOR, DEFAULT_OBJECTIVE_LENGTH_MM,
  DEFAULT_PERISCOPE_RISE_MM, DELAY_ARM_BASE_MM, DELAY_MIN_PATH_MM, DELAY_MIN_PATH_RANGE_MM, DELAY_TRAVEL_MM,
  DELAY_TRAVEL_RANGE_MM, FOCAL_LENGTH_RANGE_MM, INTERNAL_PATH_RANGE_MM, LASER_LENGTH_RANGE_MM,
  LASER_LIGHT_COLORS, LASER_POWER_RANGE_MW, OBJECTIVE_LENGTH_RANGE_MM, PARTICLE_RADIUS_MM,
  PARTICLE_RADIUS_RANGE_MM, PERISCOPE_MIN_RISE_MM, PERISCOPE_RISE_RANGE_MM, PERISCOPE_TURN_RANGE_DEG,
  SAMPLE_OPACITY, SAMPLE_OPACITY_RANGE, wrapYaw,
} from "./builder-constants.ts";

/** Whether this component is drawn on a stage: an objective always, a sample unless it floats. */
export function hasStage(component: BuilderComponent): boolean {
  if (component.type === "sample") return component.sampleStage !== "none";
  return STAGED_TYPES.has(component.type);
}

export type ComponentSpec = {
  label: string;
  surfaces?: (component: BuilderComponent) => Surface[];
  /** short name drawn as the in-scene tag */
  tag: string;
  /** other names a visitor might search for; never shown */
  aliases?: string[];
  /** how far the part reaches above its optical centre, mm — where its label sits */
  top: number;
  /** lowest height, mm: where its post runs out, or where a floating part meets the table */
  minHeight: number;
  /** set when the instrument fixes its own height and it cannot be raised */
  fixedHeight?: number;
  /** radius of the selection ring, mm */
  radius: number;
  /**
   * Where its port sits along its local x axis, mm from the body's centre,
   * read off its model: the first surface a ruler laid
   * along the beam touches, where light leaves or enters it. A part with a
   * port is placed, snapped, saved and turned by that port; its model is
   * drawn this far behind it. Missing means the port is the centre. Where
   * the model's measurements are in model-dimensions.ts it is worked out from
   * them; otherwise the comment beside it names the model in
   * component-models.tsx it must agree with.
   */
  referenceX?: number;
  /** set on a part that comes with another and is never placed alone: it is left out of the parts panel */
  /**
   * the optional fields only this kind has, each described in COMPONENT_FIELDS;
   * every kind has a `color` and a `label`. Listed in the order a file opened
   * and saved again keeps them, so moving one changes saved files.
   */
  fields: readonly KindField[];
  /** what a newly placed part of this kind starts with, besides its place; see newComponent */
  created?: Created;
  /** drawn with light inside it, a cavity's mode or a delay line's beam, whose colour and visibility can be set */
  lit?: true;
  /** a particle can be placed in it: its host */
  host?: true;
  /**
   * held in a coloured mount: its `color` tints the mount, so it can mark the
   * beam line it serves. A lens stands on a bare rod, and the trap and cavity
   * have no holder, so they are left out.
   */
  mounted?: true;
  /** has translation stage plates, so can carry a `stageColor` */
  staged?: true;
  /**
   * how a beam sets its angle (see settleAngles); missing means it is turned
   * by hand. "mirror": from the beam it sits in, as a mirror; a delay line too,
   * though it stands across the beam. "detector": its face (local
   * −x) turns to the light arriving at it. "block": its wide absorbing face
   * turns to the incoming light in the same way.
   */
  angle?: "mirror" | "detector" | "block";
  /** its one connector, drawn as a stub, takes a cable as well as a fibre (see connection-jacks.ts) */
  stubTakesCable?: true;
};

/** The optional BuilderComponent fields that belong to some kinds and not others. */
export type KindField = Exclude<keyof BuilderComponent, "id" | "type" | "position" | "orientation" | "color" | "label">;

type Created = Partial<Pick<BuilderComponent, KindField | "color">>;

/**
 * Keyed by type id. The ids are what setup files store, so they keep their old
 * names (`mirror-mount`, `beam-splitter`) even where the label has moved on.
 * The kind sets below list kinds in this order, and the setup brief names them
 * in it, so moving an entry rewords the brief.
 */
export const COMPONENT_SPECS: Record<ComponentType, ComponentSpec> = {
  "laser-source": {
    label: "Laser source",
    surfaces: noSurfaces,
    tag: "Laser",
    top: 20,
    minHeight: 20,
    radius: 60,
    // the emitter's output face, where the beam leaves: 56
    // for the default head; componentReferenceX moves it with the head's length
    referenceX: laserLayout(LASER_BODY_MM).faceX,
    fields: ["internalPathMm", "lightColor", "polarizationAngleDeg", "laserLength", "beamWaistMm", "beamWavelengthNm", "beamM2", "beamWaistOffsetMm", "on", "powerMw"],
  },
  "mirror-mount": {
    label: "Mirror",
    surfaces: (component) => mirrorSurfaces(fieldValue(component, "mirrorPhaseDeg")),
    tag: "Mirror",
    aliases: ["mirror mount"],
    top: 25,
    minHeight: 27,
    radius: 34,
    fields: ["aim", "fold", "free", "mountStage", "mirrorPhaseDeg"],
    created: { color: DEFAULT_MOUNT_COLOR },
    mounted: true,
    angle: "mirror",
  },
  "d-mirror": {
    label: "D mirror",
    surfaces: (component) => dMirrorSurfaces(fieldValue(component, "edgeSide"), fieldValue(component, "mirrorPhaseDeg")),
    tag: "D",
    aliases: ["D-shaped mirror", "pickoff mirror", "pick-off mirror", "half mirror", "edge mirror"],
    top: 20,
    minHeight: 27,
    radius: 30,
    fields: ["aim", "fold", "edgeSide", "free", "mountStage", "mirrorPhaseDeg"],
    created: { color: DEFAULT_MOUNT_COLOR },
    mounted: true,
    angle: "mirror",
  },
  "dichroic-mirror": {
    label: "Dichroic mirror",
    surfaces: (component) => dichroicSurfaces(fieldValue(component, "dichroicCutoffNm"), fieldValue(component, "dichroicPasses"), fieldValue(component, "mirrorPhaseDeg")),
    tag: "DM",
    aliases: ["dichroic", "dichroic beamsplitter", "long-pass", "short-pass", "wavelength combiner"],
    top: 22,
    minHeight: 28,
    radius: 30,
    fields: ["aim", "fold", "free", "mountStage", "mirrorPhaseDeg", "dichroicCutoffNm", "dichroicPasses"],
    mounted: true,
    angle: "mirror",
  },
  "beam-splitter": {
    label: "Beam cube",
    surfaces: (component) => beamCubeSurfaces(fieldValue(component, "cubeMode") === "polarizing"),
    tag: "Cube",
    aliases: ["beam splitter", "BS", "PBS"],
    top: 13,
    minHeight: 25,
    radius: 30,
    fields: ["aim", "fold", "free", "mountStage", "cubeMode"],
    mounted: true,
  },
  lens: {
    label: "Lens",
    surfaces: (component) => lensSurfaces(fieldValue(component, "focalLength")),
    tag: "Lens",
    top: 20,
    minHeight: 17,
    radius: 26,
    fields: ["lensShape", "focalLength", "mountStage"],
    created: { lensShape: "plano-convex", focalLength: DEFAULT_FOCAL_LENGTH_MM },
  },
  waveplate: {
    label: "Half-wave plate",
    surfaces: WAVEPLATE_SURFACES,
    tag: "λ/2",
    aliases: ["waveplate", "HWP", "half waveplate"],
    top: 30,
    minHeight: 36,
    radius: 26,
    fields: ["mountStage"],
    mounted: true,
  },
  "quarter-waveplate": {
    label: "Quarter-wave plate",
    surfaces: QUARTER_WAVEPLATE_SURFACES,
    tag: "λ/4",
    aliases: ["waveplate", "QWP", "quarter waveplate", "circular polarizer"],
    top: 30,
    minHeight: 36,
    radius: 26,
    fields: ["mountStage"],
    mounted: true,
  },
  polarizer: {
    label: "Polarizer",
    surfaces: POLARIZER_SURFACES,
    tag: "Pol",
    top: 30,
    minHeight: 36,
    radius: 26,
    fields: ["mountStage"],
    mounted: true,
  },
  filter: {
    label: "Filter",
    surfaces: FILTER_SURFACES,
    tag: "Filter",
    top: 19,
    minHeight: 25,
    radius: 24,
    fields: ["mountStage"],
    mounted: true,
  },
  iris: {
    label: "Iris",
    surfaces: IRIS_SURFACES,
    tag: "Iris",
    top: 20,
    minHeight: 27,
    radius: 24,
    fields: ["mountStage"],
    mounted: true,
  },
  "fiber-collimator": {
    label: "Fibre collimator",
    surfaces: FIBRE_COLLIMATOR_SURFACES,
    tag: "Fiber",
    top: 20,
    minHeight: 20,
    radius: 30,
    referenceX: 10.5, // the lens window's face, where light leaves or enters: FiberCollimator draws it 0.6 mm thick at x = 10.2
    fields: ["mountStage"],
    mounted: true,
  },
  "paul-trap": {
    label: "Paul trap",
    surfaces: TRAP_SURFACES,
    tag: "Trap",
    top: 31,
    minHeight: 28,
    radius: 26,
    fields: [],
    host: true,
  },
  cavity: {
    label: "Cavity",
    surfaces: CAVITY_SURFACES,
    tag: "Cavity",
    top: 20,
    minHeight: 16,
    radius: 30,
    fields: ["cavityLength", "lightColor", "lightHidden"],
    created: { cavityLength: DEFAULT_CAVITY_LENGTH_MM },
    lit: true,
    host: true,
  },
  particle: {
    label: "Particle",
    surfaces: (component) => PARTICLE_SURFACES(fieldValue(component, "particleRadius")),
    tag: "Particle",
    top: 10,
    minHeight: 5,
    radius: 10,
    fields: ["host", "particleRadius"],
  },
  photodiode: {
    label: "Photodiode",
    surfaces: () => detectorSurfaces("photodiode"),
    tag: "PD",
    top: 13,
    minHeight: 20,
    radius: 22,
    referenceX: -2.15, // the chip's face: Photodiode draws it 0.2 mm thick at x = -2.05
    fields: [],
    angle: "detector",
    stubTakesCable: true,
  },
  camera: {
    label: "Camera",
    surfaces: () => detectorSurfaces("camera"),
    tag: "Camera",
    top: 25,
    minHeight: 31,
    radius: 30,
    // the C-mount ring's face: -23
    referenceX: CAMERA_MOUNT_RING.x - CAMERA_MOUNT_RING.depth / 2,
    fields: [],
    angle: "detector",
  },
  spectrometer: {
    label: "Spectrometer",
    surfaces: () => detectorSurfaces("spectrometer"),
    tag: "Spec",
    top: 22,
    // the box stands on the table and grows with its input port, as a
    // spectrometer on a riser would: a port 150 mm up is drawn 170 mm tall
    minHeight: 50,
    radius: 70,
    // the entrance port's outer end: -62
    referenceX: SPECTROMETER_PORT.x - SPECTROMETER_PORT.length / 2,
    fields: [],
    angle: "detector",
  },
  "single-photon-detector": {
    label: "Single-photon detector",
    surfaces: () => detectorSurfaces("single-photon-detector"),
    tag: "SPD",
    aliases: ["SPCM", "SNSPD", "APD", "single photon counter"],
    top: 17,
    minHeight: 23,
    radius: 38,
    // the FC receptacle's tip: -30.5
    referenceX: SPCM_FACE_X - FC_FLANGE_DEPTH_MM - FC_BARREL_LENGTH_MM - FC_TIP_LENGTH_MM,
    fields: [],
    angle: "detector",
  },
  "time-tagger": {
    label: "Time tagger",
    surfaces: TIME_TAGGER_SURFACES,
    tag: "Tagger",
    aliases: ["TDC", "time-to-digital converter", "counter", "coincidence counter"],
    top: 23,
    minHeight: 27,
    fixedHeight: 27,
    radius: 131,
    fields: [],
  },
  "beam-block": {
    label: "Beam block",
    surfaces: BEAM_BLOCK_SURFACES,
    tag: "Dump",
    top: 15,
    minHeight: 21,
    radius: 32,
    fields: [],
    angle: "block",
  },
  objective: {
    label: "Objective",
    surfaces: OBJECTIVE_SURFACES,
    tag: "Obj",
    top: 17,
    minHeight: 24,
    radius: 32,
    referenceX: -29, // the threaded plate's outer face: Objective draws it at x = -23, 6 mm thick
    fields: ["objectiveLength", "stageColor", "mountStage"],
    staged: true,
  },
  sample: {
    label: "Sample",
    surfaces: SAMPLE_SURFACES,
    tag: "Sample",
    top: 18,
    minHeight: 13,
    radius: 32, // wide enough to take in the XYZ stage it stands on
    fields: ["opacity", "sampleStage", "sampleStageLeft", "stageColor", "mountStage"],
    staged: true,
  },
  block: {
    label: "Block",
    surfaces: (component) => rectangularSurface(blockSize(component)[2], blockSize(component)[1]),
    tag: "Block",
    top: 15,
    minHeight: 15,
    radius: 26,
    fields: ["size", "symbol"],
    created: { size: BLOCK_SIZE_MM, color: DEFAULT_BLOCK_COLOR },
  },
  aom: {
    label: "AOM",
    surfaces: (component) => AOM_SURFACES(fieldValue(component, "aomEfficiency"), fieldValue(component, "aomOrderAngleDeg")),
    tag: "AOM",
    top: 18,
    minHeight: 24,
    radius: 32,
    fields: ["aomEfficiency", "aomOrderAngleDeg"],
  },
  eom: {
    label: "EOM",
    surfaces: EOM_SURFACES,
    tag: "EOM",
    top: 18,
    minHeight: 24,
    radius: 40,
    fields: [],
  },
  "nonlinear-crystal": {
    label: "Nonlinear crystal",
    surfaces: (component) => NONLINEAR_CRYSTAL_SURFACES(fieldValue(component, "doublingEfficiency")),
    tag: "χ⁽²⁾",
    aliases: ["BBO", "SHG", "second harmonic", "frequency doubling", "doubling crystal", "KDP", "LBO", "PPLN"],
    top: 12,
    minHeight: 20,
    radius: 24,
    fields: ["mountStage", "doublingEfficiency", "doubledColor"],
  },
  "faraday-isolator": {
    label: "Faraday isolator",
    surfaces: ISOLATOR_SURFACES,
    tag: "FI",
    aliases: ["isolator", "optical isolator", "optical diode"],
    top: 20,
    minHeight: 26,
    radius: 38,
    fields: [],
  },
  "faraday-rotator": {
    label: "Faraday rotator",
    surfaces: (component) => FARADAY_ROTATOR_SURFACES(fieldValue(component, "faradayAngleDeg")),
    tag: "FR",
    top: 20,
    minHeight: 26,
    radius: 38,
    fields: ["faradayAngleDeg"],
  },
  "delay-line": {
    label: "Delay line",
    surfaces: (component) => delayLineSurfaces(delaySetting(component).path, delayRailMm(component)),
    tag: "Delay",
    aliases: ["delay stage", "translation stage", "retroreflector", "corner cube", "optical delay"],
    top: 22,
    minHeight: 30,
    radius: 40,
    fields: ["lightColor", "lightHidden", "delayMinPathMm", "delayTravelMm", "delayStageMm"],
    lit: true,
    angle: "mirror",
  },
  periscope: {
    label: "Periscope",
    surfaces: (component) => periscopeSurfaces(periscopeRiseMm(component), periscopeTurnDeg(component)),
    tag: "Periscope",
    aliases: ["RS99", "periscope assembly", "beam steering periscope"],
    top: 25,
    minHeight: 27,
    radius: 34,
    fields: ["aim", "free", "riseMm", "turnDeg"],
    created: { color: DEFAULT_MOUNT_COLOR },
    mounted: true,
  },
  // An ideal screen with no surfaces: the trace passes it unchanged, and monitor.ts reads the light that crosses it.
  monitor: {
    label: "Monitor",
    surfaces: noSurfaces,
    tag: "Mon",
    aliases: ["screen", "card", "detector card", "IR card", "power meter", "beam profiler", "waist", "beam size"],
    top: 14,
    minHeight: 5,
    radius: 16,
    fields: [],
  },
  "translation-stage": {
    label: "Translation stage",
    surfaces: noSurfaces,
    tag: "Stage",
    top: 25,
    minHeight: 0,
    fixedHeight: 0,
    radius: 39,
    fields: ["stageColor", "stageAxes"],
    staged: true,
  },
};

/** The kinds whose spec in COMPONENT_SPECS passes `test`, in the table's order. */
export function kindsWhere(test: (spec: ComponentSpec) => boolean): ReadonlySet<ComponentType> {
  return new Set((Object.keys(COMPONENT_SPECS) as ComponentType[]).filter((type) => test(COMPONENT_SPECS[type])));
}

/** Components drawn with light inside them, a cavity's mode or a delay line's beam, whose colour and visibility can be set. */
export const LIT_TYPES = kindsWhere((spec) => spec.lit === true);
/** Components a particle can be placed in — its host. */
export const HOST_TYPES = kindsWhere((spec) => spec.host === true);
/** Components held in a coloured mount: see ComponentSpec's `mounted`. */
export const MOUNTED_TYPES = kindsWhere((spec) => spec.mounted === true);
/** Components with stage plates that can carry a `stageColor`. */
export const STAGED_TYPES = kindsWhere((spec) => spec.staged === true);
export const STAGE_MOUNTABLE_TYPES = kindsWhere((spec) => spec.fields.includes("mountStage"));
/** A delay line takes its angle from the beam it sits in, like a mirror, but stands across it (see delayLineYaw). */
export const MIRROR_LIKE = kindsWhere((spec) => spec.angle === "mirror");
/** Detectors whose face (local −x) turns to the light arriving at them. */
export const AIMED_DETECTORS = kindsWhere((spec) => spec.angle === "detector");

export type PartCategory = { name: string; types: ComponentType[] };

/** Palette grouping — reads as a bench walk-through: make it, steer it, shape it, read it. */
export const PART_CATEGORIES: PartCategory[] = [
  { name: "Source", types: ["laser-source", "fiber-collimator"] },
  { name: "Steering", types: ["mirror-mount", "d-mirror", "dichroic-mirror", "beam-splitter", "periscope", "delay-line"] },
  { name: "Shaping", types: ["lens", "objective", "waveplate", "quarter-waveplate", "polarizer", "filter", "iris"] },
  { name: "Modulation", types: ["aom", "eom", "nonlinear-crystal", "faraday-rotator", "faraday-isolator"] },
  { name: "Target", types: ["sample", "paul-trap", "cavity", "particle"] },
  { name: "Detection", types: ["photodiode", "camera", "spectrometer", "single-photon-detector", "time-tagger", "beam-block", "monitor"] },
  { name: "Other", types: ["translation-stage", "block"] },
];

export const COMPONENT_LIBRARY = (
  Object.keys(COMPONENT_SPECS) as ComponentType[]
).map((type) => ({ type, label: COMPONENT_SPECS[type].label }));

// ---------------------------------------------------------------------------
// Component fields
// ---------------------------------------------------------------------------

/**
 * How a setup file's value for a field is read; anything else in the file is
 * left out, so the field is missing.
 *   * "number": a finite number, held to `range`.
 *   * "color": a CSS colour (see cssColor).
 *   * "enum": one of `options`. Unlike every other reader, it always stores a
 *     value: anything else, or nothing, stores the field's default.
 *   * "vec3": three finite numbers, each held to `range`.
 *   * "id": any text, the id of another component.
 *   * "flag": `true` only.
 *   * "own": a hand-written reader for fields read together, which returns all of them.
 *   * "with": read by `field`'s own reader.
 */
type FieldRead<K extends KindField> =
  | { as: "number"; range: [number, number] }
  | { as: "color" }
  | { as: "enum"; options: readonly NonNullable<BuilderComponent[K]>[] }
  | { as: "vec3"; range: [number, number] }
  | { as: "id" }
  | { as: "flag" }
  | { as: "own"; read: (raw: Record<string, unknown>) => Partial<BuilderComponent> }
  | { as: "with"; field: KindField };

export type FieldSpec<K extends KindField> = {
  read: FieldRead<K>;
  /** what a missing value means; see fieldValue */
  default?: NonNullable<BuilderComponent[K]>;
  /** the scene version it was added in: a file from before it has the field ignored. Missing means read from any version. */
  since?: number;
  /** its line in the setup brief */
  brief: string;
};

// Markdown for the brief's lines, shared with setup-brief.ts.
export const briefRange = ([min, max]: [number, number], unit = "") => `${min}–${max}${unit}`;
export const briefCode = (value: unknown) => `\`${JSON.stringify(value)}\``;
/** `a`, `b` or `c` */
export function briefTypeList(types: Iterable<ComponentType>, last: "and" | "or"): string {
  const names = [...types].map((type) => `\`${type}\``);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} ${last} ${names.at(-1)}` : names.join("");
}

/**
 * Each optional field a kind of component has, described once: how a file's
 * value is read and held, its default, the version it came in, and its line
 * in the setup brief, which lists them in this order. Which kinds have a field
 * is each kind's `fields` in COMPONENT_SPECS.
 */
export const COMPONENT_FIELDS = {
  polarizationAngleDeg: {
    read: { as: "number", range: [0, 180] },
    default: 0,
    since: 22,
    brief: "degrees from the Laser source's local horizontal axis for its emitted linear polarization; default 0 (horizontal).",
  },
  cubeMode: {
    read: { as: "own", read: (raw: Record<string, unknown>) =>
      raw.cubeMode === "polarizing" || raw.cubeMode === "non-polarizing" ? { cubeMode: raw.cubeMode } : {} },
    default: "non-polarizing",
    since: 22,
    brief: "`\"non-polarizing\"` (the default, 50/50) or `\"polarizing\"` (local P through, S reflected). Old Setups remain 50/50.",
  },
  mirrorPhaseDeg: {
    read: { as: "number", range: [-180, 180] },
    default: 0,
    since: 22,
    brief: "degrees of relative S/P phase added by a Mirror, D mirror or Dichroic mirror, on top of what an ideal metal mirror does; default 0. Enter a measured value for the light and coating in use.",
  },
  faradayAngleDeg: {
    read: { as: "number", range: [-90, 90] },
    default: 45,
    since: 22,
    brief: "degrees of non-reciprocal polarization rotation by a standalone Faraday rotator; default 45.",
  },
  aomEfficiency: {
    read: { as: "number", range: AOM_EFFICIENCY_RANGE },
    default: DEFAULT_AOM_EFFICIENCY,
    since: 24,
    brief: `the fraction of the light an AOM diffracts into its first order, ${briefRange(AOM_EFFICIENCY_RANGE)}; default ${DEFAULT_AOM_EFFICIENCY}. The rest goes straight on.`,
  },
  aomOrderAngleDeg: {
    read: { as: "number", range: AOM_ORDER_ANGLE_RANGE_DEG },
    default: DEFAULT_AOM_ORDER_ANGLE_DEG,
    since: 24,
    brief: `degrees between an AOM's straight and first orders, ${briefRange(AOM_ORDER_ANGLE_RANGE_DEG)}; default ${DEFAULT_AOM_ORDER_ANGLE_DEG}. The first order leaves toward -z in the AOM's own frame, the side opposite its transducer. Light sent back along the first order is diffracted again and leaves along the original input, which is how a double pass works.`,
  },
  dichroicCutoffNm: {
    read: { as: "number", range: BEAM_WAVELENGTH_RANGE_NM },
    default: DEFAULT_DICHROIC_CUTOFF_NM,
    since: 32,
    brief: `nm, where a dichroic mirror turns from passing light to reflecting it, ${briefRange(BEAM_WAVELENGTH_RANGE_NM)}; default ${DEFAULT_DICHROIC_CUTOFF_NM}. The edge is ideal: all of the light goes one way or the other.`,
  },
  dichroicPasses: {
    read: { as: "own", read: (raw: Record<string, unknown>) =>
      raw.dichroicPasses === "longer" || raw.dichroicPasses === "shorter" ? { dichroicPasses: raw.dichroicPasses } : {} },
    default: "longer",
    since: 32,
    brief: "`\"longer\"` (the default) passes wavelengths from the cutoff up and reflects shorter ones; `\"shorter\"` does the opposite.",
  },
  doublingEfficiency: {
    read: { as: "number", range: DOUBLING_EFFICIENCY_RANGE },
    default: DEFAULT_DOUBLING_EFFICIENCY,
    since: 32,
    brief: `the share of light polarized along a nonlinear crystal's axis that leaves at half the wavelength, ${briefRange(DOUBLING_EFFICIENCY_RANGE)}; default ${DEFAULT_DOUBLING_EFFICIENCY}. The rest goes on unchanged. The axis is level at no roll.`,
  },
  doubledColor: {
    read: { as: "color" },
    default: DEFAULT_DOUBLED_COLOR,
    since: 32,
    brief: `the hex colour a nonlinear crystal's doubled light is drawn in; default ${briefCode(DEFAULT_DOUBLED_COLOR)}.`,
  },
  aim: {
    read: { as: "id" },
    since: 18,
    brief: "the id of the Component this Mirror, D mirror, Dichroic mirror, Beam cube or Periscope sends its reflected light toward. The Tabletop derives a Mirror's or Beam cube's orientation from incoming light and this target; leave it out to use a 45° fold. A Periscope's top mirror turns toward it in yaw only, overwriting `turnDeg`.",
  },
  fold: {
    read: { as: "own", read: (raw: Record<string, unknown>) => raw.fold === -1 || raw.fold === 1 ? { fold: raw.fold } : {} },
    default: 1,
    since: 18,
    brief: "`1` or `-1`, choosing the side of an unaimed 45° fold; default `1`. Press F to flip it.",
  },
  edgeSide: {
    read: { as: "own", read: (raw: Record<string, unknown>) => raw.edgeSide === -1 || raw.edgeSide === 1 ? { edgeSide: raw.edgeSide } : {} },
    default: 1,
    since: 31,
    brief: "`1` or `-1`, the side of a D mirror's straight edge, seen facing the glass: `1` (the default) is left, `-1` right. Light passes freely on that side. With no aim, give it the same sign as `fold` to keep the edge away from the reflected light.",
  },
  free: {
    read: { as: "flag" },
    since: 18,
    brief: "`true` keeps an unaimed Mirror, D mirror, Dichroic mirror or Beam cube at its hand-turned orientation until it is aimed or snapped back to 45°. On a Periscope it keeps its hand-turned yaw instead of facing the Component before it.",
  },
  riseMm: {
    read: { as: "number", range: PERISCOPE_RISE_RANGE_MM },
    default: DEFAULT_PERISCOPE_RISE_MM,
    since: 27,
    brief: `mm from a Periscope's lower mirror, at its height, up to its top mirror, ${briefRange(PERISCOPE_RISE_RANGE_MM)}; default ${DEFAULT_PERISCOPE_RISE_MM}. Negative puts the top mirror below, so the light goes down. Its size is at least ${PERISCOPE_MIN_RISE_MM}, and going down it stops where the top mirror is ${COMPONENT_SPECS.periscope.minHeight} mm above the table.`,
  },
  turnDeg: {
    read: { as: "number", range: PERISCOPE_TURN_RANGE_DEG },
    default: 0,
    since: 27,
    brief: `degrees the light leaving a Periscope's top mirror turns from straight on, counter-clockwise seen from above, ${briefRange(PERISCOPE_TURN_RANGE_DEG)}; default 0. 90 sends it left, -90 right. It always leaves level. An \`aim\` overwrites it.`,
  },
  lensShape: {
    read: { as: "enum", options: ["plano-convex", "biconvex"] },
    default: "plano-convex",
    brief: `${briefCode("plano-convex")} (the default) or ${briefCode("biconvex")}.`,
  },
  focalLength: {
    read: { as: "number", range: FOCAL_LENGTH_RANGE_MM },
    default: DEFAULT_FOCAL_LENGTH_MM,
    brief: `mm, ${briefRange(FOCAL_LENGTH_RANGE_MM)}; default ${DEFAULT_FOCAL_LENGTH_MM}. It sets the drawn curvature.`,
  },
  cavityLength: {
    read: { as: "number", range: CAVITY_LENGTH_RANGE_MM },
    default: DEFAULT_CAVITY_LENGTH_MM,
    brief: `mm between its two mirrors, ${briefRange(CAVITY_LENGTH_RANGE_MM)}; default ${DEFAULT_CAVITY_LENGTH_MM}.`,
  },
  laserLength: {
    read: { as: "number", range: LASER_LENGTH_RANGE_MM },
    default: DEFAULT_LASER_LENGTH_MM,
    since: 23,
    brief: `mm from the back of its head to its front face, ${briefRange(LASER_LENGTH_RANGE_MM)}; default ${DEFAULT_LASER_LENGTH_MM}. Only the head's length changes, so a diode module is a short head, and its beam still leaves from the same place.`,
  },
  beamWaistMm: {
    read: { as: "number", range: BEAM_WAIST_RANGE_MM },
    default: DEFAULT_BEAM_WAIST_MM,
    since: 26,
    brief: `mm, the 1/e² intensity radius of the laser's beam at its waist, ${briefRange(BEAM_WAIST_RANGE_MM)}; default ${DEFAULT_BEAM_WAIST_MM}. The trace carries it through lenses as a Gaussian beam.`,
  },
  beamWavelengthNm: {
    read: { as: "number", range: BEAM_WAVELENGTH_RANGE_NM },
    default: DEFAULT_BEAM_WAVELENGTH_NM,
    since: 26,
    brief: `nm, the laser's wavelength in vacuum, ${briefRange(BEAM_WAVELENGTH_RANGE_NM)}; default ${DEFAULT_BEAM_WAVELENGTH_NM}. It sets how fast the beam spreads and which way a dichroic mirror sends it. It does not change the beam's drawn colour.`,
  },
  beamM2: {
    read: { as: "number", range: BEAM_M2_RANGE },
    default: 1,
    since: 26,
    brief: `the laser's beam quality M², ${briefRange(BEAM_M2_RANGE)}; default 1, a perfect Gaussian.`,
  },
  beamWaistOffsetMm: {
    read: { as: "number", range: BEAM_WAIST_OFFSET_RANGE_MM },
    default: 0,
    since: 26,
    brief: `mm from the laser's output face to its beam's waist, ${briefRange(BEAM_WAIST_OFFSET_RANGE_MM)}; default 0, the waist at the face. Positive puts the waist downstream, so the beam leaves converging; negative puts it inside the laser, so the beam leaves diverging.`,
  },
  on: {
    read: { as: "own", read: (raw) => raw.on === false ? { on: false } : {} },
    since: 29,
    brief: "`false` switches the laser off, like a closed shutter: none of its light is traced or drawn, and Monitors read nothing from it. Leave it out for on.",
  },
  powerMw: {
    read: { as: "number", range: LASER_POWER_RANGE_MW },
    since: 29,
    brief: `mW, the laser's output power, ${briefRange(LASER_POWER_RANGE_MW)}. Leave it out when unknown; powers along the light are then shares of this laser's output.`,
  },
  objectiveLength: {
    read: { as: "number", range: OBJECTIVE_LENGTH_RANGE_MM },
    default: DEFAULT_OBJECTIVE_LENGTH_MM,
    since: 8,
    brief: `mm from the back of its thread to its nose, ${briefRange(OBJECTIVE_LENGTH_RANGE_MM)}; default ${DEFAULT_OBJECTIVE_LENGTH_MM}. Only the barrel stretches.`,
  },
  opacity: {
    read: { as: "number", range: SAMPLE_OPACITY_RANGE },
    default: SAMPLE_OPACITY,
    brief: `${briefRange(SAMPLE_OPACITY_RANGE)}; default ${SAMPLE_OPACITY}.`,
  },
  host: {
    read: { as: "id" },
    brief: `the id of the ${briefTypeList(HOST_TYPES, "or")} it sits in. It is then drawn at its host's centre, whatever its own position says, and moves with it.`,
  },
  mountStage: {
    read: { as: "id" },
    since: 15,
    brief: "the id of a `translation-stage` carrying this optic. Its x and z follow the stage; its height stays its own. A stage carries at most one optic.",
  },
  delayMinPathMm: {
    read: { as: "own", read: parseDelay },
    default: DELAY_MIN_PATH_MM,
    brief: `mm, its minimum delay: the path a beam through it gains with its stage at 0, like a laser's \`internalPathMm\`. It is not drawn. ${briefRange(DELAY_MIN_PATH_RANGE_MM)}; default ${DELAY_MIN_PATH_MM}.`,
  },
  delayTravelMm: {
    read: { as: "with", field: "delayMinPathMm" },
    default: DELAY_TRAVEL_MM,
    brief: `mm, how far its stage can travel, ${briefRange(DELAY_TRAVEL_RANGE_MM)}; default ${DELAY_TRAVEL_MM}. Its rail is drawn long enough for it.`,
  },
  delayStageMm: {
    read: { as: "with", field: "delayMinPathMm" },
    default: 0,
    brief:
      "mm the stage has travelled, from 0 to `delayTravelMm`; default 0. A beam through it gains `delayMinPathMm` plus twice this, out and back, and counts both in its path length.",
  },
  lightColor: {
    read: { as: "color" },
    default: DEFAULT_LIGHT_COLOR,
    brief: `a hex colour for a laser's emitted light or the light drawn inside a cavity or delay line. New lasers use the first unused colour from ${LASER_LIGHT_COLORS.map(briefCode).join(", ")}, cycling when all are used. An older laser without one is drawn in ${briefCode(LASER_LIGHT_COLORS[0])}; a cavity or delay line defaults to ${briefCode(DEFAULT_LIGHT_COLOR)}.`,
  },
  lightHidden: {
    read: { as: "flag" },
    brief: "`true` leaves the light inside it out of the drawing; leave it out otherwise.",
  },
  sampleStage: {
    read: { as: "own", read: parseSampleStage },
    since: 13,
    brief:
      '`"side"` draws its XYZ stage beside it, across the beam, holding it on an arm; `"none"` draws it floating. Leave it out for the default, the stage under it on a post.',
  },
  stageColor: {
    read: { as: "color" },
    since: 13,
    brief:
      "a hex colour for a stage's plates (the micrometers stay silver). On an objective or sample this colours its built-in stage; on a `translation-stage` it colours the standalone mount. Leave it out for the theme's own: near-black by day, dark grey at night.",
  },
  stageAxes: {
    read: { as: "enum", options: STAGE_AXIS_OPTIONS },
    since: 16,
    brief: "the axes drawn on a standalone translation stage: `x`, `y`, `z`, `xy` (the default), `xz`, `yz` or `xyz`. Each selected axis adds its plate and thumbscrew. X and Y lie along the table; Z is vertical. This only changes the hardware drawing, not optical path length or travel.",
  },
  sampleStageLeft: {
    read: { as: "with", field: "sampleStage" },
    since: 13,
    brief:
      '`true` puts a `"side"` stage on the sample\'s left (−z, looking along +x) instead of its right; leave it out otherwise.',
  },
  particleRadius: {
    read: { as: "number", range: PARTICLE_RADIUS_RANGE_MM },
    default: PARTICLE_RADIUS_MM,
    brief: `mm, ${briefRange(PARTICLE_RADIUS_RANGE_MM)}; default ${PARTICLE_RADIUS_MM}.`,
  },
  size: {
    read: { as: "vec3", range: BLOCK_SIZE_RANGE_MM },
    default: BLOCK_SIZE_MM,
    brief: `\`[along x, height, along z]\`, mm, each ${briefRange(BLOCK_SIZE_RANGE_MM)}; default ${briefCode(BLOCK_SIZE_MM)} for a plain block, ${briefCode(SYMBOL_BLOCK_SIZE_MM)} with a symbol, or ${briefCode(SCOPE_BLOCK_SIZE_MM)} for a scope. Its height (y) is the block's centre, so one resting on the table has y = half its height.`,
  },
  symbol: {
    read: { as: "enum", options: BLOCK_SYMBOLS },
    since: 14,
    brief: `optional diagram symbol: ${BLOCK_SYMBOLS.map(briefCode).join(", ")}. Unknown values are dropped and leave a plain block.`,
  },
  internalPathMm: {
    read: { as: "number", range: INTERNAL_PATH_RANGE_MM },
    default: 0,
    brief: `mm of light path inside the laser before it leaves, such as a folded delay, ${briefRange(INTERNAL_PATH_RANGE_MM)}; default 0. A beam that starts at this laser counts it in its path length.`,
  },
} satisfies { [K in KindField]-?: FieldSpec<K> };

/** A field's value, or its default when it has one and the component has no value of its own. */
type FieldValue<K extends KindField> = (typeof COMPONENT_FIELDS)[K] extends { default: unknown }
  ? NonNullable<BuilderComponent[K]>
  : BuilderComponent[K];

/** The component's own value for `field`, or the field's default (see COMPONENT_FIELDS); not clamped. */
export function fieldValue<K extends KindField>(component: BuilderComponent, field: K): FieldValue<K> {
  const spec: FieldSpec<KindField> = COMPONENT_FIELDS[field];
  return (component[field] ?? spec.default) as FieldValue<K>;
}

/** A file's value for one field, as COMPONENT_FIELDS reads it: the field, or nothing when the value is unusable. */
export function readField(field: KindField, raw: Record<string, unknown>): Partial<BuilderComponent> {
  const spec: FieldSpec<KindField> = COMPONENT_FIELDS[field];
  const value = raw[field];
  let read: unknown;
  switch (spec.read.as) {
    case "own":
      return spec.read.read(raw);
    case "with":
      return {};
    case "number": {
      const number = finiteNumber(value);
      read = number === undefined ? undefined : clamp(number, spec.read.range);
      break;
    }
    case "color":
      read = cssColor(value, undefined);
      break;
    case "enum":
      read = (spec.read.options as readonly unknown[]).includes(value) ? value : spec.default;
      break;
    case "vec3": {
      const range = spec.read.range;
      read = isVec3(value) ? value.map((side) => clamp(side, range)) : undefined;
      break;
    }
    case "id":
      read = typeof value === "string" ? value : undefined;
      break;
    case "flag":
      read = value === true ? true : undefined;
      break;
  }
  return read === undefined ? {} : { [field]: read };
}

/**
 * A delay line's setting, mm: its minimum delay, its travel, how far its
 * stage has travelled, and so the path a beam through it gains, the minimum
 * delay plus twice the stage's travel, out and back.
 */
export function delaySetting(component: BuilderComponent): {
  minPath: number;
  travel: number;
  stage: number;
  path: number;
} {
  const minPath = clamp(fieldValue(component, "delayMinPathMm"), DELAY_MIN_PATH_RANGE_MM);
  const travel = clamp(fieldValue(component, "delayTravelMm"), DELAY_TRAVEL_RANGE_MM);
  const stage = clamp(fieldValue(component, "delayStageMm"), [0, travel]);
  return { minPath, travel, stage, path: minPath + 2 * stage };
}

/**
 * How far a periscope's top mirror sits above its lower one, mm, held to its
 * range and at least PERISCOPE_MIN_RISE_MM either way (0 counts as up). Going
 * down, it stops where the top mirror reaches the lowest a post holds it,
 * unless that leaves less than the smallest rise.
 */
export function periscopeRiseMm(component: BuilderComponent): number {
  const rise = clamp(fieldValue(component, "riseMm"), PERISCOPE_RISE_RANGE_MM);
  const sized = Math.abs(rise) < PERISCOPE_MIN_RISE_MM ? (rise < 0 ? -1 : 1) * PERISCOPE_MIN_RISE_MM : rise;
  const lowest = COMPONENT_SPECS.periscope.minHeight - component.position[1];
  return sized >= 0 ? sized : Math.min(-PERISCOPE_MIN_RISE_MM, Math.max(sized, lowest));
}

/** Which way a periscope's light leaves, degrees from straight on, in (−180, 180]. */
export function periscopeTurnDeg(component: BuilderComponent): number {
  const turn = wrapYaw(clamp(fieldValue(component, "turnDeg"), PERISCOPE_TURN_RANGE_DEG));
  return turn > 180 ? turn - 360 : turn;
}

/** A delay line's rail, front to back, mm: its farthest carriage, and room for the carriage behind its mirrors. */
export function delayRailMm(component: BuilderComponent): number {
  return DELAY_ARM_BASE_MM + delaySetting(component).travel + DELAY_CARRIAGE_BACK_MM;
}

/** How far a delay line's carriage reaches behind its mirrors, mm, and so the rail beyond its farthest setting. */
const DELAY_CARRIAGE_BACK_MM = 30;

export function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function isVec3(value: unknown): value is Vec3 {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((entry) => typeof entry === "number" && Number.isFinite(entry))
  );
}

/**
 * A sample's stage, from version 13 on. The first v13 builds (never released,
 * only on a pull request) saved a floating sample as `stageHidden: true`; that
 * still opens floating.
 */
function parseSampleStage(raw: Record<string, unknown>): Pick<BuilderComponent, "sampleStage" | "sampleStageLeft"> {
  if (raw.sampleStage === "none" || (raw.sampleStage === undefined && raw.stageHidden === true)) {
    return { sampleStage: "none" };
  }
  if (raw.sampleStage === "side") {
    return raw.sampleStageLeft === true ? { sampleStage: "side", sampleStageLeft: true } : { sampleStage: "side" };
  }
  return {};
}

/** A colour a setup file may give: hex, rgb()/hsl() of plain numbers, or a CSS colour name. */
const CSS_COLOR = /^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?)\(\s*[-+\d.%\s,/deg]+\)|[a-z]{3,24})$/i;

/**
 * A file's colour, if it is one: anything else (a `url(…)`, an `image-set`)
 * would reach inline styles and could make the page fetch from elsewhere.
 */
export function cssColor<T extends string | undefined>(raw: unknown, fallback: T): string | T {
  if (typeof raw !== "string") return fallback;
  const color = raw.trim();
  return CSS_COLOR.test(color) ? color : fallback;
}

/** The longest label a file may give, characters; beyond it a label is cut. */
export const LABEL_MAX_LENGTH = 120;

/** A file's label, without control characters and cut to LABEL_MAX_LENGTH. */
/** The arm, port to retroreflector, that a delay line had before its travel was set (see parseDelay), mm. */
const LEGACY_DELAY_ARM_MM: [number, number] = [50, 350];

/**
 * A delay line's saved setting, each field kept only when the file gives it,
 * and held as the builder would hold it. Delay lines first set the arm, port
 * to retroreflector: its shortest, its longest and where it was (delayMinMm,
 * delayMaxMm, delayMm). Such a file opens with the same path through it:
 * twice the shortest arm is the minimum delay, and the arm's range its travel.
 */
function parseDelay(raw: Record<string, unknown>): Partial<BuilderComponent> {
  let minPath = finiteNumber(raw.delayMinPathMm);
  let travel = finiteNumber(raw.delayTravelMm);
  let stage = finiteNumber(raw.delayStageMm);
  const [oldMin, oldMax, oldArm] = [raw.delayMinMm, raw.delayMaxMm, raw.delayMm].map(finiteNumber);
  if (minPath === undefined && travel === undefined && stage === undefined && [oldMin, oldMax, oldArm].some((n) => n !== undefined)) {
    const min = Math.max(0, oldMin ?? LEGACY_DELAY_ARM_MM[0]);
    const max = Math.max(min, oldMax ?? LEGACY_DELAY_ARM_MM[1]);
    minPath = 2 * min;
    travel = max - min;
    stage = clamp(oldArm ?? min, [min, max]) - min;
  }
  const held = delaySetting({ id: "", type: "delay-line", position: [0, 0, 0], orientation: fromYawDeg(0), delayMinPathMm: minPath, delayTravelMm: travel, delayStageMm: stage });
  return {
    ...(minPath !== undefined ? { delayMinPathMm: held.minPath } : {}),
    ...(travel !== undefined ? { delayTravelMm: held.travel } : {}),
    ...(stage !== undefined ? { delayStageMm: held.stage } : {}),
  };
}

export function labelText(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  return raw.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, LABEL_MAX_LENGTH);
}
