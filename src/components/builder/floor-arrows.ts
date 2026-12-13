import type { Vec3 } from "./quaternion.ts";

/**
 * A Beam's direction is shown by one flat arrow per leg, drawn on the table
 * under the leg just after it leaves a Component, as you would with a marker
 * on a real optical table (#466). It sits on the floor rather than on the
 * tube, so the tube's radius and opacity are free to mean Beam size and power,
 * and its size never follows the beam's width. It is sized to be seen at the
 * default camera: a 30 mm arrow read as a scratch on the grid.
 */

/** A point on the table, [x, z] in mm. */
export type FloorPoint = readonly [number, number];

/** A leg of light, from where it leaves a Component to where it arrives. */
export type FloorLeg = { fromMm: Vec3; toMm: Vec3 };

export type FloorArrow = { tailMm: FloorPoint; tipMm: FloorPoint };

/**
 * How much of the theme's marker goes into an arrow's ink. Each laser gets its
 * own marker, its light's colour pulled toward the plain marker: darker and
 * duller on a light table, paler on a dark one. That keeps it reading as ink on
 * the table, not as light, while two lasers' arrows on one bench stay apart.
 */
export const MARKER_INK_SHARE = 0.4;

function hexChannels(hex: string): [number, number, number] | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** The arrow ink for light of `lightColor` on a table whose plain marker is `marker`; the plain marker when either isn't #rrggbb. */
export function markerInk(lightColor: string, marker: string): string {
  const light = hexChannels(lightColor);
  const base = hexChannels(marker);
  if (!light || !base) return marker;
  return `#${light
    .map((channel, index) => Math.round(channel * (1 - MARKER_INK_SHARE) + base[index] * MARKER_INK_SHARE).toString(16).padStart(2, "0"))
    .join("")}`;
}

/** How far along the leg's floor projection the arrow's tail sits, clear of the Component it leaves. */
export const ARROW_LEAD_MM = 35;
export const ARROW_LENGTH_MM = 45;
export const ARROW_HEAD_LENGTH_MM = 20;
export const ARROW_HEAD_WIDTH_MM = 18;
/** a marker's stroke */
export const ARROW_SHAFT_WIDTH_MM = 5.5;
/**
 * A leg whose floor projection is shorter, such as a periscope's vertical leg,
 * gets no arrow: a centred arrow on it would run under the Components at both ends.
 */
export const ARROW_MIN_FLOOR_LEG_MM = 70;
/**
 * How far the second of two overlapping arrows on one line, pointing opposite
 * ways, steps aside: past both heads' half-widths, with a gap between them.
 */
export const ARROW_PAIR_OFFSET_MM = 24;
/** Segments in the shaft's rounded tail, a marker stroke's end. */
const TAIL_CAP_SEGMENTS = 8;

/** Two arrows nearer than this, mm, sideways from each other's line count as on one line. */
const SAME_LINE_MM = 0.5;
/** Two arrows whose ends are all this close, mm, are the same arrow drawn twice, as a shared trunk is. */
const SAME_ARROW_MM = 0.01;

/** The arrow for one leg on its own, or null when the leg's floor projection is too short. */
export function floorArrow({ fromMm, toMm }: FloorLeg): FloorArrow | null {
  const dx = toMm[0] - fromMm[0];
  const dz = toMm[2] - fromMm[2];
  const floorLengthMm = Math.hypot(dx, dz);
  if (!(floorLengthMm >= ARROW_MIN_FLOOR_LEG_MM)) return null;
  const [ux, uz] = [dx / floorLengthMm, dz / floorLengthMm];
  const tailAlongMm =
    floorLengthMm >= ARROW_LEAD_MM + ARROW_LENGTH_MM ? ARROW_LEAD_MM : (floorLengthMm - ARROW_LENGTH_MM) / 2;
  const tipAlongMm = tailAlongMm + ARROW_LENGTH_MM;
  return {
    tailMm: [fromMm[0] + ux * tailAlongMm, fromMm[2] + uz * tailAlongMm],
    tipMm: [fromMm[0] + ux * tipAlongMm, fromMm[2] + uz * tipAlongMm],
  };
}

/**
 * Every leg's arrow, in the order given. A leg shared by two routes, as a
 * trunk is, gets one arrow, kept with the later leg because the later tube is
 * drawn over the earlier one, so its fade is the one you see. Light running both ways on one line puts each leg's arrow
 * near its own start, so they usually land at opposite ends; where they would
 * still overlap, the later one steps aside by ARROW_PAIR_OFFSET_MM.
 */
