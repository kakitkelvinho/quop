// Data model for the Experiment Builder. See BUILDER.md at the repo root.
//
// Conventions (carried over from the original builder, kept deliberately):
//   * Real-world millimetre scale. The table plane is XZ, +Y is height.
//   * Surfaces trace light in 3D; saved Beam paths record intent and appearance
//     when a path disagrees with the trace (ADR 0002).
//   * Yaw snaps to ROTATION_STEP_DEG so mirrors land on sane bench angles.
//
// setup-brief.ts describes the setup file to an AI assistant from this file;
// a new saved field won't typecheck there until the brief has a line for it.
// A component's optional fields have theirs in COMPONENT_FIELDS.

import { BEAM_SIZE_RANGE, DEFAULT_BEAM_SIZE } from "./beam-drawing.ts";
import type { GaussianLaser } from "./gaussian-beam.ts";
import { CURRENT_SCHEMA_VERSION, migrateSceneSchema } from "./scene-schema.ts";

import {
  CAMERA_MOUNT_RING,
  FC_BARREL_LENGTH_MM,
  FC_FLANGE_DEPTH_MM,
  FC_TIP_LENGTH_MM,
  LASER_BODY_MM,
  laserLayout,
  SPCM_FACE_X,
  SPECTROMETER_PORT,
} from "./model-dimensions.ts";
import { canonical, compose, fromYawPitchRollDeg, fromYawDeg, invert, rotate, toYawPitchRollDeg, type Quat } from "./quaternion.ts";
import {
  AOM_SURFACES, BEAM_BLOCK_SURFACES, CAVITY_SURFACES, EOM_SURFACES,
  FARADAY_ROTATOR_SURFACES, FIBRE_COLLIMATOR_SURFACES, FILTER_SURFACES, IRIS_SURFACES, ISOLATOR_SURFACES,
  OBJECTIVE_SURFACES, PARTICLE_SURFACES, SAMPLE_SURFACES, TIME_TAGGER_SURFACES,
  POLARIZER_SURFACES, TRAP_SURFACES, WAVEPLATE_SURFACES, beamCubeSurfaces, delayLineSurfaces,
  detectorSurfaces, lensSurfaces, mirrorSurfaces, noSurfaces, periscopeSurfaces, rectangularSurface,
} from "./component-surfaces.ts";
import type { Surface } from "./surface.ts";
import { migrateLegacyPeriscopes } from "./legacy-periscope.ts";
import { migrateBeamBranches, retainBeamBranches, validBeamParents } from "./beam-branches.ts";

export function yawOf(component: Pick<BuilderComponent, "orientation">): number;
export function yawOf(component: Pick<BuilderComponent, "orientation"> | undefined): number | undefined;
export function yawOf(component: Pick<BuilderComponent, "orientation"> | undefined): number | undefined {
  if (!component) return undefined;
  const rounded = Math.round(toYawPitchRollDeg(component.orientation).yawDeg * 1e10) / 1e10;
  return rounded === 360 ? 0 : rounded;
}

/** Replace the yaw while retaining the component's pitch and roll. */
export function withYaw(component: BuilderComponent, yaw: number): BuilderComponent {
  const { pitchDeg, rollDeg } = toYawPitchRollDeg(component.orientation);
  const orientation = fromYawPitchRollDeg({ yawDeg: wrapYaw(yaw), pitchDeg, rollDeg });
  return orientation.every((value, index) => value === component.orientation[index]) ? component : { ...component, orientation };
}

export type ComponentType =
  | "laser-source"
  | "fiber-collimator"
  | "mirror-mount"
  | "beam-splitter"
  | "lens"
  | "waveplate"
  | "polarizer"
  | "filter"
  | "iris"
  | "sample"
  | "paul-trap"
  | "cavity"
  | "particle"
  | "photodiode"
  | "camera"
  | "spectrometer"
  | "single-photon-detector"
  | "time-tagger"
  | "beam-block"
  | "objective"
  | "block"
  | "aom"
  | "eom"
  | "faraday-isolator"
  | "faraday-rotator"
  | "delay-line"
  | "periscope"
  | "monitor"
  | "translation-stage";

export type LensShape = "plano-convex" | "biconvex";

export const STAGE_AXIS_OPTIONS = ["x", "y", "z", "xy", "xz", "yz", "xyz"] as const;
export type StageAxis = "x" | "y" | "z";
export type StageAxisSelection = (typeof STAGE_AXIS_OPTIONS)[number];

/** A standalone stage starts as XY; at least one axis stays selected. */
export function stageAxes(component: BuilderComponent): StageAxisSelection {
  return component.stageAxes ?? "xy";
}

export function toggleStageAxis(current: StageAxisSelection, axis: StageAxis): StageAxisSelection {
  const next = (["x", "y", "z"] as const).filter((candidate) =>
    candidate === axis ? !current.includes(candidate) : current.includes(candidate),
  ).join("");
  return (next || current) as StageAxisSelection;
}

export const BLOCK_SYMBOLS = ["rf-source", "mixer", "amplifier", "low-pass", "high-pass", "band-pass", "phase-shifter", "sum", "pid", "splitter", "bias-tee", "scope", "driver"] as const;
export type BlockSymbol = (typeof BLOCK_SYMBOLS)[number];
export const SYMBOL_BLOCK_SIZE_MM: Vec3 = [60, 30, 60];
export const SCOPE_BLOCK_SIZE_MM: Vec3 = [200, 120, 120];
export const BLOCK_SYMBOL_LABELS: Record<BlockSymbol, string> = {
  "rf-source": "RF source", mixer: "Mixer", amplifier: "Amplifier",
  "low-pass": "Low-pass filter", "high-pass": "High-pass filter", "band-pass": "Band-pass filter",
  "phase-shifter": "Phase shifter", sum: "Sum", pid: "PID", splitter: "Splitter",
  "bias-tee": "Bias tee", scope: "Scope", driver: "Driver",
};

export function blockSize(component: BuilderComponent): Vec3 {
  return component.size ?? (component.symbol === "scope" ? SCOPE_BLOCK_SIZE_MM : component.symbol ? SYMBOL_BLOCK_SIZE_MM : BLOCK_SIZE_MM);
}

/** The light inside a cavity or delay line, unless its colour is set. */
export const DEFAULT_LIGHT_COLOR = "#ff5a36";
export const LASER_LIGHT_COLORS = ["#ff9d5c", "#22b8cf", "#d946ef", "#84cc16", "#f43f5e", "#6366f1"] as const;

export function laserLightColor(component: BuilderComponent): string {
  return component.lightColor ?? LASER_LIGHT_COLORS[0];
}

export function nextLaserLightColor(components: BuilderComponent[]): string {
  const lasers = components.filter((component) => component.type === "laser-source");
  const used = new Set(lasers.map((component) => laserLightColor(component).toLowerCase()));
  return LASER_LIGHT_COLORS.find((color) => !used.has(color)) ?? LASER_LIGHT_COLORS[lasers.length % LASER_LIGHT_COLORS.length];
}

/** Whether this component is drawn on a stage: an objective always, a sample unless it floats. */
export function hasStage(component: BuilderComponent): boolean {
  if (component.type === "sample") return component.sampleStage !== "none";
  return STAGED_TYPES.has(component.type);
}

export type Vec3 = [number, number, number];

/**
 * A part on the table. Its optional fields other than `color` and `label`
 * belong to some kinds only (each kind's `fields` in COMPONENT_SPECS), and
 * COMPONENT_FIELDS says how a file's value for each is read and held, and
 * what a missing one means.
 */
export type BuilderComponent = {
  id: string;
  type: ComponentType;
  /** millimetres; table plane is XZ, Y is the component's height (its optical centre above the breadboard) */
  position: Vec3;
  /** unit quaternion [x, y, z, w], with w ≥ 0 */
  orientation: Quat;
  /** mirror, Beam cube or periscope: the Component this one sends its reflected light toward */
  aim?: string;
  /** mirror or Beam cube: which side an unaimed 45° reflection takes */
  fold?: 1 | -1;
  /** mirror, Beam cube or periscope: its orientation was turned by hand */
  free?: true;
  /** periscope only: how far its top mirror sits above its lower one, negative for below; missing means DEFAULT_PERISCOPE_RISE_MM */
  riseMm?: number;
  /**
   * periscope only: which way the light leaves its top mirror, measured from
   * straight on, counter-clockwise from above (positive is left); missing means 0.
   * An aim overwrites it.
   */
  turnDeg?: number;
  /** laser source: initial linear polarization, measured from its local horizontal axis */
  polarizationAngleDeg?: number;
  /** laser source: 1/e² radius of its beam at the waist, mm; missing means DEFAULT_BEAM_WAIST_MM */
  beamWaistMm?: number;
  /** laser source: vacuum wavelength, nm; missing means DEFAULT_BEAM_WAVELENGTH_NM */
  beamWavelengthNm?: number;
  /** laser source: beam quality factor M² ≥ 1; missing means 1 */
  beamM2?: number;
  /** laser source: how far past the output face the waist lies, mm, negative if inside the laser; missing means 0 */
  beamWaistOffsetMm?: number;
  /** Beam cube: its optical splitting rule; old files remain 50/50 */
  cubeMode?: "non-polarizing" | "polarizing";
  /** Mirror: relative phase of reflected S and P components */
  mirrorPhaseDeg?: number;
  /** Faraday rotator: rotation about its magnetic axis */
  faradayAngleDeg?: number;
  /** AOM: the fraction of the light diffracted into the first order */
  aomEfficiency?: number;
  /** AOM: the angle between the straight and first orders */
  aomOrderAngleDeg?: number;
  /** hex colour — body tint; on a mirror it marks which beam line it serves */
  color?: string;
  /** sample only, 0.1–1; missing means SAMPLE_OPACITY */
  opacity?: number;
  /**
   * sample only: the XYZ stage it is drawn on, whatever the view's Posts
   * toggle says. Missing means "below" (under it, on a post), stored only
   * otherwise: "side" stands beside it, across the beam, holding it on an arm;
   * "none" draws it floating. Missing in setups from before version 13.
   */
  sampleStage?: "side" | "none";
  /**
   * sample only, with a "side" stage: true puts the stage on its left (-z,
   * looking along +x) rather than its right; stored only when true
   */
  sampleStageLeft?: true;
  /**
   * objective, sample or translation-stage: a hex colour for the stage's
   * plates; missing means the theme's own, stored
   * only when set. Missing in setups from before version 13.
   */
  stageColor?: string;
  /** standalone translation stage only: visible hardware axes; missing means XY */
  stageAxes?: StageAxisSelection;
  /** an optic's fixed visual mount; its x/z follows this stage */
  mountStage?: string;
  label?: string;
  /** lens only */
  lensShape?: LensShape;
  /** lens only, mm — drives the drawn curvature */
  focalLength?: number;
  /** cavity only, mm between the two mirrors */
  cavityLength?: number;
  /** laser only, mm from the back of the head to its front face; missing means DEFAULT_LASER_LENGTH_MM */
  laserLength?: number;
  /** objective only, mm from the back of the thread to the nose; missing means DEFAULT_OBJECTIVE_LENGTH_MM */
  objectiveLength?: number;
  /**
   * delay line only, mm: its minimum delay, the path a beam through it gains
   * with the stage at 0, like a laser's built-in path: it counts toward the
   * path but moves nothing drawn; missing means DELAY_MIN_PATH_MM
   */
  delayMinPathMm?: number;
  /** delay line only, mm: how far its stage can travel; missing means DELAY_TRAVEL_MM */
  delayTravelMm?: number;
  /**
   * delay line only, mm: how far the stage has travelled, held within its
   * travel; missing means 0. A beam through it gains the minimum delay and
   * twice this, out and back.
   */
  delayStageMm?: number;
  /** laser, cavity and delay line: the colour of emitted or internal light; an old laser without one renders in the first palette colour */
  lightColor?: string;
  /** cavity and delay line only: true leaves the light inside out of the drawing; stored only when true */
  lightHidden?: true;
  /** particle only: the trap or cavity it sits in; it sits at the host's centre */
  host?: string;
  /** particle only, mm; missing means PARTICLE_RADIUS_MM */
  particleRadius?: number;
  /** block only, mm along [beam (x), height (y), across (z)]; missing means BLOCK_SIZE_MM */
  size?: Vec3;
  /** block only: a diagram symbol on its top and front faces */
  symbol?: BlockSymbol;
  /**
   * laser source only, mm: light the laser adds before it leaves the aperture
   * (a folded or internal delay path); missing or 0 means none. A beam that
   * starts here counts it toward its path length.
   */
  internalPathMm?: number;
  /** laser source only: false shuts it, like a closed shutter, so it is not traced; stored only when false */
  on?: false;
  /** laser source only, mW, within LASER_POWER_RANGE_MW; missing means unknown */
  powerMw?: number;
};

