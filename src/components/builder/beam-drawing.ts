/**
 * Beam drawing v2 (#463): traced light drawn so that it carries physics. A
 * leg's tube follows the beam's 1/e² radius along it, scaled by the Setup's
 * Beam size and held between a hairline and a hand's width, and its opacity
 * falls with the logarithm of its power, so weak light stays visible.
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

export type LitLaser = { id: string; powerMw?: number };

/**
 * A leg's power as a share of the brightest light on the table. When every
 * lit laser has a power, light is compared across lasers in mW; otherwise
 * each laser's light is its share of that laser's own output.
 */
export function powerShares(lasers: LitLaser[]): (laserId: string, power: number) => number {
  const powers = lasers.map((laser) => laser.powerMw);
  if (lasers.length === 0 || powers.some((power) => power === undefined)) return (_laserId, power) => power;
  const brightest = Math.max(...(powers as number[]));
  const byId = new Map(lasers.map((laser) => [laser.id, (laser.powerMw as number) / brightest]));
  return (laserId, power) => power * (byId.get(laserId) ?? 1);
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
