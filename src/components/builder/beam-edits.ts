// Edits to a beam's stops and to the beam list, and snapping a dragged part onto its beam's line.

import { retainBeamBranches } from "./beam-branches.ts";
import type { Beam, BuilderComponent, Vec3 } from "./scene-model.ts";
import { clamp, GRID_SIZE_MM, snapToGrid } from "./builder-constants.ts";
import { componentById } from "./component-geometry.ts";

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
export function pathWithout(path: string[], keep: (id: string) => boolean): string[] | null {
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