export type Beam = {
  id: string;
  parentId?: string;
  /** ordered component ids the beam visits, source to end */
  path: string[];
  color: string;
  label?: string;
  inheritColor?: true;
  inheritLabel?: true;
  inheritHidden?: true;
  /** drawn diameter, mm; missing means BEAM_WIDTH_MM */
  width?: number;
  /** 0.1–1; missing means fully opaque */
  opacity?: number;
  /** false turns the Direction arrow off and draws the beam as glow only, with no core; missing means on */
  arrows?: boolean;
  /** A child can store false to stay shown while its parent is hidden. */
  hidden?: boolean;
};

export type ConnectionKind = "fiber" | "cable";

/** A fibre or cable between two components. Not a beam: see CONNECTION_KINDS. */
export type Connection = {
  id: string;
  kind: ConnectionKind;
  /** component id */
  from: string;
  /** component id, never equal to `from` */
  to: string;
  color: string;
  label?: string;
  /** m; missing means unknown, and no length or delay is shown */
  lengthM?: number;
  routeOffsetMm?: [alongMm: number, acrossMm: number];
  /** fiber only; missing means DEFAULT_FIBER_INDEX */
  refractiveIndex?: number;
  /** cable only, fraction of c; missing means DEFAULT_VELOCITY_FACTOR */
  velocityFactor?: number;
};

/** A point on the table, [x, z], mm. */
export type Corner = [x: number, z: number];

/**
 * A labelled outline drawn flat on the table to mark an area, such as one
 * breadboard or an enclosure: a rectangle, or a right-angled shape such as an
 * L or a U. A drawing aid only: it constrains nothing, adds nothing to any
 * path, and parts need not be inside it.
 */
export type Frame = {
  id: string;
  /**
   * The outline, in absolute table mm, in standard form (see `normaliseCorners`):
   * from the back-most, then left-most corner, clockwise in the top-down view.
   * Every side runs along x or z. corners[0] is where the label sits.
   */
  corners: Corner[];
  color: string;
  label?: string;
  /** true keeps the frame out of the drawing, and so out of a PNG; stored only when true */
  hidden?: true;
  /** false draws the coloured outline alone, with no tint inside; stored only when false, missing means filled */
  fill?: false;
  /** how opaque the fill is, 0–1; missing means FRAME_FILL_OPACITY, a faint tint */
  fillOpacity?: number;
};

/**
 * A named set of components (and frames) that hide, select and move together,
 * such as one experiment's parts when a table holds several. A member may be
 * in several groups; groups don't nest, and beams and connections are never
 * members. See groups.ts for what hiding one hides.
 */
export type Group = {
  id: string;
  name: string;
  color: string;
  /** true takes its members out of the drawing, unless another group shows them; stored only when true */
  hidden?: true;
  /** true draws its members faint, unless another group shows them fully; stored only when true */
  faded?: true;
  /** component and frame ids, each once */
  members: string[];
};

/** The most groups a setup holds; the JSON panel refuses more, and the parser keeps the first this many. */
export const GROUP_LIMIT = 100;

export const SCENE_VERSION = 30 as const;

/** how large the labels on the table are drawn, as a fraction of their standard size */
export const LABEL_SCALE_RANGE: [number, number] = [0.5, 2];

export type BuilderSceneData = {
  version: typeof SCENE_VERSION;
  components: BuilderComponent[];
  beams: Beam[];
  connections: Connection[];
  /** drawn under everything, in list order; missing in setups from before version 5 */
  frames: Frame[];
  /** named sets of components and frames; missing in setups from before version 12 */
  groups: Group[];
  /**
   * the size of component, connection and frame labels, within LABEL_SCALE_RANGE;
   * stored only when it isn't 1, missing in setups from before version 11
   */
  labelScale?: number;
  /**
   * how many times its real radius traced light is drawn (#463), within BEAM_SIZE_RANGE;
   * stored only when it isn't DEFAULT_BEAM_SIZE, missing in setups from before version 30
   */
  beamSize?: number;
};

export type BuilderSceneFile = BuilderSceneData & { schemaVersion: number };

// ---------------------------------------------------------------------------
// Component library
// ---------------------------------------------------------------------------

// What a new part starts with (see `created`), declared ahead of the table.
export const DEFAULT_MOUNT_COLOR = "#8b1e3f";
export const DEFAULT_FOCAL_LENGTH_MM = 100;
export const DEFAULT_AOM_EFFICIENCY = 0.8;
/** a schematic angle, far wider than a real 80 MHz crystal's ~0.7°, so the two orders are plainly two beams on screen */
export const DEFAULT_AOM_ORDER_ANGLE_DEG = 10;
export const AOM_EFFICIENCY_RANGE: [number, number] = [0, 1];
export const AOM_ORDER_ANGLE_RANGE_DEG: [number, number] = [0.1, 30];
export const DEFAULT_CAVITY_LENGTH_MM = 50;
export const DEFAULT_BLOCK_COLOR = "#3b4a6b";
/** An RS99-style periscope's top mirror, 100 mm over its lower one unless set. */
export const DEFAULT_PERISCOPE_RISE_MM = 100;
export const PERISCOPE_RISE_RANGE_MM: [number, number] = [-300, 300];
/** The two clamps on its post can come no closer than this, mm, so a rise is never smaller. */
export const PERISCOPE_MIN_RISE_MM = 40;
export const PERISCOPE_TURN_RANGE_DEG: [number, number] = [-180, 180];
export const BLOCK_SIZE_MM: Vec3 = [30, 30, 30];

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
    label: "Waveplate",
    surfaces: WAVEPLATE_SURFACES,
    tag: "λ/2",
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
  { name: "Steering", types: ["mirror-mount", "beam-splitter", "periscope", "delay-line"] },
  { name: "Shaping", types: ["lens", "objective", "waveplate", "polarizer", "filter", "iris"] },
  { name: "Modulation", types: ["aom", "eom", "faraday-rotator", "faraday-isolator"] },
  { name: "Target", types: ["sample", "paul-trap", "cavity", "particle"] },
  { name: "Detection", types: ["photodiode", "camera", "spectrometer", "single-photon-detector", "time-tagger", "beam-block", "monitor"] },
  { name: "Other", types: ["translation-stage", "block"] },
];

export const COMPONENT_LIBRARY = (
  Object.keys(COMPONENT_SPECS) as ComponentType[]
).map((type) => ({ type, label: COMPONENT_SPECS[type].label }));

// ---------------------------------------------------------------------------
// Table geometry
// ---------------------------------------------------------------------------

export const GRID_SIZE_MM = 25;
export const FINE_GRID_MM = 5;
/**
 * The table has no edge. This guard, mm either side of the origin in X and Z,
 * only stops a runaway drag or a hand-edited file flinging a component off to
 * infinity; no real layout comes near it.
 */
export const TABLE_GUARD_MM = 5000;
export const ROTATION_STEP_DEG = 15;
/** The rotation handle's step with Shift held, as the fine grid is for a move. */
export const FINE_ROTATION_STEP_DEG = 5;

/** A yaw in degrees brought into [0, 360); never −0. */
export function wrapYaw(degrees: number): number {
  return ((degrees % 360) + 360) % 360 || 0;
}

/**
 * How far a rotation handle has been swept, in degrees: from the pointer's
 * angle about the pivot at the press to its angle now (both counter-clockwise
 * from above, as yaw is), taken the short way round and snapped to `step`.
 * Crossing ±180° doesn't jump, and a full turn is no turn.
 */
export function handleSweep(fromDeg: number, toDeg: number, step: number): number {
  const sweep = wrapYaw(toDeg - fromDeg + 180) - 180;
  return Math.round(sweep / step) * step || 0;
}
/**
 * The beam height, mm: the height a component gets when it is placed. The
 * lab's posts are cut so a mount's centre sits at 100 mm. A convention for
 * straight beams, not a constraint: any component can be raised or lowered.
 */
export const BEAM_HEIGHT_MM = 100;
export const MAX_HEIGHT_MM = 300;
export const DEFAULT_SAMPLE_COLOR = "#f2c94c";
export const SAMPLE_OPACITY = 0.8;
export const SAMPLE_OPACITY_RANGE: [number, number] = [0.1, 1];
/** A frame's fill: a faint tint by default, up to fully opaque. */
export const FRAME_FILL_OPACITY = 0.035;
export const FRAME_FILL_OPACITY_RANGE: [number, number] = [0.01, 1];

/** A beam's drawn width, mm, and its range — wide enough to tell overlapping beams apart. */
export const BEAM_WIDTH_MM = 2;
export const BEAM_WIDTH_RANGE_MM: [number, number] = [0.5, 10];
export const BEAM_OPACITY_RANGE: [number, number] = [0.1, 1];

