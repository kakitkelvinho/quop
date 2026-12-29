// Builder-wide numbers: grid and rotation steps, heights, defaults and the ranges a setup file is held to.

import { LASER_BODY_MM } from "./model-dimensions.ts";
import type { ComponentType, Vec3 } from "./scene-model.ts";

/** The light inside a cavity or delay line, unless its colour is set. */
export const DEFAULT_LIGHT_COLOR = "#ff5a36";
export const LASER_LIGHT_COLORS = ["#ff9d5c", "#22b8cf", "#d946ef", "#84cc16", "#f43f5e", "#6366f1"] as const;

// ---------------------------------------------------------------------------
// What a new part starts with (see ComponentSpec's `created`)
// ---------------------------------------------------------------------------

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

/** Vacuum time-of-flight along a path length, in picoseconds. */
export function lengthToPicoseconds(lengthMm: number): number {
  return (lengthMm / C_MM_PER_NS) * 1000;
}

/** between a 780 nm laser and its second harmonic, so a new dichroic mirror already parts the two */
export const DEFAULT_DICHROIC_CUTOFF_NM = 600;
export const DEFAULT_DOUBLING_EFFICIENCY = 0.1;
export const DOUBLING_EFFICIENCY_RANGE: [number, number] = [0, 1];
export const DEFAULT_DOUBLED_COLOR = "#7c5cff";
