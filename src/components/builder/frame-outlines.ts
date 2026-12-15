// Frame outlines on the table, and edits to the frame list.

import type { Corner, Frame } from "./scene-model.ts";
import { clamp, FRAME_SIZE_RANGE_MM, TABLE_GUARD_MM } from "./builder-constants.ts";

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