export function placeFloorArrows<Leg extends FloorLeg>(legs: readonly Leg[]): { leg: Leg; arrow: FloorArrow }[] {
  const placed: { leg: Leg; arrow: FloorArrow }[] = [];
  for (const leg of legs) {
    const arrow = floorArrow(leg);
    if (!arrow) continue;
    const twin = placed.findIndex((other) => sameArrow(other.arrow, arrow));
    if (twin >= 0) {
      placed[twin] = { leg, arrow: placed[twin].arrow };
      continue;
    }
    const clash = placed.some((other) => opposingOverlap(other.arrow, arrow));
    placed.push({ leg, arrow: clash ? shifted(arrow, ARROW_PAIR_OFFSET_MM) : arrow });
  }
  return placed;
}

/**
 * The arrow's outline on the table, a shaft with a rounded tail and a
 * triangular head, going round from the shaft's left edge at the tail (left as
 * seen looking along the light from above, +y). The rounded tail lies within
 * the arrow's length, so the outline starts at the tail and ends at the tip.
 */
export function floorArrowOutline({ tailMm, tipMm }: FloorArrow): FloorPoint[] {
  const [ux, uz] = unit(tailMm, tipMm);
  // left of the light's direction, seen from above
  const [lx, lz] = [uz, -ux];
  const at = (alongMm: number, leftMm: number): FloorPoint => [
    tailMm[0] + ux * alongMm + lx * leftMm,
    tailMm[1] + uz * alongMm + lz * leftMm,
  ];
  const shaftEndMm = ARROW_LENGTH_MM - ARROW_HEAD_LENGTH_MM;
  const shaft = ARROW_SHAFT_WIDTH_MM / 2;
  const head = ARROW_HEAD_WIDTH_MM / 2;
  // the cap is centred one half-width in from the tail, so the arrow still starts at the tail
  const cap = Array.from({ length: TAIL_CAP_SEGMENTS - 1 }, (_, index) => {
    const angle = Math.PI / 2 + (Math.PI * (index + 1)) / TAIL_CAP_SEGMENTS;
    return at(shaft + shaft * Math.cos(angle), -shaft * Math.sin(angle));
  });
  return [
    at(shaft, shaft),
    at(shaftEndMm, shaft),
    at(shaftEndMm, head),
    at(ARROW_LENGTH_MM, 0),
    at(shaftEndMm, -head),
    at(shaftEndMm, -shaft),
    at(shaft, -shaft),
    ...cap,
  ];
}

function unit(from: FloorPoint, to: FloorPoint): FloorPoint {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  return [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
}

function sameArrow(a: FloorArrow, b: FloorArrow): boolean {
  const near = (p: FloorPoint, q: FloorPoint) => Math.hypot(p[0] - q[0], p[1] - q[1]) < SAME_ARROW_MM;
  return near(a.tailMm, b.tailMm) && near(a.tipMm, b.tipMm);
}

/** Whether b lies on a's line, points the other way, and covers some of the same stretch. */
function opposingOverlap(a: FloorArrow, b: FloorArrow): boolean {
  const [ux, uz] = unit(a.tailMm, a.tipMm);
  const [vx, vz] = unit(b.tailMm, b.tipMm);
  if (ux * vx + uz * vz > -1 + 1e-6) return false;
  const along = (p: FloorPoint) => (p[0] - a.tailMm[0]) * ux + (p[1] - a.tailMm[1]) * uz;
  const aside = (p: FloorPoint) => Math.abs((p[0] - a.tailMm[0]) * uz - (p[1] - a.tailMm[1]) * ux);
  if (aside(b.tailMm) > SAME_LINE_MM || aside(b.tipMm) > SAME_LINE_MM) return false;
  const [start, end] = [along(b.tipMm), along(b.tailMm)];
  return start < ARROW_LENGTH_MM && end > 0;
}

/** The arrow moved to its own left by offsetMm. */
function shifted(arrow: FloorArrow, offsetMm: number): FloorArrow {
  const [ux, uz] = unit(arrow.tailMm, arrow.tipMm);
  const [dx, dz] = [uz * offsetMm, -ux * offsetMm];
  return {
    tailMm: [arrow.tailMm[0] + dx, arrow.tailMm[1] + dz],
    tipMm: [arrow.tipMm[0] + dx, arrow.tipMm[1] + dz],
  };
}
