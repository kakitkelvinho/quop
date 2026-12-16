/**
 * Beam drawing v2 (#463): traced light drawn so that it carries physics. A
 * leg's tube follows the beam's 1/e² radius along it, scaled by the Setup's
 * Beam size and held between a hairline and a hand's width. Its brightness
 * follows its power in mW on the laser safety classes when its laser's power
 * is known, or else its share of its laser's output.
 * Pure: no React, no three.js.
 */

import { radiusAfterMm, type GaussianBeam } from "./gaussian-beam.ts";

/** ×1 to ×20 times the real radius; ×4 draws a 0.5 mm waist about as wide as the drawing before v2. */
export const BEAM_SIZE_RANGE: [number, number] = [1, 20];
export const DEFAULT_BEAM_SIZE = 4;
/** A drawn tube's radius stays within these, mm: thin enough to see at a focus, never wider than a part. */
export const DRAWN_RADIUS_RANGE_MM: [number, number] = [0.4, 12];
/** How far the halo reaches past the tube, mm, so a tight focus still glows and can be clicked. */
export const HALO_MARGIN_MM = 1.5;
export const SELECTED_HALO_MARGIN_MM = 3;
/** The faintest light: a thousandth of the brightest, or less, draws at this opacity. */
export const POWER_OPACITY_FLOOR = 0.25;
/** a leg whose beam has no size: the 2 mm tube drawn before v2 */
const UNSIZED_RADIUS_MM = 1;

const clamp = (value: number, [min, max]: [number, number]) => Math.min(max, Math.max(min, value));

export function drawnRadiusMm(radiusMm: number, beamSize: number): number {
  return clamp(beamSize * radiusMm, DRAWN_RADIUS_RANGE_MM);
}

/**
 * Opacity for a share of the brightest light: 1 at full power, a quarter
 * less for each tenfold drop, down to the floor at 0.1%.
 */
export function powerOpacity(share: number): number {
  if (!(share > 0)) return POWER_OPACITY_FLOOR;
  return clamp(1 + 0.25 * Math.log10(share), [POWER_OPACITY_FLOOR, 1]);
}

/**
 * Visible continuous-wave laser classes (IEC 60825-1), mW: Class 2 below 1,
 * 3R to 5, 3B to 500, Class 4 above. The drawing's brightness is anchored to
 * them, so how bright light looks says roughly how dangerous it is.
 */
export const LASER_CLASS_LIMITS_MW = { class2: 1, class3R: 5, class3B: 500 } as const;
export type LaserClass = "2" | "3R" | "3B" | "4";

export function laserClass(powerMw: number): LaserClass {
  if (powerMw < LASER_CLASS_LIMITS_MW.class2) return "2";
  if (powerMw < LASER_CLASS_LIMITS_MW.class3R) return "3R";
  if (powerMw < LASER_CLASS_LIMITS_MW.class3B) return "3B";
  return "4";
}

/**
 * How a leg is drawn: its opacity, its halo (0 none, 1 the full glow, above
 * 1 wider) and its glow (how far its core is pushed into the night bloom).
 */
export type BeamLevel = { opacity: number; halo: number; glow: number };

/**
 * Knots on log10(mW), joined by straight lines: a Class 2 beam is a faint
 * line with a dim glow (even a laser pointer glows; with none it reads as a
 * coloured tube, not light); the halo grows through 3R; 3B is the full glow;
 * Class 4 blazes wider than that.
 */
const LEVEL_KNOTS: [number, BeamLevel][] = [
  [-2, { opacity: POWER_OPACITY_FLOOR, halo: 0.3, glow: 0 }],
  [0, { opacity: 0.6, halo: 0.45, glow: 0.08 }],
  [Math.log10(LASER_CLASS_LIMITS_MW.class3R), { opacity: 1, halo: 0.65, glow: 0.45 }],
  [Math.log10(LASER_CLASS_LIMITS_MW.class3B), { opacity: 1, halo: 1, glow: 1 }],
  [Math.log10(5000), { opacity: 1, halo: 1.5, glow: 1.6 }],
];

/**
 * A leg's drawing level from its power in mW, when its laser's power is known,
 * or else from its share of its laser's output, drawn as a full-strength beam
 * faded by `powerOpacity`.
 */
export function beamLevel(powerMw: number | undefined, share: number): BeamLevel {
  if (powerMw === undefined) return { opacity: powerOpacity(share), halo: 1, glow: 1 };
  const u = powerMw > 0 ? Math.log10(powerMw) : -Infinity;
  const first = LEVEL_KNOTS[0];
  const last = LEVEL_KNOTS[LEVEL_KNOTS.length - 1];
  if (u <= first[0]) return first[1];
  if (u >= last[0]) return last[1];
  const index = LEVEL_KNOTS.findIndex(([knot]) => knot > u);
  const [u0, a] = LEVEL_KNOTS[index - 1];
  const [u1, b] = LEVEL_KNOTS[index];
  const t = (u - u0) / (u1 - u0);
  const mix = (key: keyof BeamLevel) => a[key] + (b[key] - a[key]) * t;
  return { opacity: mix("opacity"), halo: mix("halo"), glow: mix("glow") };
}

export type TubeRing = { alongMm: number; radiusMm: number };

/**
 * The drawn radius along a leg of `lengthMm`, from the beam at its start: evenly
 * spaced rings, plus one at the waist when the waist lies on the leg, so a focus
 * is drawn at its narrowest. A beam with no size draws as a plain tube as wide
 * as the drawing before v2.
 */
export function tubeRings(beam: GaussianBeam | undefined, lengthMm: number, beamSize: number, rings = 24): TubeRing[] {
  const at = (alongMm: number): TubeRing => ({
    alongMm,
    radiusMm: beam ? drawnRadiusMm(radiusAfterMm(beam, alongMm), beamSize) : UNSIZED_RADIUS_MM,
  });
  if (!beam) return [at(0), at(lengthMm)];
  const along = Array.from({ length: rings + 1 }, (_, index) => (lengthMm * index) / rings);
  const waistAlongMm = -beam.zMm;
  if (waistAlongMm > 0 && waistAlongMm < lengthMm) along.push(waistAlongMm);
  return [...new Set(along)].sort((a, b) => a - b).map(at);
}
