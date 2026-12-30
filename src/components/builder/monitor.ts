/**
 * What a Monitor shows: the traced light crossing its card, read as Gaussian
 * spots. Pure, so it is tested in Node and reruns on every frame of a drag.
 *
 * A Monitor has no surfaces (it never changes the trace), so it reads the
 * finished trace geometrically: every leg that crosses the card's plane within
 * MONITOR_CARD_RADIUS_MM of its centre is a spot.
 */
import { propagate, radiusMm, waistRadiusMm, type GaussianBeam } from "./gaussian-beam.ts";
import { add, cross, dot, length, normalize, scale, type Vec3 } from "./quaternion.ts";
import type { Field } from "./polarization.ts";
import { polarizationEllipse } from "./polarization-ellipse.ts";
import type { TraceResult, TraceSegment } from "./trace-scene.ts";

/** A 1″ card: light whose centre lands within this of the card's centre falls on it. */
export const MONITOR_CARD_RADIUS_MM = 12.7;
/** How close, in the table plane, a dragged Monitor must come to traced light to snap onto it. */
export const MONITOR_SNAP_MM = 5;
export const SPEED_OF_LIGHT_MM_PER_PS = 0.299792458;

export type GaussianReading = {
  radiusMm: number;
  waistRadiusMm: number;
  /** where the waist is along the light: positive ahead of the card, negative behind it */
  waistAheadMm: number;
  rayleighMm: number;
  /** wavefront radius of curvature; positive diverging, negative converging, Infinity flat at the waist */
  curvatureMm: number;
  wavelengthNm: number;
  m2: number;
};

export type MonitorSpot = {
  laserId: string;
  routeId?: string;
  /** the laser or crystal its colour comes from, when not its laser */
  lightFromId?: string;
  harmonic?: number;
  /** the Components this light passed, from its laser, before reaching the card */
  path: string[];
  /** offset of the spot's centre on the card: x across (horizontal), y up */
  offsetMm: [x: number, y: number];
  power: number;
  field?: Field;
  /** which way the light travels through the card */
  direction: Vec3;
  /**
   * The card image is drawn facing the light the Monitor settled on, as a
   * profiler sees it: that light comes toward the viewer (⊙) and light
   * running the other way goes away (⊗).
   */
  towardViewer: boolean;
  /** the field's ellipse on the card, in the image's x across and y up; minor is zero for linear light */
  polarizationOnCard?: { major: [x: number, y: number]; minor: [x: number, y: number] };
  pathLengthMm: number;
  timePs: number;
  /** set when the trace carries a Gaussian beam on this leg */
  gaussian?: GaussianReading;
  /** how far this leg runs behind the card (negative) and ahead of it, along the light: where its q holds */
  legMm: [behind: number, ahead: number];
  /** "via Delay line", "pass 2": set when more than one spot of its laser lands on the card */
  name?: string;
  /** path difference from the shortest spot of the same laser; set when that laser has more than one spot */
  deltaPathMm?: number;
  deltaTimePs?: number;
};

export type MonitorPair = { a: number; b: number; deltaPathMm: number; deltaTimePs: number; overlap: number };

export type MonitorReading = { spots: MonitorSpot[]; pairs: MonitorPair[]; totalPower: number };

/** The waist, Rayleigh range and wavefront of a beam whose complex parameter is `beam` at the card. */
export function readGaussian(beam: GaussianBeam): GaussianReading {
  const z = beam.zMm;
  return {
    radiusMm: radiusMm(beam),
    waistRadiusMm: waistRadiusMm(beam),
    waistAheadMm: -z,
    rayleighMm: beam.rayleighMm,
    curvatureMm: Math.abs(z) < 1e-12 ? Infinity : z * (1 + (beam.rayleighMm / z) ** 2),
    wavelengthNm: beam.wavelengthMm * 1e6,
    m2: beam.m2,
  };
}

/**
 * The field overlap of two round Gaussian spots on the card, ignoring
 * wavefront curvature: |∫E₁E₂*|² / (∫|E₁|² ∫|E₂|²). It bounds the fringe
 * visibility two arms could reach.
 */