/** A laser's built-in path, mm: up to 100 m, far past any real folded delay. */
export const INTERNAL_PATH_RANGE_MM: [number, number] = [0, 100000];
/** A laser's beam until told otherwise: 1 mm wide at 780 nm, so it hardly spreads across a table (Rayleigh range about 1 m). */
export const DEFAULT_BEAM_WAIST_MM = 0.5;
export const BEAM_WAIST_RANGE_MM: [number, number] = [0.005, 20];
export const DEFAULT_BEAM_WAVELENGTH_NM = 780;
export const BEAM_WAVELENGTH_RANGE_NM: [number, number] = [200, 5000];
export const BEAM_M2_RANGE: [number, number] = [1, 10];
export const BEAM_WAIST_OFFSET_RANGE_MM: [number, number] = [-5000, 5000];
/** A laser's output, mW: from a faint diode to a 100 W fibre amplifier (#463). */
export const LASER_POWER_RANGE_MW: [number, number] = [0.001, 100000];
export const FOCAL_LENGTH_RANGE_MM: [number, number] = [10, 2000];
export const CAVITY_LENGTH_RANGE_MM: [number, number] = [10, 300];
export const DEFAULT_PARTICLE_COLOR = "#ff5a36";
export const PARTICLE_RADIUS_MM = 3;
export const PARTICLE_RADIUS_RANGE_MM: [number, number] = [0.5, 15];
export const DEFAULT_OBJECTIVE_COLOR = "#d5d9df";
export const DEFAULT_LASER_LENGTH_MM = LASER_BODY_MM;
/** down to a diode module's housing, up past a long tube */
export const LASER_LENGTH_RANGE_MM: [number, number] = [20, 200];
export const DEFAULT_OBJECTIVE_LENGTH_MM = 54;
export const OBJECTIVE_LENGTH_RANGE_MM: [number, number] = [30, 130];
export const DEFAULT_PHOTODIODE_COLOR = "#b3261e";
/** A detector's housing until it is given a colour: the light theme's own, so the picker opens on what is drawn there. */
export const DEFAULT_HOUSING_COLORS: Partial<Record<ComponentType, string>> = {
  camera: "#fbfbf8",
  spectrometer: "#fbfbf8",
  "single-photon-detector": "#1b1c1f",
};
export const BLOCK_SIZE_RANGE_MM: [number, number] = [2, 300];
/** A delay line's minimum delay, mm: a new one's, and the range any can have, as a laser's built-in path. */
export const DELAY_MIN_PATH_MM = 50;
export const DELAY_MIN_PATH_RANGE_MM: [number, number] = INTERNAL_PATH_RANGE_MM;
/** How far behind the port's mirrors the carriage's stand with the stage at 0, mm, whatever the minimum delay. */
export const DELAY_ARM_BASE_MM = 25;
/** A delay line's travel, mm: a new one's, and the range any can have. */
export const DELAY_TRAVEL_MM = 50;
export const DELAY_TRAVEL_RANGE_MM: [number, number] = [0, 2000];
/** A particle dropped within this distance of a host's centre snaps into it, mm. */
export const HOST_CAPTURE_MM = 20;

export function clamp(value: number, [min, max]: [number, number]): number {
  return Math.min(max, Math.max(min, value));
}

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

