// The setup's data model: components, beams, connections, frames and groups. See BUILDER.md.
// types.ts re-exports this module with the rest of the model.

import { toYawPitchRollDeg, fromYawPitchRollDeg, type Quat } from "./quaternion.ts";
import { BLOCK_SIZE_MM, DEFAULT_DOUBLED_COLOR, LASER_LIGHT_COLORS, wrapYaw } from "./builder-constants.ts";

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
  | "d-mirror"
  | "dichroic-mirror"
  | "beam-splitter"
  | "lens"
  | "waveplate"
  | "quarter-waveplate"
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
  | "nonlinear-crystal"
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

export function laserLightColor(component: BuilderComponent): string {
  return component.lightColor ?? LASER_LIGHT_COLORS[0];
}

/** The colour of the light a laser or nonlinear crystal gives off, by the id a trace segment names in `lightFromId`. */
export function lightColorOf(components: BuilderComponent[], id: string): string {
  const source = components.find((component) => component.id === id);
  if (source?.type === "nonlinear-crystal") return source.doubledColor ?? DEFAULT_DOUBLED_COLOR;
  return source ? laserLightColor(source) : LASER_LIGHT_COLORS[0];
}

export function nextLaserLightColor(components: BuilderComponent[]): string {
  const lasers = components.filter((component) => component.type === "laser-source");
  const used = new Set(lasers.map((component) => laserLightColor(component).toLowerCase()));
  return LASER_LIGHT_COLORS.find((color) => !used.has(color)) ?? LASER_LIGHT_COLORS[lasers.length % LASER_LIGHT_COLORS.length];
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
  /** mirror, D mirror, dichroic mirror, Beam cube or periscope: the Component this one sends its reflected light toward */
  aim?: string;
  /** mirror, D mirror, dichroic mirror or Beam cube: which side an unaimed 45° reflection takes */
  fold?: 1 | -1;
  /** D mirror: which side its straight edge is on, seen facing the glass: 1 is left (local +z), -1 right */
  edgeSide?: 1 | -1;
  /** mirror, D mirror, dichroic mirror, Beam cube or periscope: its orientation was turned by hand */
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
  /** dichroic mirror: the wavelength where it turns from passing light to reflecting it, nm */
  dichroicCutoffNm?: number;
  /** dichroic mirror: which side of the cutoff passes; the other side reflects */
  dichroicPasses?: "longer" | "shorter";
  /** nonlinear crystal: the share of light polarized along its axis that leaves at half the wavelength */
  doublingEfficiency?: number;
  /** nonlinear crystal: the colour its doubled light is drawn in */
  doubledColor?: string;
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
  /** 2 for a branch of frequency-doubled light, 4 for light doubled twice; missing for the laser's own light */
  harmonic?: number;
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

export const SCENE_VERSION = 40 as const;

/** Where a slide looks from. */
export type SlideView = {
  positionMm: Vec3;
  targetMm: Vec3;
  /** width over height of the screen it was framed on, so another shape of screen can show the same parts */
  aspect: number;
};

export type SlideText = {
  id: string;
  text: string;
  /**
   * Where it sits in the room its box leaves on the slide, 0 to 1: 0 is against the left (or top)
   * margin and 1 against the right (or bottom), so it stays on the slide whatever the screen.
   */
  x: number;
  y: number;
  /** how far into the setup it stands: 0 at its front, 1 behind all of it; missing when it is in front of everything */
  depth?: number;
  /** degrees clockwise about its middle; missing when upright */
  turn?: number;
  /** letter height in slide units, see slideUnitPx */
  size: number;
  /** box width in slide units; without one the box is as wide as its longest line */
  width?: number;
};

export type SlidePicture = {
  id: string;
  /** names the picture itself, which picture-store.ts keeps */
  picture: string;
  /** Where it sits in the room it leaves on the slide, 0 to 1, as a text's, but from edge to edge without a margin. */
  x: number;
  y: number;
  /** in slide units, see slideUnitPx */
  width: number;
  /** width over height */
  ratio: number;
  /** as a text's */
  depth?: number;
  /** as a text's */
  turn?: number;
};

export const SLIDE_FONTS = ["gillius", "inter", "serif"] as const;
export type SlideFont = (typeof SLIDE_FONTS)[number];

/** What a slide shows beside its texts and pictures: nothing, the setup, or two halves side by side or one over the other. */
export const SLIDE_LAYOUTS = ["words", "setup", "row", "column"] as const;
export type SlideLayout = (typeof SLIDE_LAYOUTS)[number];

/** The view is kept on a slide of words, for when it shows the setup again. */
export type Slide = {
  id: string;
  layout: SlideLayout;
  /** the half of a split slide that has the setup; missing when neither does */
  setupHalf?: 0 | 1;
  /** the other half shows the setup too, from here */
  secondView?: SlideView;
  view: SlideView;
  texts: SlideText[];
  pictures: SlidePicture[];
};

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
  /** in the order they are shown (ADR 0004); stored only when there are some, missing in setups from before version 33 */
  slides?: Slide[];
  /** what the slides' words are set in; missing when it is the first of SLIDE_FONTS */
  slideFont?: SlideFont;
};

export type BuilderSceneFile = BuilderSceneData & { schemaVersion: number };