export function spotOverlap(radiusAMm: number, radiusBMm: number, offsetMm: number): number {
  const sum = radiusAMm ** 2 + radiusBMm ** 2;
  return ((2 * radiusAMm * radiusBMm) / sum) ** 2 * Math.exp((-2 * offsetMm ** 2) / sum);
}

/** The card's horizontal and vertical axes for light along `normal`. Light going straight up or down uses world z as "up". */
export function cardAxes(normal: Vec3): { across: Vec3; up: Vec3 } {
  const n = normalize(normal);
  const level = cross([0, 1, 0], n);
  const across = length(level) < 1e-9 ? normalize(cross([0, 0, 1], n)) : normalize(level);
  return { across, up: cross(n, across) };
}

function segmentDirection(segment: TraceSegment): Vec3 | null {
  if (segment.direction) return segment.direction;
  const delta = add(segment.toMm, scale(segment.fromMm, -1));
  return length(delta) < 1e-12 ? null : normalize(delta);
}

function segmentLengthMm(segment: TraceSegment): number {
  return length(add(segment.toMm, scale(segment.fromMm, -1)));
}

/** The Components a leg had passed when it left its start: the trace appends a leg's end to its path. */
function pathBefore(segment: TraceSegment): string[] {
  return segment.path.at(-1) === segment.fromId ? segment.path : segment.path.slice(0, -1);
}

/**
 * Where on a leg its light crosses the card's plane, as distance from the
 * leg's start, or undefined when it runs along the card or misses the leg.
 */
function crossingMm(segment: TraceSegment, centre: Vec3, normal: Vec3): number | undefined {
  const direction = segmentDirection(segment);
  if (!direction) return undefined;
  const along = dot(direction, normal);
  if (Math.abs(along) < 1e-9) return undefined;
  const distance = dot(add(centre, scale(segment.fromMm, -1)), normal) / along;
  return distance > 1e-9 && distance <= segmentLengthMm(segment) + 1e-9 ? distance : undefined;
}

/**
 * The leg a Monitor at `centre` reads first: the one whose centre line passes
 * closest to it, within the card. Its direction is the way the card faces.
 */
export function legThrough(trace: TraceResult, centre: Vec3): { segment: TraceSegment; gapMm: number } | undefined {
  let best: { segment: TraceSegment; gapMm: number } | undefined;
  for (const segment of trace.trees.flatMap((tree) => tree.segments)) {
    const direction = segmentDirection(segment);
    if (!direction) continue;
    const t = dot(add(centre, scale(segment.fromMm, -1)), direction);
    if (t <= 1e-9 || t > segmentLengthMm(segment)) continue;
    const gapMm = length(add(add(segment.fromMm, scale(direction, t)), scale(centre, -1)));
    if (gapMm <= MONITOR_CARD_RADIUS_MM && (!best || gapMm < best.gapMm)) best = { segment, gapMm };
  }
  return best;
}

/**
 * Where a Monitor dragged to (x, z) lands: on the nearest traced leg within
 * MONITOR_SNAP_MM in the table plane, at that leg's height there. Undefined
 * when no light is that close, so it stays where it was dropped.
 */
export function snapOntoLight(trace: TraceResult, x: number, z: number): { position: Vec3; direction: Vec3 } | undefined {
  let best: { position: Vec3; direction: Vec3; gapMm: number } | undefined;
  for (const segment of trace.trees.flatMap((tree) => tree.segments)) {
    const direction = segmentDirection(segment);
    if (!direction) continue;
    const flat = Math.hypot(direction[0], direction[2]);
    if (flat < 1e-6) continue;
    const runMm = segmentLengthMm(segment) * flat;
    const along = ((x - segment.fromMm[0]) * direction[0] + (z - segment.fromMm[2]) * direction[2]) / flat;
    const clamped = Math.min(runMm, Math.max(0, along));
    const t = clamped / flat;
    const point: Vec3 = add(segment.fromMm, scale(direction, t));
    const gapMm = Math.hypot(point[0] - x, point[2] - z);
    if (gapMm <= MONITOR_SNAP_MM && (!best || gapMm < best.gapMm)) best = { position: point, direction, gapMm };
  }
  return best && { position: best.position, direction: best.direction };
}