type FieldSpec<K extends KindField> = {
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
    brief: "degrees of relative S/P phase added by a Mirror; default 0. Enter a measured value for the light and coating in use.",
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
  aim: {
    read: { as: "id" },
    since: 18,
    brief: "the id of the Component this Mirror, Beam cube or Periscope sends its reflected light toward. The Tabletop derives a Mirror's or Beam cube's orientation from incoming light and this target; leave it out to use a 45° fold. A Periscope's top mirror turns toward it in yaw only, overwriting `turnDeg`.",
  },
  fold: {
    read: { as: "own", read: (raw: Record<string, unknown>) => raw.fold === -1 || raw.fold === 1 ? { fold: raw.fold } : {} },
    default: 1,
    since: 18,
    brief: "`1` or `-1`, choosing the side of an unaimed 45° fold; default `1`. Press F to flip it.",
  },
  free: {
    read: { as: "flag" },
    since: 18,
    brief: "`true` keeps an unaimed Mirror or Beam cube at its hand-turned orientation until it is aimed or snapped back to 45°. On a Periscope it keeps its hand-turned yaw instead of facing the Component before it.",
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
    brief: `nm, the laser's wavelength in vacuum, ${briefRange(BEAM_WAVELENGTH_RANGE_NM)}; default ${DEFAULT_BEAM_WAVELENGTH_NM}. It sets how fast the beam spreads. It does not change the beam's drawn colour.`,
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
function readField(field: KindField, raw: Record<string, unknown>): Partial<BuilderComponent> {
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

/** The heights a component can take, mm. */
export function heightRange(type: ComponentType): [number, number] {
  const spec = COMPONENT_SPECS[type];
  if (spec.fixedHeight !== undefined) return [spec.fixedHeight, spec.fixedHeight];
  return [spec.minHeight, MAX_HEIGHT_MM];
}

export function clampHeight(type: ComponentType, height: number): number {
  return clamp(height, heightRange(type));
}

export function defaultHeight(type: ComponentType): number {
  return clampHeight(type, BEAM_HEIGHT_MM);
}

/** mm per nanosecond in vacuum — beam path length doubles as an optical delay. */
export const C_MM_PER_NS = 299.792458;

export const BEAM_COLORS = [
  "#7c3aed",
  "#dc2626",
  "#0891b2",
  "#16a34a",
  "#ea580c",
  "#db2777",
] as const;

/**
 * A frame's shortest side and its largest overall width and depth, mm. The
 * default is a small breadboard's footprint.
 */
export const FRAME_SIZE_RANGE_MM: [number, number] = [10, 5000];
export const DEFAULT_FRAME_SIZE_MM: [number, number] = [600, 450];
export const FRAME_COLORS = ["#0891b2", "#ea580c", "#16a34a", "#db2777", "#7c3aed", "#ca8a04"] as const;

export function snapToGrid(value: number, step = GRID_SIZE_MM): number {
  return Math.round(value / step) * step;
}

export function clampToTable(x: number, z: number): [number, number] {
  const guard: [number, number] = [-TABLE_GUARD_MM, TABLE_GUARD_MM];
  return [clamp(x, guard), clamp(z, guard)];
}

/**
 * A newly placed part of `type` at `x`, `z`: at its default height, unturned,
 * with what its kind starts with (COMPONENT_SPECS' `created`). The keys come
 * in the order the builder has always written them.
 */
export function newComponent(
  type: ComponentType,
  id: string,
  x: number,
  z: number,
  extra?: { label?: string; host?: string; symbol?: BlockSymbol },
): BuilderComponent {
  const created = { ...COMPONENT_SPECS[type].created };
  if (created.size) created.size = [...created.size];
  return {
    id,
    type,
    position: [x, type === "block" && extra?.symbol ? (extra.symbol === "scope" ? SCOPE_BLOCK_SIZE_MM[1] : SYMBOL_BLOCK_SIZE_MM[1]) / 2 : defaultHeight(type), z],
    orientation: fromYawDeg(0),
    color: undefined,
    label: extra?.label,
    ...created,
    ...(type === "block" && extra?.symbol ? { symbol: extra.symbol, size: [...(extra.symbol === "scope" ? SCOPE_BLOCK_SIZE_MM : SYMBOL_BLOCK_SIZE_MM)] as Vec3, color: undefined } : {}),
    ...(extra?.host ? { host: extra.host } : {}),
  };
}

export function createComponentId(type: ComponentType): string {
  return `${type}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createBeamId(): string {
  return `beam-${Math.random().toString(36).slice(2, 8)}`;
}

export function createFrameId(): string {
  return `frame-${Math.random().toString(36).slice(2, 8)}`;
}

export function createConnectionId(kind: ConnectionKind): string {
  return `${kind}-${Math.random().toString(36).slice(2, 8)}`;
}

export function componentById(
  components: BuilderComponent[],
  id: string,
): BuilderComponent | undefined {
  return components.find((component) => component.id === id);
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
 * How far a delay line's carriage mirrors stand behind its port's, mm: a
 * fixed base and the stage's travel. The minimum delay is not drawn.
 */
export function delayArmMm(component: BuilderComponent): number {
  return DELAY_ARM_BASE_MM + delaySetting(component).stage;
}

/**
 * How far down a delay line's rail a table point lies, mm from its port: the
 * point projected onto the rail (its local −x), so a drag along the rail moves
 * the stage by as much as the pointer moves along it.
 */
export function delayRailOffset(component: BuilderComponent, x: number, z: number): number {
  const [dx, , dz] = rotate(component.orientation, [1, 0, 0]);
  // local +x points along (cos, −sin) in (x, z); the rail runs the other way
  return -(x - component.position[0]) * dx - (z - component.position[2]) * dz;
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

/** Where a periscope's top mirror is on the table. Its orientation is yaw only, so it is straight above or below the lower one. */
export function periscopeTopMirror(component: BuilderComponent): Vec3 {
  const [x, y, z] = component.position;
  return [x, y + periscopeRiseMm(component), z];
}

/**
 * Where light that went in at a part's Reference point comes out: a
 * periscope's top mirror, every other part's Reference point.
 */
export function lightLeavesFrom(component: BuilderComponent): Vec3 {
  return component.type === "periscope" ? periscopeTopMirror(component) : referencePoint(component);
}

/**
 * Where a part's port sits along its local x, mm from its body's centre. A
 * delay line's port is the front of its rail, half the rail ahead of its middle.
 */
export function componentReferenceX(component: BuilderComponent): number {
  if (component.type === "laser-source") return laserLayout(laserLengthMm(component)).faceX;
  if (component.type === "delay-line") return delayRailMm(component) / 2;
  return COMPONENT_SPECS[component.type].referenceX ?? 0;
}

/** A delay line's rail, front to back, mm: its farthest carriage, and room for the carriage behind its mirrors. */
export function delayRailMm(component: BuilderComponent): number {
  return DELAY_ARM_BASE_MM + delaySetting(component).travel + DELAY_CARRIAGE_BACK_MM;
}

/** How far a delay line's carriage reaches behind its mirrors, mm, and so the rail beyond its farthest setting. */
const DELAY_CARRIAGE_BACK_MM = 30;

/** The world offset from a part's body centre to its port. */
function portShift(component: BuilderComponent): Vec3 {
  const offset = componentReferenceX(component);
  return rotate(component.orientation, [offset, 0, 0]);
}

/**
 * Where a beam meets the component, its reference point: its position. A
 * part with a port (a laser's opening, a detector's window) is placed by
 * that port, so the distance between two positions is the beam between them.
 */
export function referencePoint(component: BuilderComponent): Vec3 {
  return [...component.position] as Vec3;
}

/**
 * The middle of a part's body, which its model, selection ring and label are
 * drawn around: its position, less its port's offset. The same as its
 * position for a part with no port.
 */
export function bodyCentre(component: BuilderComponent): Vec3 {
  const [x, y, z] = component.position;
  const [dx, dy, dz] = portShift(component);
  return [x - dx, y - dy, z - dz];
}

/** Vacuum time-of-flight along a path length, in picoseconds. */
export function lengthToPicoseconds(lengthMm: number): number {
  return (lengthMm / C_MM_PER_NS) * 1000;
}

/** The in-scene tag when there is no label. A lens carries its focal length. */
export function componentTag(component: BuilderComponent): string {
  if (component.type === "lens") {
    return `f ${Math.round(fieldValue(component, "focalLength"))}`;
  }
  return COMPONENT_SPECS[component.type].tag;
}

export function componentDisplayName(component: BuilderComponent): string {
  return component.label?.trim() || componentTag(component);
}

export function beamDisplayName(beam: Beam): string {
  return beam.label?.trim() || `${beam.path.length}-stop beam`;
}

/** A laser's head length, mm. */
/** A laser's beam at its output face, from its own fields or their defaults. */
export function laserBeam(component: BuilderComponent): GaussianLaser {
  return {
    waistRadiusMm: fieldValue(component, "beamWaistMm"),
    wavelengthNm: fieldValue(component, "beamWavelengthNm"),
    m2: fieldValue(component, "beamM2"),
    waistOffsetMm: fieldValue(component, "beamWaistOffsetMm"),
  };
}

export function laserLengthMm(component: BuilderComponent): number {
  return clamp(fieldValue(component, "laserLength"), LASER_LENGTH_RANGE_MM);
}

/** Selection-ring radius: a cavity grows with its length. */
export function componentRadius(component: BuilderComponent): number {
  if (component.type === "laser-source") {
    // 60 for the default head; a short one gets a smaller ring, but not below a mirror's
    return Math.max(COMPONENT_SPECS["mirror-mount"].radius, laserLengthMm(component) / 2 + 12);
  }
  if (component.type === "cavity") {
    const length = clamp(fieldValue(component, "cavityLength"), CAVITY_LENGTH_RANGE_MM);
    return Math.max(COMPONENT_SPECS.cavity.radius, length / 2 + 12);
  }
  if (component.type === "objective") {
    // drawn from the thread's back at x = -29 to the nose, so the far end sets the ring
    const length = clamp(fieldValue(component, "objectiveLength"), OBJECTIVE_LENGTH_RANGE_MM);
    return Math.max(COMPONENT_SPECS.objective.radius, length - 29 + 8);
  }
  if (component.type === "delay-line") {
    return Math.max(COMPONENT_SPECS["delay-line"].radius, delayRailMm(component) / 2 + 12);
  }
  if (component.type === "block") {
    const [dx, , dz] = blockSize(component);
    return Math.hypot(dx, dz) / 2 + 6;
  }
  if (component.type === "particle") {
    return Math.max(COMPONENT_SPECS.particle.radius, fieldValue(component, "particleRadius") + 5);
  }
  return COMPONENT_SPECS[component.type].radius;
}

/** How far the part reaches above its optical centre, mm. */
export function componentTop(component: BuilderComponent): number {
  if (component.type === "block") return blockSize(component)[1] / 2;
  if (component.type === "periscope") return Math.max(0, periscopeRiseMm(component)) + COMPONENT_SPECS.periscope.top;
  if (component.type === "particle") {
    return Math.max(COMPONENT_SPECS.particle.top, fieldValue(component, "particleRadius") + 4);
  }
  return COMPONENT_SPECS[component.type].top;
}

/** The nearest trap or cavity whose centre is within capture range of (x, z). */
export function findHost(
  components: BuilderComponent[],
  x: number,
  z: number,
): BuilderComponent | undefined {
  let best: BuilderComponent | undefined;
  let bestDistance = HOST_CAPTURE_MM;
  for (const component of components) {
    if (!HOST_TYPES.has(component.type)) continue;
    const distance = Math.hypot(component.position[0] - x, component.position[2] - z);
    if (distance <= bestDistance) {
      best = component;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Keep every hosted particle at its host's centre, and let go of hosts that no
 * longer exist. Run after every edit, so moving a trap carries its particle
 * and deleting it leaves the particle floating where it was.
 */
export function settleHosts(scene: BuilderSceneData): BuilderSceneData {
  let changed = false;
  const components = scene.components.map((component) => {
    if (!component.host) return component;
    const host = componentById(scene.components, component.host);
    if (!host || !HOST_TYPES.has(host.type)) {
      changed = true;
      return { ...component, host: undefined };
    }
    const [x, y, z] = component.position;
    if (x === host.position[0] && y === host.position[1] && z === host.position[2]) {
      return component;
    }
    changed = true;
    return { ...component, position: [...host.position] as Vec3 };
  });
  return changed ? { ...scene, components } : scene;
}

/** Keep a stage and its one mounted optic together without adding optical path. */
export function settleStageMounts(previous: BuilderSceneData | null, scene: BuilderSceneData): BuilderSceneData {
  const stages = new Map(scene.components.filter((part) => part.type === "translation-stage").map((part) => [part.id, part]));
  const occupied = new Set<string>();
  let changed = false;
  const components = scene.components.map((part) => {
    if (!part.mountStage) return part;
    const stage = stages.get(part.mountStage);
    if (!stage || !STAGE_MOUNTABLE_TYPES.has(part.type) || occupied.has(stage.id)) {
      changed = true;
      return { ...part, mountStage: undefined };
    }
    occupied.add(stage.id);
    const oldStage = previous?.components.find((entry) => entry.id === stage.id);
    const oldPart = previous?.components.find((entry) => entry.id === part.id);
    const justAttached = oldPart?.mountStage !== stage.id;
    const stageMoved = oldStage && (oldStage.position[0] !== stage.position[0] || oldStage.position[2] !== stage.position[2]);
    const partMoved = oldPart && (oldPart.position[0] !== part.position[0] || oldPart.position[2] !== part.position[2]);
    // A drag on the optic moves its stage; the stage's own drag moves the optic.
    if (partMoved && !stageMoved && !justAttached) {
      const [x, , z] = part.position;
      stages.set(stage.id, { ...stage, position: [x, 0, z] });
      return part;
    }
    const [x, y, z] = part.position;
    const stageTurned = oldStage && oldStage.orientation.some((value, index) => value !== stage.orientation[index]);
    const partUntouched = oldPart && oldPart.orientation.every((value, index) => value === part.orientation[index]);
    const orientation = stageTurned && partUntouched
      ? compose(compose(stage.orientation, invert(oldStage.orientation)), part.orientation)
      : part.orientation;
    if (x === stage.position[0] && z === stage.position[2] && orientation === part.orientation) return part;
    changed = true;
    return { ...part, position: [stage.position[0], y, stage.position[2]] as Vec3, orientation };
  });
  const synced = components.map((part) => part.type === "translation-stage" ? stages.get(part.id)! : part);
  return changed || synced.some((part, index) => part !== scene.components[index]) ? { ...scene, components: synced } : scene;
}

/** Attach or detach one optic in a single edit. An occupied stage is left alone. */
export function setStageMount(scene: BuilderSceneData, opticId: string, stageId: string | undefined): BuilderSceneData {
  const optic = componentById(scene.components, opticId);
  if (!optic || !STAGE_MOUNTABLE_TYPES.has(optic.type) || optic.mountStage === stageId) return scene;
  if (stageId !== undefined) {
    const stage = componentById(scene.components, stageId);
    if (stage?.type !== "translation-stage") return scene;
    if (scene.components.some((part) => part.id !== opticId && part.mountStage === stageId)) return scene;
  }
  return {
    ...scene,
    components: scene.components.map((part) => part.id === opticId ? { ...part, mountStage: stageId } : part),
  };
}

// ---------------------------------------------------------------------------
// Beam path edits
// ---------------------------------------------------------------------------
//
// Each returns the new path, or the reason the edit isn't allowed, worded to
// finish "Can't remove the lens: …". A beam keeps at least 2 stops, and a
// part may appear more than once but never twice in a row, the same rule as
// drawing.

export type PathEdit = { ok: true; path: string[] } | { ok: false; reason: string };

function repeatsInARow(path: string[]): boolean {
  return path.some((id, index) => index > 0 && path[index - 1] === id);
}

/** A clicked part joins the beam's end, in click order; a part already on it comes back as a revisit. */
export function appendStop(path: string[], id: string): PathEdit {
  if (path[path.length - 1] === id) return { ok: false, reason: "it's already the last stop" };
  return { ok: true, path: [...path, id] };
}

const TWICE_IN_A_ROW = "it would put the same part twice in a row";

export function removeStop(path: string[], index: number): PathEdit {
  if (index < 0 || index >= path.length) return { ok: false, reason: "it isn't on this beam" };
  if (path.length <= 2) return { ok: false, reason: "a beam needs 2 stops" };
  const next = path.filter((_, at) => at !== index);
  return repeatsInARow(next) ? { ok: false, reason: TWICE_IN_A_ROW } : { ok: true, path: next };
}

/** Lift the stop at `from` out and set it back so it sits at index `to` of the new path. */
export function moveStopTo(path: string[], from: number, to: number): PathEdit {
  if (from < 0 || from >= path.length) return { ok: false, reason: "it isn't on this beam" };
  if (to < 0) return { ok: false, reason: "it's already first" };
  if (to >= path.length) return { ok: false, reason: "it's already last" };
  const next = path.filter((_, at) => at !== from);
  next.splice(to, 0, path[from]);
  return repeatsInARow(next) ? { ok: false, reason: TWICE_IN_A_ROW } : { ok: true, path: next };
}

/**
 * A path with the given parts taken out and the gaps closed: a part left
 * twice in a row is kept once. Null when fewer than 2 stops remain.
 */
function pathWithout(path: string[], keep: (id: string) => boolean): string[] | null {
  const next = path.filter(keep).filter((id, index, kept) => index === 0 || kept[index - 1] !== id);
  return next.length >= 2 ? next : null;
}

/** Take a deleted part off every beam; a beam it leaves with one stop is gone. */
export function dropComponentFromBeams(beams: Beam[], id: string): Beam[] {
  const kept = beams.flatMap((beam) => {
    const path = pathWithout(beam.path, (entry) => entry !== id);
    return path ? [{ ...beam, path }] : [];
  });
  return retainBeamBranches(beams, kept);
}

// ---------------------------------------------------------------------------
// Beam list edits
// ---------------------------------------------------------------------------
//
// A setup's Beams are saved in list order. The temporary drawn-mode fallback
// still uses that order to derive mirror angles.

export type BeamListEdit = { ok: true; beams: Beam[] } | { ok: false; reason: string };

/** Lift the beam `id` out of the list and set it back so it sits at index `to` of the new list. */
export function moveBeamTo(beams: Beam[], id: string, to: number): BeamListEdit {
  const from = beams.findIndex((beam) => beam.id === id);
  if (from < 0) return { ok: false, reason: "it isn't in the list" };
  if (to < 0) return { ok: false, reason: "it's already first" };
  if (to >= beams.length) return { ok: false, reason: "it's already last" };
  const next = beams.filter((_, at) => at !== from);
  next.splice(to, 0, beams[from]);
  return { ok: true, beams: next };
}

/** Hide or show one beam; a shown child keeps an explicit override. */
export function setBeamHidden(beams: Beam[], id: string, hidden: boolean): Beam[] {
  return beams.map((beam) => {
    if (beam.id !== id) return beam;
    const next = { ...beam };
    delete next.inheritHidden;
    if (hidden || beam.parentId) next.hidden = hidden;
    else delete next.hidden;
    return next;
  });
}

// ---------------------------------------------------------------------------
// Beam-line snap
// ---------------------------------------------------------------------------

/** How close, mm, a dragged part must come to its beam's straight line to lock onto it. */
export const BEAM_LINE_SNAP_MM = 5;

/** Rounds a length to 0.01 mm, so a float wobble is never saved as a position. */
function roundMm(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Where (x, z) falls on the straight line from `before` to `after`, in the
 * table plane and clamped to the stops, or undefined when they coincide.
 */
function projectOntoBeamLine(
  x: number,
  z: number,
  before: Vec3,
  after: Vec3,
): [number, number] | undefined {
  const dx = after[0] - before[0];
  const dz = after[2] - before[2];
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq === 0) return undefined;
  const t = clamp(((x - before[0]) * dx + (z - before[2]) * dz) / lengthSq, [0, 1]);
  return [before[0] + t * dx, before[2] + t * dz];
}

/**
 * Where a part dragged to (x, z) locks onto the straight line from `before` to
 * `after`, in the table plane, or undefined when it is farther than
 * `threshold` from that segment. The point is snapped to the `step` grid
 * before it is projected and the result rounded to 0.01 mm, so on a beam that
 * runs along a grid axis the part keeps a grid value along the line.
 */
export function snapToBeamLine(
  x: number,
  z: number,
  before: Vec3,
  after: Vec3,
  step = GRID_SIZE_MM,
  threshold = BEAM_LINE_SNAP_MM,
): [number, number] | undefined {
  const nearest = projectOntoBeamLine(x, z, before, after);
  if (!nearest || Math.hypot(x - nearest[0], z - nearest[1]) > threshold) return undefined;
  const locked = projectOntoBeamLine(snapToGrid(x, step), snapToGrid(z, step), before, after);
  return locked && [roundMm(locked[0]), roundMm(locked[1])];
}

/**
 * The beam-line lock for a part being dragged: the stops before and after it
 * in the first beam, in scene order, that has it in the middle (the same rule
 * as mirror angles), and where (x, z) locks onto the line between them.
 */
export function beamLineSnap(
  beams: Beam[],
  components: BuilderComponent[],
  id: string,
  x: number,
  z: number,
  step = GRID_SIZE_MM,
  threshold = BEAM_LINE_SNAP_MM,
): { position: [number, number]; guide: [Vec3, Vec3] } | undefined {
  for (const beam of beams) {
    const index = beam.path.indexOf(id, 1);
    if (index <= 0 || index >= beam.path.length - 1) continue;
    const before = componentById(components, beam.path[index - 1]);
    const after = componentById(components, beam.path[index + 1]);
    if (!before || !after) return undefined;
    const position = snapToBeamLine(x, z, before.position, after.position, step, threshold);
    return position ? { position, guide: [before.position, after.position] } : undefined;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Mirror angles
// ---------------------------------------------------------------------------

/**
 * Where a mirror's angle comes from: its first interior stop (not a beam's
 * first or last) in the first beam, in scene order, that has one.
 */
function mirrorAngleStop(
  beams: Beam[],
  component: BuilderComponent,
): { beam: Beam; index: number } | undefined {
  if (!MIRROR_LIKE.has(component.type)) return undefined;
  for (const beam of beams) {
    const index = beam.path.indexOf(component.id, 1);
    if (index > 0 && index < beam.path.length - 1) return { beam, index };
  }
  return undefined;
}

/**
 * Where a detector or Beam block's angle comes from: the first beam, in scene order, that
 * ends at it. The stop before it is where its light arrives from.
 */
function detectorAngleStop(
  beams: Beam[],
  component: BuilderComponent,
): { beam: Beam; index: number } | undefined {
  if (!AIMED_DETECTORS.has(component.type) && COMPONENT_SPECS[component.type].angle !== "block") return undefined;
  const beam = beams.find((entry) => entry.path.length >= 2 && entry.path.at(-1) === component.id);
  return beam ? { beam, index: beam.path.length - 1 } : undefined;
}

/** Degrees in [0, 360), rounded so a float wobble never reads as an edit. */
function yawDegrees(radians: number): number {
  const degrees = (((radians * 180) / Math.PI) + 360) % 360;
  return (Math.round(degrees * 100) / 100) % 360;
}

function unitXZ(from: Vec3, to: Vec3): [number, number] | undefined {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const length = Math.hypot(dx, dz);
  return length < 1e-9 ? undefined : [dx / length, dz / length];
}

/**
 * The yaw, degrees in [0, 360), that turns a mirror's face to bisect the
 * directions to the stops before and after it, so the beam reflects off it.
 * Heights don't affect the yaw. The face points along the model's local +x,
 * which a yaw θ maps to world (cos θ, 0, −sin θ), so θ = atan2(−n.z, n.x).
 * Undefined when the two directions are (anti)parallel or a neighbour sits
 * on the mirror: there is no one answer, so the last angle stays.
 */
export function bisectingYaw(mirror: Vec3, previous: Vec3, next: Vec3): number | undefined {
  const into = unitXZ(mirror, previous);
  const out = unitXZ(mirror, next);
  if (!into || !out) return undefined;
  const nx = into[0] + out[0];
  const nz = into[1] + out[1];
  if (Math.hypot(nx, nz) < 1e-9) return undefined;
  return yawDegrees(Math.atan2(-nz, nx));
}

/**
 * The yaw, degrees in [0, 360), that turns a detector's face (local −x, which
 * a yaw θ maps to world (−cos θ, 0, sin θ)) toward the stop its light comes
 * from, so θ = atan2(d.z, −d.x). Undefined when the two sit on each other.
 */
export function facingYaw(detector: Vec3, source: Vec3): number | undefined {
  const toward = unitXZ(detector, source);
  return toward ? yawDegrees(Math.atan2(toward[1], -toward[0])) : undefined;
}

/**
 * The yaw, degrees in [0, 360), that turns a periscope's lower mirror (its face,
 * local +x) toward the stop its light comes from, so θ = atan2(−d.z, d.x).
 * Heights don't affect it. Undefined when the two stand on each other.
 */
export function periscopeFacingYaw(periscope: Vec3, source: Vec3): number | undefined {
  const toward = unitXZ(periscope, source);
  return toward ? yawDegrees(Math.atan2(-toward[1], toward[0])) : undefined;
}

/**
 * The turn, degrees in (−180, 180], that sends a periscope's light from its top
 * mirror toward `target` in the table plane: from straight on (local −x, at
 * yaw + 180°) to the target, counter-clockwise from above. The light still
 * leaves level, so a target at another height is missed (see
 * periscopeHeightGapMm). Undefined when the target is straight above or below.
 */
export function periscopeAimTurn(periscope: BuilderComponent, target: Vec3): number | undefined {
  const toward = unitXZ(periscopeTopMirror(periscope), target);
  if (!toward) return undefined;
  const turn = wrapYaw(yawDegrees(Math.atan2(-toward[1], toward[0])) - yawOf(periscope) - 180);
  return Math.round((turn > 180 ? turn - 360 : turn) * 100) / 100;
}

/** How far `target` sits above a periscope's top mirror, mm, negative for below. */
export function periscopeHeightGapMm(periscope: BuilderComponent, target: Vec3): number {
  return Math.round((target[1] - periscopeTopMirror(periscope)[1]) * 100) / 100;
}

/** The turn F steps a periscope to next: straight on, then 90° left, then 90° right. */
export function nextPeriscopeTurn(turnDeg: number): number {
  return turnDeg === 0 ? 90 : turnDeg === 90 ? -90 : 0;
}

/**
 * The yaw, degrees in [0, 360), of a delay line: it stands across the beam
 * line, its rail perpendicular to the way the light travels through its port.
 * Its two fold mirrors sit on the line and send the light down the rail to the
 * mirrors on its carriage and back, so the light leaves along the line it came in on.
 * Its face (local +x) is turned to whichever side of the line is nearer its
 * current yaw, so turning it round by hand puts the rail on the other side.
 * At a bend it is perpendicular to the mean of the two directions, so its face
 * lies along the bisector of the stops, toward them or away.
 * Undefined when the light doubles straight back or both neighbours sit on it.
 */
export function delayLineYaw(port: Vec3, previous: Vec3, next: Vec3, current: number): number | undefined {
  const arriving = unitXZ(previous, port);
  const leaving = unitXZ(port, next);
  if (!arriving && !leaving) return undefined;
  const dx = (arriving?.[0] ?? 0) + (leaving?.[0] ?? 0);
  const dz = (arriving?.[1] ?? 0) + (leaving?.[1] ?? 0);
  if (Math.hypot(dx, dz) < 1e-9) return undefined;
  // the face (cos θ, −sin θ) is perpendicular to (dx, dz): θ = atan2(dx, dz), or that turned 180°
  const yaw = yawDegrees(Math.atan2(dx, dz));
  const away = Math.abs(((current - yaw + 540) % 360) - 180);
  return away > 90 ? (yaw + 180) % 360 : yaw;
}

/** A part's derived yaw, or undefined when it is turned by hand. */
function derivedYaw(scene: BuilderSceneData, component: BuilderComponent): number | undefined {
  const at = (stop: { beam: Beam; index: number }, offset: number) =>
    componentById(scene.components, stop.beam.path[stop.index + offset]);
  const mirror = mirrorAngleStop(scene.beams, component);
  if (mirror) {
    const previous = at(mirror, -1);
    const next = at(mirror, 1);
    if (!previous || !next) return undefined;
    if (component.type === "delay-line") {
      return delayLineYaw(component.position, previous.position, next.position, yawOf(component));
    }
    return bisectingYaw(component.position, previous.position, next.position);
  }
  const detector = detectorAngleStop(scene.beams, component);
  const source = detector && at(detector, -1);
  return source ? facingYaw(component.position, source.position) : undefined;
}

/**
 * Turn every mirror in the middle of a beam to its bisecting yaw, and every
 * detector that ends a beam to face the stop before it. Only the migration of
 * Setups older than version 19 runs this: they stored the drawn angle, before
 * traced light and aims (#397).
 */
export function settleAngles(scene: BuilderSceneData): BuilderSceneData {
  let changed = false;
  const components = scene.components.map((component) => {
    const yaw = derivedYaw(scene, component);
    if (yaw === undefined) return component;
    const { pitchDeg, rollDeg } = toYawPitchRollDeg(component.orientation);
    if (yaw === yawOf(component) && pitchDeg === 0 && rollDeg === 0) return component;
    changed = true;
    return { ...component, orientation: fromYawDeg(yaw) };
  });
  return changed ? { ...scene, components } : scene;
}

// ---------------------------------------------------------------------------
// Connections
// ---------------------------------------------------------------------------
//
// A fibre or cable is not a beam: no path length counts it, and no mirror or
// detector takes its angle from it. Its delay comes from the length the author
// types, never from the route drawn on the table.

/** A silica fibre's group index. */
export const DEFAULT_FIBER_INDEX = 1.468;
/** Solid-polyethylene coax, such as RG-58. */
export const DEFAULT_VELOCITY_FACTOR = 0.66;
/** m: from a patch cord to a fibre delay spool */
export const CONNECTION_LENGTH_RANGE_M: [number, number] = [0, 100_000];

export type ConnectionSpec = {
  label: string;
  color: string;
  /** drawn tube radius, mm */
  radius: number;
  /** what slows the signal down: a fibre's refractive index, a cable's velocity factor */
  index: {
    key: "refractiveIndex" | "velocityFactor";
    label: string;
    fallback: number;
    range: [number, number];
    step: number;
    /** how many times longer than light in vacuum the signal takes over the same length */
    slowdown: (value: number) => number;
  };
  /** at a part that draws its own fibre stub (a collimator, a photodiode), it leaves from that stub's connector */
  usesFiberStub: boolean;
};

export const CONNECTION_KINDS: Record<ConnectionKind, ConnectionSpec> = {
  fiber: {
    label: "Fibre",
    color: "#eab308",
    radius: 1.6,
    index: {
      key: "refractiveIndex",
      label: "Refractive index",
      fallback: DEFAULT_FIBER_INDEX,
      range: [1, 3],
      step: 0.001,
      slowdown: (index) => index,
    },
    usesFiberStub: true,
  },
  cable: {
    label: "Cable",
    color: "#64748b",
    radius: 2.4,
    index: {
      key: "velocityFactor",
      label: "Velocity factor",
      fallback: DEFAULT_VELOCITY_FACTOR,
      range: [0.1, 1],
      step: 0.01,
      slowdown: (factor) => 1 / factor,
    },
    usesFiberStub: false,
  },
};

export const CONNECTION_KIND_IDS = Object.keys(CONNECTION_KINDS) as ConnectionKind[];

/** The connection's refractive index (fibre) or velocity factor (cable). */
export function connectionIndex(connection: Connection): number {
  const { index } = CONNECTION_KINDS[connection.kind];
  return connection[index.key] ?? index.fallback;
}

/** The signal's delay along the connection, ps; undefined while its length is unknown. */
export function connectionDelayPs(connection: Connection): number | undefined {
  if (connection.lengthM === undefined) return undefined;
  const { index } = CONNECTION_KINDS[connection.kind];
  return lengthToPicoseconds(connection.lengthM * 1000) * index.slowdown(connectionIndex(connection));
}

/**
 * The edit that turns a connection into the other kind. The old kind's index
 * goes, and a colour still at the old kind's default follows the kind; one
 * picked by hand stays.
 */
export function switchConnectionKind(connection: Connection, kind: ConnectionKind): Partial<Omit<Connection, "id">> {
  if (kind === connection.kind) return {};
  return {
    kind,
    refractiveIndex: undefined,
    velocityFactor: undefined,
    ...(connection.color === CONNECTION_KINDS[connection.kind].color ? { color: CONNECTION_KINDS[kind].color } : {}),
  };
}

/** A deleted part takes its connections with it. */
export function dropComponentFromConnections(connections: Connection[], id: string): Connection[] {
  return connections.filter((connection) => connection.from !== id && connection.to !== id);
}

// ---------------------------------------------------------------------------
// Frame outlines
// ---------------------------------------------------------------------------
//
// A frame is its corners. These are pure so that drawing and reshaping can
// test an outline live by the same rules the parser holds a file to.

/** The box around an outline: its back-left and front-right, and its overall width and depth, mm. */
export type CornerBounds = { minX: number; minZ: number; maxX: number; maxZ: number; width: number; depth: number };

export function cornerBounds(corners: Corner[]): CornerBounds {
  if (corners.length === 0) return { minX: 0, minZ: 0, maxX: 0, maxZ: 0, width: 0, depth: 0 };
  const xs = corners.map(([x]) => x);
  const zs = corners.map(([, z]) => z);
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  return { minX, minZ, maxX, maxZ, width: maxX - minX, depth: maxZ - minZ };
}

/**
 * A rectangle from its back-left corner, in standard form. Its width and
 * depth are held to FRAME_SIZE_RANGE_MM, and it is slid, not squeezed, to
 * stay on the table.
 */
export function rectangleCorners([x, z]: Corner, width: number, depth: number): Corner[] {
  const across = clamp(width, FRAME_SIZE_RANGE_MM);
  const down = clamp(depth, FRAME_SIZE_RANGE_MM);
  const left = clamp(x, [-TABLE_GUARD_MM, TABLE_GUARD_MM - across]);
  const back = clamp(z, [-TABLE_GUARD_MM, TABLE_GUARD_MM - down]);
  return [
    [left, back],
    [left + across, back],
    [left + across, back + down],
    [left, back + down],
  ];
}

/**
 * An outline in standard form: repeated corners and corners in the middle of
 * a straight side dropped, running clockwise as seen in the top-down view (+x
 * right, +z down the screen), from the back-most, then left-most corner. The
 * same outline gives the same list whichever corner it started at and
 * whichever way it ran. A side that doubles back on itself is kept, for
 * `isValidOutline` to refuse.
 */
export function normaliseCorners(corners: Corner[]): Corner[] {
  const ring = corners.map(([x, z]): Corner => [x, z]);
  // dropping one corner can leave its neighbour in the middle of a side, so go round until nothing changes
  for (let at = 0; ring.length > 2 && at < ring.length; ) {
    const [px, pz] = ring[(at + ring.length - 1) % ring.length];
    const [x, z] = ring[at];
    const [nx, nz] = ring[(at + 1) % ring.length];
    const repeated = x === px && z === pz;
    const ahead = (x - px) * (nz - z) - (z - pz) * (nx - x) === 0 && (x - px) * (nx - x) + (z - pz) * (nz - z) > 0;
    if (repeated || ahead) {
      ring.splice(at, 1);
      at = 0;
    } else {
      at += 1;
    }
  }
  // with +z down the screen, a positive shoelace sum runs clockwise
  const turn = ring.reduce((sum, [x, z], at) => {
    const [nx, nz] = ring[(at + 1) % ring.length];
    return sum + x * nz - nx * z;
  }, 0);
  if (turn < 0) ring.reverse();
  let first = 0;
  ring.forEach(([x, z], at) => {
    const [fx, fz] = ring[first];
    if (z < fz || (z === fz && x < fx)) first = at;
  });
  return [...ring.slice(first), ...ring.slice(0, first)];
}

/**
 * Why corners can't be a frame's outline, or null when they can. `closed`
 * reads them as a loop in the order given, as a saved frame is; open, they
 * are a path from the first corner to the last, as an outline being drawn is.
 * Every side must run along x or z and be at least FRAME_SIZE_RANGE_MM[0]
 * long, the whole at most FRAME_SIZE_RANGE_MM[1] wide and deep, and no side
 * may cross, touch or double back along another. A loop needs 4 corners.
 * Each reason finishes a sentence such as "Can't close the outline: …".
 */
export function outlineProblem(corners: Corner[], closed: boolean): string | null {
  const count = corners.length;
  if (closed && count < 4) return "an outline needs at least 4 corners";
  if (!corners.every(([x, z]) => Number.isFinite(x) && Number.isFinite(z))) return "a corner isn't two numbers";
  const [shortest, largest] = FRAME_SIZE_RANGE_MM;
  const { width, depth } = cornerBounds(corners);
  if (width > largest || depth > largest) return `the frame would be over ${largest} mm across`;

  const sides = (closed ? corners : corners.slice(0, -1)).map((from, at): [Corner, Corner] => [
    from,
    corners[(at + 1) % count],
  ]);
  for (const [[x0, z0], [x1, z1]] of sides) {
    if (x0 !== x1 && z0 !== z1) return "a side would be slanted";
    if (Math.abs(x1 - x0) + Math.abs(z1 - z0) < shortest) return `a side would be under ${shortest} mm`;
  }
  const folds = "a side would cross, touch or run back along another";
  for (let i = 0; i < sides.length; i += 1) {
    for (let j = i + 1; j < sides.length; j += 1) {
      const [[ax0, az0], [ax1, az1]] = sides[i];
      const [[bx0, bz0], [bx1, bz1]] = sides[j];
      if (j === i + 1 || (closed && i === 0 && j === sides.length - 1)) {
        // neighbours share a corner; they only go wrong by running back along each other
        if ((ax1 - ax0) * (bx1 - bx0) + (az1 - az0) * (bz1 - bz0) < 0) return folds;
        continue;
      }
      // two sides along the axes meet exactly when their boxes overlap
      const meetX = Math.max(Math.min(ax0, ax1), Math.min(bx0, bx1)) <= Math.min(Math.max(ax0, ax1), Math.max(bx0, bx1));
      const meetZ = Math.max(Math.min(az0, az1), Math.min(bz0, bz1)) <= Math.min(Math.max(az0, az1), Math.max(bz0, bz1));
      if (meetX && meetZ) return folds;
    }
  }
  return null;
}

/**
 * Whether corners make an outline a frame can have, read as a closed loop in
 * the order given: at least 4 corners, every side along x or z and at least
 * FRAME_SIZE_RANGE_MM[0] long, at most FRAME_SIZE_RANGE_MM[1] wide and deep
 * overall, and no side crossing, touching or doubling back along another.
 */
export function isValidOutline(corners: Corner[]): boolean {
  return outlineProblem(corners, true) === null;
}

/** Every corner moved by (dx, dz), held back so the whole outline stays on the table. */
export function translateCorners(corners: Corner[], dx: number, dz: number): Corner[] {
  const { minX, minZ, maxX, maxZ } = cornerBounds(corners);
  const stepX = clamp(dx, [-TABLE_GUARD_MM - minX, TABLE_GUARD_MM - maxX]);
  const stepZ = clamp(dz, [-TABLE_GUARD_MM - minZ, TABLE_GUARD_MM - maxZ]);
  return corners.map(([x, z]) => [x + stepX, z + stepZ]);
}

/** A plain rectangle, which keeps an editable width and depth; any other shape shows its overall size. */
export function isRectangle(corners: Corner[]): boolean {
  return corners.length === 4 && isValidOutline(corners);
}

// ---------------------------------------------------------------------------
// Serialisation
// ---------------------------------------------------------------------------

const KNOWN_TYPES = new Set<string>(Object.keys(COMPONENT_SPECS));

/**
 * Kinds that came in after version 1, and the version each came in. A file
 * from before it keeps none: a version-18 `periscope` was the old part, which
 * legacy-periscope.ts has turned into a Mirror by now (ADR 0003).
 */
const KIND_SINCE: Partial<Record<ComponentType, number>> = { periscope: 27, monitor: 28 };

/** The setup version a kind came in; a file from before it has none. */
export function kindSince(type: ComponentType): number {
  return KIND_SINCE[type] ?? 1;
}

/** Types from older scenes, and what they load as now. */
const LEGACY_TYPES: Record<string, ComponentType> = {
  beamsplitter: "beam-splitter",
  "pbs-cube": "beam-splitter",
};

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function isVec3(value: unknown): value is Vec3 {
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

/**
 * A version-1 scene predates per-component height (its Y was always 0), so
 * every component in it loads at the default height.
 */
function parseComponent(value: unknown, version: number): BuilderComponent | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.type !== "string") return null;
  const type = LEGACY_TYPES[raw.type] ?? raw.type;
  if (!KNOWN_TYPES.has(type)) return null;
  if (version < kindSince(type as ComponentType)) return null;
  if (!isVec3(raw.position)) return null;
  const [x, z] = clampToTable(raw.position[0], raw.position[2]);
  const symbol = version >= 14 && type === "block" && BLOCK_SYMBOLS.includes(raw.symbol as BlockSymbol)
    ? raw.symbol as BlockSymbol : undefined;
  const symbolHeight = symbol === "scope" ? SCOPE_BLOCK_SIZE_MM[1] / 2 : SYMBOL_BLOCK_SIZE_MM[1] / 2;

  const component: BuilderComponent = {
    id: raw.id,
    type: type as ComponentType,
    position: [
      x,
      version >= 2 ? Math.max(clampHeight(type as ComponentType, raw.position[1]), symbol && raw.size === undefined ? symbolHeight : 0) : defaultHeight(type as ComponentType),
      z,
    ],
    orientation: Array.isArray(raw.orientation) && raw.orientation.length === 4 && raw.orientation.every((value) => typeof value === "number" && Number.isFinite(value)) && raw.orientation.some((value) => value !== 0)
      ? canonical(raw.orientation as Quat)
      : fromYawDeg(finiteNumber(version < 17 ? raw.rotation : raw.yaw) ?? finiteNumber(raw.yaw) ?? 0),
    color: cssColor(raw.color, undefined),
    label: labelText(raw.label),
  };
  // in the kind's own order, which is the order a saved file keeps them in
  for (const field of COMPONENT_SPECS[type as ComponentType].fields) {
    const { since }: FieldSpec<KindField> = COMPONENT_FIELDS[field];
    if ((since === undefined || version >= since) && !(field === "lightColor" && type === "laser-source" && version < 21)) Object.assign(component, readField(field, raw));
  }
  return component;
}

function parseBeam(value: unknown, validIds: Set<string>, version: number): Beam | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string") return null;
  if (!Array.isArray(raw.path)) return null;

  // a stop naming a missing part is dropped like a deleted part; only a path
  // the editor could never have saved changes, so saved setups open as they were
  const path = pathWithout(
    raw.path.filter((entry): entry is string => typeof entry === "string"),
    (entry) => validIds.has(entry),
  );
  if (!path) return null;

  return {
    id: raw.id,
    path,
    color: cssColor(raw.color, BEAM_COLORS[0]),
    label: labelText(raw.label),
    ...(version >= 20 && typeof raw.parentId === "string" ? { parentId: raw.parentId } : {}),
    ...(version >= 20 && raw.inheritColor === true ? { inheritColor: true } : {}),
    ...(version >= 20 && raw.inheritLabel === true ? { inheritLabel: true } : {}),
    ...(version >= 20 && raw.inheritHidden === true ? { inheritHidden: true } : {}),
    ...(finiteNumber(raw.width) !== undefined
      ? { width: clamp(finiteNumber(raw.width)!, BEAM_WIDTH_RANGE_MM) }
      : {}),
    ...(finiteNumber(raw.opacity) !== undefined
      ? { opacity: clamp(finiteNumber(raw.opacity)!, BEAM_OPACITY_RANGE) }
      : {}),
    ...(raw.arrows === false ? { arrows: false } : {}),
    ...(raw.hidden === true || version >= 20 && raw.hidden === false ? { hidden: raw.hidden as boolean } : {}),
  };
}

/**
 * A frame's outline from a saved one. Corners are held to the table and put
 * in standard form. An outline no frame can have (a slanted side, a crossing,
 * too few corners, a side under 10 mm, too large, or an entry that isn't two
 * numbers) becomes the rectangle around its usable corners.
 *
 * With no usable corners at all, the frame is read in the form saved before
 * version 7, a centre and a size, which hand-written files may still use:
 * what is missing gets the default, so a frame with only an id is a 600 × 450
 * rectangle centred on the table's origin.
 */
function parseFrameCorners(raw: Record<string, unknown>): Corner[] {
  const listed: unknown[] = Array.isArray(raw.corners) ? raw.corners : [];
  const usable = listed.flatMap((entry): Corner[] => {
    if (!Array.isArray(entry) || entry.length !== 2) return [];
    const [x, z] = entry.map(finiteNumber);
    return x === undefined || z === undefined ? [] : [clampToTable(x, z)];
  });
  if (usable.length === 0) {
    const at = Array.isArray(raw.position) ? raw.position : [];
    const [x, z] = clampToTable(finiteNumber(at[0]) ?? 0, finiteNumber(at[1]) ?? 0);
    const width = clamp(finiteNumber(raw.width) ?? DEFAULT_FRAME_SIZE_MM[0], FRAME_SIZE_RANGE_MM);
    const depth = clamp(finiteNumber(raw.depth) ?? DEFAULT_FRAME_SIZE_MM[1], FRAME_SIZE_RANGE_MM);
    return rectangleCorners([x - width / 2, z - depth / 2], width, depth);
  }
  const outline = normaliseCorners(usable);
  if (usable.length === listed.length && isValidOutline(outline)) return outline;
  const { minX, minZ, width, depth } = cornerBounds(usable);
  return rectangleCorners([minX, minZ], width, depth);
}

/**
 * A frame needs only an id; a bad outline is kept as a rectangle, and the rest
 * that is missing gets the default. Frames from before version 6 had no fill
 * switch and open filled; those from before version 7 were saved as a centre
 * and a size, and open as that rectangle's corners.
 */
function parseFrame(value: unknown, version: number): Frame | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string") return null;
  return {
    id: raw.id,
    corners: parseFrameCorners(raw),
    color: cssColor(raw.color, FRAME_COLORS[0]),
    ...(labelText(raw.label) !== undefined ? { label: labelText(raw.label) } : {}),
    ...(raw.hidden === true ? { hidden: true } : {}),
    ...(version >= 6 && raw.fill === false ? { fill: false } : {}),
    ...parseFillOpacity(raw.fillOpacity, version),
  };
}

/** A frame's fill opacity, from version 9 on, kept only when it isn't the default. */
function parseFillOpacity(raw: unknown, version: number): Pick<Frame, "fillOpacity"> {
  const opacity = version >= 9 ? finiteNumber(raw) : undefined;
  if (opacity === undefined) return {};
  const held = clamp(opacity, FRAME_FILL_OPACITY_RANGE);
  return held === FRAME_FILL_OPACITY ? {} : { fillOpacity: held };
}

export type FrameListEdit = { ok: true; frames: Frame[] } | { ok: false; reason: string };

/** Lift the frame `id` out of the list and set it back so it sits at index `to`, as a beam moves in its list. */
export function moveFrameTo(frames: Frame[], id: string, to: number): FrameListEdit {
  const from = frames.findIndex((frame) => frame.id === id);
  if (from < 0) return { ok: false, reason: "it isn't in the list" };
  if (to < 0) return { ok: false, reason: "it's already first" };
  if (to >= frames.length) return { ok: false, reason: "it's already last" };
  const next = frames.filter((_, at) => at !== from);
  next.splice(to, 0, frames[from]);
  return { ok: true, frames: next };
}

/** Hide or show one frame. Stored only when hidden, like a beam's flag. */
export function setFrameHidden(frames: Frame[], id: string, hidden: boolean): Frame[] {
  return frames.map((frame) => {
    if (frame.id !== id) return frame;
    const next = { ...frame };
    if (hidden) next.hidden = true;
    else delete next.hidden;
    return next;
  });
}

/** What a frame is called in the list and the inspector: its label, else its overall size. */
export function frameDisplayName(frame: Frame): string {
  const label = frame.label?.trim();
  const { width, depth } = cornerBounds(frame.corners);
  return label || `Frame ${Math.round(width)} × ${Math.round(depth)} mm`;
}

const KNOWN_CONNECTION_KINDS = new Set<string>(CONNECTION_KIND_IDS);

function parseConnection(value: unknown, validIds: Set<string>): Connection | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.kind !== "string") return null;
  if (!KNOWN_CONNECTION_KINDS.has(raw.kind)) return null;
  const { from, to } = raw;
  if (typeof from !== "string" || typeof to !== "string") return null;
  if (from === to || !validIds.has(from) || !validIds.has(to)) return null;

  const kind = raw.kind as ConnectionKind;
  const spec = CONNECTION_KINDS[kind];
  const length = finiteNumber(raw.lengthM);
  const offset = Array.isArray(raw.routeOffsetMm) && raw.routeOffsetMm.length === 2
    ? raw.routeOffsetMm.map(finiteNumber) : [];
  const routeOffsetMm = offset[0] !== undefined && offset[1] !== undefined
    ? clampToTable(offset[0], offset[1]) : undefined;
  // only the kind's own index is read: a cable has no refractive index
  const index = finiteNumber(raw[spec.index.key]);
  return {
    id: raw.id,
    kind,
    from,
    to,
    color: cssColor(raw.color, spec.color),
    ...(labelText(raw.label) !== undefined ? { label: labelText(raw.label) } : {}),
    ...(routeOffsetMm ? { routeOffsetMm } : {}),
    ...(length !== undefined ? { lengthM: clamp(length, CONNECTION_LENGTH_RANGE_M) } : {}),
    ...(index !== undefined ? { [spec.index.key]: clamp(index, spec.index.range) } : {}),
  };
}

/** A colour a setup file may give: hex, rgb()/hsl() of plain numbers, or a CSS colour name. */
const CSS_COLOR = /^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?)\(\s*[-+\d.%\s,/deg]+\)|[a-z]{3,24})$/i;

/**
 * A file's colour, if it is one: anything else (a `url(…)`, an `image-set`)
 * would reach inline styles and could make the page fetch from elsewhere.
 */
function cssColor<T extends string | undefined>(raw: unknown, fallback: T): string | T {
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

/**
 * Accepts anything (a dropped file, a localStorage blob) and returns a scene
 * or null. Unknown component types and dangling beam references are dropped
 * rather than throwing — a partially readable setup beats an error dialog.
 * Setups from before version 3 have no connections and open with none;
 * those from before version 4 have no hidden beams and open with every beam shown;
 * those from before version 5 have no frames and open with none;
 * those from before version 6 open with every frame filled;
 * those from before version 7 saved each frame as a centre and a size, and
 * open with that rectangle's corners;
 * those from before version 9 open with every frame's fill at the faint default;
 * those from before version 10 saved a part with a port by its body's centre,
 * and open with it moved to its port, exactly where it was;
 * those from before version 11 open with labels at their standard size;
 * those from before version 12 have no groups and open with none;
 * those from before version 13 open with every sample on its stage;
 * those from before version 15 have no standalone translation stages or mounts;
 * those from before version 16 draw every standalone stage with XY axes.
 * Version 25 adds optional route offsets; missing offsets retain the automatic route.
 * Version 26 adds a laser's beam waist, wavelength, M² and waist position; older lasers
 * open with the defaults, a 0.5 mm waist at the output face at 780 nm.
 * Version 27 adds the one-part periscope, with its rise and turn; older files have none.
 * Version 28 adds the Monitor, which has no fields of its own; older files have none.
 * Version 29 adds a laser's `on` and `powerMw`; older lasers open on, with no power set.
 * Version 30 adds the Setup's `beamSize`; older files draw traced light at the default, ×4.
 */
const upgradedScenes = new WeakSet<BuilderSceneData>();

export function wasUpgraded(scene: BuilderSceneData): boolean {
  return upgradedScenes.has(scene);
}

export function carryUpgrade(source: BuilderSceneData, next: BuilderSceneData): BuilderSceneData {
  if (wasUpgraded(source)) upgradedScenes.add(next);
  return next;
}

export function parseScene(value: unknown): BuilderSceneData | null {
  if (!value || typeof value !== "object") return null;
  const schema = migrateSceneSchema(value as Record<string, unknown>);
  if (!schema.ok) return null;
  const raw = schema.scene;
  if (!Array.isArray(raw.components)) return null;

  const version = finiteNumber(raw.version) ?? 1;
  const legacy = version < 19 ? migrateLegacyPeriscopes(raw) : { setup: raw, aims: new Map<string, string>() };
  const components = (legacy.setup.components as unknown[])
    .map((component) => parseComponent(component, version))
    .filter((component): component is BuilderComponent => component !== null);

  const ids = new Set(components.map((component) => component.id));
  const beamStopIds = new Set(components.filter((part) => part.type !== "translation-stage").map((part) => part.id));
  const parsedBeams = Array.isArray(raw.beams)
    ? raw.beams
        .map((beam) => parseBeam(beam, beamStopIds, version))
        .filter((beam): beam is Beam => beam !== null)
    : [];
  const beams = version < 20 ? migrateBeamBranches(parsedBeams) : validBeamParents(parsedBeams);
  const connections = Array.isArray(raw.connections)
    ? raw.connections
        .map((connection) => parseConnection(connection, ids))
        .filter((connection): connection is Connection => connection !== null)
    : [];

  const frames = Array.isArray(raw.frames)
    ? raw.frames.map((frame) => parseFrame(frame, version)).filter((frame): frame is Frame => frame !== null)
    : [];

  const memberIds = new Set([...ids, ...frames.map((frame) => frame.id)]);
  const groups = Array.isArray(legacy.setup.groups)
    ? legacy.setup.groups
        .map((group) => parseGroup(group, memberIds))
        .filter((group): group is Group => group !== null)
        .slice(0, GROUP_LIMIT)
    : [];

  const labelScale = parseLabelScale(raw.labelScale);
  const beamSize = version >= 30 ? parseBeamSize(raw.beamSize) : undefined;

  const scene = settleStageMounts(null, settleHosts({
      version: SCENE_VERSION,
      components,
      beams,
      connections,
      frames,
      groups,
      ...(labelScale !== undefined ? { labelScale } : {}),
      ...(beamSize !== undefined ? { beamSize } : {}),
    }));
  if (version >= 19) return scene;
  if (version === 18) {
    const migrated = applyAims(scene, legacy.aims);
    upgradedScenes.add(migrated);
    return migrated;
  }
  const angled = settleAngles(scene);
  const moved = version < 10 ? settleAngles(movedToPorts(angled)) : angled;
  const migrated = applyAims(migrateAims(moved), legacy.aims);
  upgradedScenes.add(migrated);
  return migrated;
}

function migrateAims(scene: BuilderSceneData): BuilderSceneData {
  const aims = new Map<string, string>();
  const kinds = new Map(scene.components.map((component) => [component.id, component.type]));
  for (const beam of scene.beams) {
    for (let index = 0; index < beam.path.length - 1; index++) {
      const id = beam.path[index];
      if ((kinds.get(id) === "mirror-mount" || kinds.get(id) === "beam-splitter") && !aims.has(id)) {
        aims.set(id, beam.path[index + 1]);
      }
    }
  }
  if (aims.size === 0) return scene;
  return { ...scene, components: scene.components.map((component) => {
    const aim = aims.get(component.id);
    if (!aim) return component;
    const { mountStage, ...beforeMount } = component;
    return mountStage === undefined ? { ...component, aim } : { ...beforeMount, aim, mountStage };
  }) };
}

function applyAims(scene: BuilderSceneData, aims: Map<string, string>): BuilderSceneData {
  if (aims.size === 0) return scene;
  return { ...scene, components: scene.components.map((component) => aims.has(component.id)
    ? { ...component, aim: aims.get(component.id) }
    : component) };
}

/**
 * A group, its members kept to the ids of parts and frames in the setup, each
 * once; a group left with no members still opens.
 */
function parseGroup(value: unknown, memberIds: Set<string>): Group | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string") return null;
  const members = Array.isArray(raw.members)
    ? [...new Set(raw.members.filter((id): id is string => typeof id === "string" && memberIds.has(id)))]
    : [];
  return {
    id: raw.id,
    name: labelText(raw.name)?.trim() || "Group",
    color: cssColor(raw.color, BEAM_COLORS[0]),
    ...(raw.hidden === true ? { hidden: true } : {}),
    ...(raw.faded === true && raw.hidden !== true ? { faded: true } : {}),
    members,
  };
}

/** A label scale held to LABEL_SCALE_RANGE; undefined for a missing one or the standard size, 1. */
export function parseLabelScale(raw: unknown): number | undefined {
  const value = finiteNumber(raw);
  if (value === undefined) return undefined;
  const held = clamp(value, LABEL_SCALE_RANGE);
  return held === 1 ? undefined : held;
}

/** A Beam size held to BEAM_SIZE_RANGE; undefined for a missing one or the default. */
export function parseBeamSize(raw: unknown): number | undefined {
  const value = finiteNumber(raw);
  if (value === undefined) return undefined;
  const held = clamp(value, BEAM_SIZE_RANGE);
  return held === DEFAULT_BEAM_SIZE ? undefined : held;
}

/**
 * Before version 10 a part with a port was saved by its body's centre. Once
 * its angle is settled (a detector turned to its light, as it was drawn),
 * each moves to its port, so it opens exactly where it was; the angles then
 * settle again, unchanged, as a port lies on the line its part is turned along.
 */
function movedToPorts(scene: BuilderSceneData): BuilderSceneData {
  const components = scene.components.map((component) => {
    const [dx, dy, dz] = portShift(component);
    if (dx === 0 && dy === 0 && dz === 0) return component;
    const [x, y, z] = component.position;
    const [px, pz] = clampToTable(x + dx, z + dz);
    return { ...component, position: [px, y + dy, pz] as Vec3 };
  });
  return { ...scene, components };
}

/** A setup as its file's text; `minified` drops the indentation, as a share link does. */
export function serializeScene(scene: BuilderSceneData, { minified = false } = {}): string {
  const components = scene.components.map((component) => ({ ...component, orientation: canonical(component.orientation) }));
  const file: BuilderSceneFile = { ...scene, version: SCENE_VERSION, components, schemaVersion: CURRENT_SCHEMA_VERSION };
  return JSON.stringify(file, null, minified ? undefined : 2);
}

export const EMPTY_SCENE: BuilderSceneData = {
  version: SCENE_VERSION,
  components: [],
  beams: [],
  connections: [],
  frames: [],
  groups: [],
};

// A two-branch layout so the table isn't blank on first load. Saved paths
// give traced branches their colours.
/** Stand hand-written components at their default height. */
function atDefaultHeight(components: BuilderComponent[]): BuilderComponent[] {
  return components.map((component) => ({
    ...component,
    position: [component.position[0], defaultHeight(component.type), component.position[2]],
  }));
}

export const DEFAULT_SCENE: BuilderSceneData = {
  version: SCENE_VERSION,
  components: atDefaultHeight([
    // a laser, spectrometer and photodiode are placed by their ports; the
    // straight route runs from the laser's opening to the spectrometer's.
    { id: "laser-pump", type: "laser-source", position: [-300, 0, -150], orientation: fromYawDeg(0) },
    { id: "waveplate-1", type: "waveplate", position: [-250, 0, -150], orientation: fromYawDeg(0) },
    { id: "pbs-1", type: "beam-splitter", position: [-150, 0, -150], orientation: fromYawDeg(0), aim: "mirror-ref" },
    { id: "lens-1", type: "lens", position: [-25, 0, -150], orientation: fromYawDeg(0), lensShape: "plano-convex", focalLength: 100 },
    { id: "sample-1", type: "sample", position: [100, 0, -150], orientation: fromYawDeg(0) },
    { id: "filter-1", type: "filter", position: [200, 0, -150], orientation: fromYawDeg(0) },
    { id: "spectrometer-1", type: "spectrometer", position: [275, 0, -150], orientation: fromYawDeg(0) },
    { id: "mirror-ref", type: "mirror-mount", position: [-150, 0, 100], orientation: fromYawDeg(45), color: "#dc2626", aim: "pd-ref" },
    { id: "pd-ref", type: "photodiode", position: [150, 0, 100], orientation: fromYawDeg(0) },
  ]),
  beams: [],
  connections: [],
  frames: [],
  groups: [],
};