function firstDifference(path: string[], others: string[][]): number {
  let index = 0;
  for (const other of others) {
    let shared = 0;
    while (shared < path.length && shared < other.length && path[shared] === other[shared]) shared++;
    index = Math.max(index, shared);
  }
  return index;
}

/**
 * Names for the spots of one laser: "via <part>" after the first part where a
 * spot's path differs from every other's, or "pass n" in order of path length
 * when one path holds another (light that came back through the card).
 */
function nameSpots(spots: MonitorSpot[], nameOf: (id: string) => string): void {
  const othersOf = (spot: MonitorSpot) => spots.filter((other) => other !== spot).map((other) => other.path);
  const cameBack = spots.some((spot) => firstDifference(spot.path, othersOf(spot)) >= spot.path.length);
  const passes = [...spots].sort((a, b) => a.pathLengthMm - b.pathLengthMm);
  for (const spot of spots) {
    spot.name = cameBack ? `pass ${passes.indexOf(spot) + 1}` : `via ${nameOf(spot.path[firstDifference(spot.path, othersOf(spot))])}`;
  }
}

function onCard(field: Field, across: Vec3, up: Vec3): MonitorSpot["polarizationOnCard"] {
  const ellipse = polarizationEllipse(field);
  if (!ellipse) return undefined;
  const flat = (v: Vec3): [number, number] => [dot(v, across), dot(v, up)];
  return { major: flat(ellipse.major), minor: flat(ellipse.minor) };
}

/**
 * Every traced leg that lands on a Monitor's card, centred at `centre` and
 * facing `normal`, as spots, with names, Δ and overlap within each laser.
 * Lasers are never compared: their light isn't coherent with each other.
 */
export function readMonitor(
  trace: TraceResult,
  centre: Vec3,
  normal: Vec3,
  nameOf: (id: string) => string = (id) => id,
): MonitorReading {
  const n = normalize(normal);
  const { across, up } = cardAxes(n);
  const spots: MonitorSpot[] = [];
  for (const tree of trace.trees) {
    for (const segment of tree.segments) {
      const distanceMm = crossingMm(segment, centre, n);
      if (distanceMm === undefined) continue;
      const point = add(segment.fromMm, scale(segmentDirection(segment)!, distanceMm));
      const offset = add(point, scale(centre, -1));
      const offsetMm: [number, number] = [dot(offset, across), dot(offset, up)];
      if (Math.hypot(...offsetMm) > MONITOR_CARD_RADIUS_MM) continue;
      const pathLengthMm = segment.startPathLengthMm + distanceMm;
      spots.push({
        laserId: tree.laserId,
        routeId: segment.routeId,
        ...(segment.harmonic ? { lightFromId: segment.lightFromId, harmonic: segment.harmonic } : {}),
        path: pathBefore(segment),
        offsetMm,
        power: segment.power,
        field: segment.field,
        direction: segmentDirection(segment)!,
        towardViewer: dot(segmentDirection(segment)!, n) > 0,
        polarizationOnCard: segment.field && onCard(segment.field, across, up),
        pathLengthMm,
        timePs: pathLengthMm / SPEED_OF_LIGHT_MM_PER_PS,
        gaussian: segment.gaussian && readGaussian(propagate(segment.gaussian, distanceMm)),
        legMm: [-distanceMm, segmentLengthMm(segment) - distanceMm],
      });
    }
  }

  const pairs: MonitorPair[] = [];
  // Light of two wavelengths never makes steady fringes, so each harmonic is compared only with itself.
  const lightKey = (spot: MonitorSpot) => `${spot.harmonic ?? 1}:${spot.laserId}`;
  for (const key of new Set(spots.map(lightKey))) {
    const own = spots.filter((spot) => lightKey(spot) === key);
    if (own.length < 2) continue;
    nameSpots(own, nameOf);
    const shortest = Math.min(...own.map((spot) => spot.pathLengthMm));
    for (const spot of own) {
      spot.deltaPathMm = spot.pathLengthMm - shortest;
      spot.deltaTimePs = spot.deltaPathMm / SPEED_OF_LIGHT_MM_PER_PS;
    }
    for (let i = 0; i < own.length; i++) {
      for (let j = i + 1; j < own.length; j++) {
        const [a, b] = [own[i], own[j]];
        const deltaPathMm = Math.abs(a.pathLengthMm - b.pathLengthMm);
        const gap = Math.hypot(a.offsetMm[0] - b.offsetMm[0], a.offsetMm[1] - b.offsetMm[1]);
        pairs.push({
          a: spots.indexOf(a),
          b: spots.indexOf(b),
          deltaPathMm,
          deltaTimePs: deltaPathMm / SPEED_OF_LIGHT_MM_PER_PS,
          overlap: a.gaussian && b.gaussian ? spotOverlap(a.gaussian.radiusMm, b.gaussian.radiusMm, gap) : NaN,
        });
      }
    }
  }
  for (const spot of spots) {
    if (!spot.gaussian || !spots.some((other) => other.laserId === spot.laserId && other.harmonic !== spot.harmonic)) continue;
    const wavelength = `${Number(spot.gaussian.wavelengthNm.toPrecision(4))} nm`;
    spot.name = spot.name ? `${wavelength} ${spot.name}` : wavelength;
  }
  return { spots, pairs, totalPower: spots.reduce((sum, spot) => sum + spot.power, 0) };
}

/** Relative intensity of all spots at (x, y) on the card, mm: intensities add, as on a card in the lab. */
export function cardIntensity(spots: MonitorSpot[], xMm: number, yMm: number): number {
  let sum = 0;
  for (const spot of spots) {
    const w = spot.gaussian?.radiusMm;
    if (!w) continue;
    const r2 = (xMm - spot.offsetMm[0]) ** 2 + (yMm - spot.offsetMm[1]) ** 2;
    sum += spot.power * (2 / (Math.PI * w * w)) * Math.exp((-2 * r2) / (w * w));
  }
  return sum;
}

/** Half the side of a square view, mm, that shows every spot out to 2w with a margin; never wider than the card. */
export function cardViewHalfMm(spots: MonitorSpot[]): number {
  const reach = Math.max(0, ...spots.map((spot) => Math.max(Math.abs(spot.offsetMm[0]), Math.abs(spot.offsetMm[1])) + 2 * (spot.gaussian?.radiusMm ?? 0)));
  return Math.min(MONITOR_CARD_RADIUS_MM, Math.max(0.05, reach * 1.15));
}

/** The brightest place on the card, mm: the centre of the spot where the summed intensity is highest. */
export function brightestMm(spots: MonitorSpot[]): [number, number] {
  let best: [number, number] = [0, 0];
  let peak = -Infinity;
  for (const spot of spots) {
    const value = cardIntensity(spots, ...spot.offsetMm);
    if (value > peak) [peak, best] = [value, spot.offsetMm];
  }
  return best;
}

export type ProfilePoint = { mm: number; intensity: number };

/** The summed intensity along a line across the card through `through`, horizontal ("x") or vertical ("y"). */
export function cardProfile(spots: MonitorSpot[], axis: "x" | "y", through: [number, number], halfMm: number, samples = 161): ProfilePoint[] {
  return Array.from({ length: samples }, (_, index) => {
    const mm = -halfMm + (2 * halfMm * index) / (samples - 1);
    const intensity = axis === "x" ? cardIntensity(spots, mm, through[1]) : cardIntensity(spots, through[0], mm);
    return { mm, intensity };
  });
}

/**
 * Half the width of a profile where it falls to 1/e² of its peak, mm,
 * interpolated between samples: the 1/e² radius a profiler would report.
 * Undefined when the profile never falls that far on either side.
 */
export function oneOverESquaredRadiusMm(profile: ProfilePoint[]): number | undefined {
  let top = 0;
  profile.forEach((point, index) => { if (point.intensity > profile[top].intensity) top = index; });
  const level = profile[top].intensity * Math.exp(-2);
  if (!(level > 0)) return undefined;
  const crossing = (step: 1 | -1): number | undefined => {
    for (let index = top; index + step >= 0 && index + step < profile.length; index += step) {
      const [a, b] = [profile[index], profile[index + step]];
      if (b.intensity <= level) return a.mm + ((a.intensity - level) / (a.intensity - b.intensity)) * (b.mm - a.mm);
    }
    return undefined;
  };
  const [left, right] = [crossing(-1), crossing(1)];
  return left === undefined || right === undefined ? undefined : (right - left) / 2;
}
