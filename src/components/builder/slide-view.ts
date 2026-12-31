// How a Slide's camera is placed on a screen of any shape, and how it flies from one view to the next.

import type { SlideView, Vec3 } from "./scene-model.ts";

/** The slides' vertical field of view: about a 70 mm lens on a full-frame camera. */
export const SLIDE_FOV_DEG = 20;
const TAN_HALF_FOV = Math.tan((SLIDE_FOV_DEG * Math.PI) / 360);

/** How much of the screen the parts may fill before the camera steps back; the height leaves room for a title. */
const FILL_WIDTH = 0.9;
const FILL_HEIGHT = 0.62;
/** Parts are kept this far inside the screen's edge, as a fraction of its half-width. */
const KEEP_INSIDE = 0.95;

export type Pose = { positionMm: Vec3; targetMm: Vec3 };
export type Box = { min: Vec3; max: Vec3 };
type Rect = { left: number; right: number; bottom: number; top: number };

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const along = (a: Vec3, direction: Vec3, distance: number): Vec3 => [
  a[0] + direction[0] * distance, a[1] + direction[1] * distance, a[2] + direction[2] * distance,
];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const length = Math.hypot(...a);
  return [a[0] / length, a[1] / length, a[2] / length];
};

function axes({ positionMm, targetMm }: Pose) {
  const forward = unit(minus(targetMm, positionMm));
  // straight down has no level right-hand side: the table's +x is it, as in the top view
  const level = cross(forward, [0, 1, 0]);
  const right = Math.hypot(...level) < 1e-6 ? ([1, 0, 0] as Vec3) : unit(level);
  return { forward, right, up: cross(right, forward) };
}

const corners = ({ min, max }: Box): Vec3[] =>
  [min[0], max[0]].flatMap((x) => [min[1], max[1]].flatMap((y) => [min[2], max[2]].map((z): Vec3 => [x, y, z])));

/** A box as seen from a pose, in half-heights of the screen from its middle; null when any of it is behind the camera. */
function seen(box: Box, pose: Pose): Rect | null {
  const { forward, right, up } = axes(pose);
  const rect: Rect = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity };
  for (const corner of corners(box)) {
    const from = minus(corner, pose.positionMm);
    const depth = dot(from, forward) * TAN_HALF_FOV;
    if (depth <= 0) return null;
    const x = dot(from, right) / depth;
    const y = dot(from, up) / depth;
    rect.left = Math.min(rect.left, x);
    rect.right = Math.max(rect.right, x);
    rect.bottom = Math.min(rect.bottom, y);
    rect.top = Math.max(rect.top, y);
  }
  return rect;
}

/** How far in front of the camera the nearest and the farthest part are; on an empty table, where the camera looks. */
export function depthRange(pose: Pose, boxes: Box[]): [number, number] {
  if (!boxes.length) {
    const lookedAt = Math.hypot(...minus(pose.targetMm, pose.positionMm));
    return [lookedAt, lookedAt];
  }
  const { forward } = axes(pose);
  const depths = boxes.flatMap(corners).map((corner) => dot(minus(corner, pose.positionMm), forward));
  return [Math.min(...depths), Math.max(...depths)];
}

/** How far from the camera a depth is: 0 a little before the nearest part, 1 a little behind the last. */
export function depthMm([near, far]: [number, number], depth: number): number {
  const slack = (far - near) * 0.06 + 5;
  return near - slack + depth * (far - near + 2 * slack);
}

const unionOf = (rects: Rect[]): Rect => ({
  left: Math.min(...rects.map(({ left }) => left)),
  right: Math.max(...rects.map(({ right }) => right)),
  bottom: Math.min(...rects.map(({ bottom }) => bottom)),
  top: Math.max(...rects.map(({ top }) => top)),
});

/** What the slide is about: the parts whose middle was on the author's screen, cut off where that screen cut them. */
function contentOf(view: SlideView, boxes: Box[]): Rect {
  const { aspect } = view;
  const parts: Rect[] = [];
  for (const box of boxes) {
    const part = seen(box, view);
    if (!part || Math.abs(part.left + part.right) / 2 > aspect || Math.abs(part.bottom + part.top) / 2 > 1) continue;
    parts.push(part);
  }
  if (!parts.length) return { left: -aspect, right: aspect, bottom: -1, top: 1 };
  const all = unionOf(parts);
  return { left: Math.max(-aspect, all.left), right: Math.min(aspect, all.right), bottom: Math.max(-1, all.bottom), top: Math.min(1, all.top) };
}

/** How much of a screen of this shape the content fills; at 1 it reaches the room it may take. */
const fullness = (content: Rect, aspect: number) =>
  Math.max((content.right - content.left) / (2 * aspect * FILL_WIDTH), (content.top - content.bottom) / (2 * FILL_HEIGHT));

/** Where a setup without slides is first seen from: the Tabletop's own corner view, filled by the parts. */
export function openingView(boxes: Box[], aspect: number): SlideView {
  const middle = (axis: number) =>
    (Math.min(...boxes.map(({ min }) => min[axis])) + Math.max(...boxes.map(({ max }) => max[axis]))) / 2;
  const towards = unit([1, 0.82, 1]);
  let targetMm: Vec3 = [middle(0), middle(1), middle(2)];
  let distance = 40 * Math.max(...boxes.flatMap(corners).map((corner) => Math.hypot(...minus(corner, targetMm))));
  // near parts grow faster than the distance shrinks, so one step isn't enough
  for (let step = 0; step < 6; step += 1) {
    const pose = { positionMm: along(targetMm, towards, distance), targetMm };
    const all = unionOf(boxes.flatMap((box) => seen(box, pose) ?? []));
    const { right, up } = axes(pose);
    const halfScreenMm = distance * TAN_HALF_FOV;
    targetMm = along(along(targetMm, right, ((all.left + all.right) / 2) * halfScreenMm), up, ((all.bottom + all.top) / 2) * halfScreenMm);
    distance *= fullness(all, aspect);
  }
  return { positionMm: along(targetMm, towards, distance), targetMm, aspect };
}

/** How far a view must slide so that `low`..`high` lies within ±limit; what can't fit is centred. */
function shiftInside(low: number, high: number, limit: number): number {
  if (high - low > 2 * limit) return (low + high) / 2;
  return Math.max(0, high - limit) + Math.min(0, low + limit);
}

/**
 * Where the camera stands to show a slide on a screen of another shape. It keeps the author's
 * direction, steps back or in until the same parts fill the screen as fully as they did, and slides
 * sideways only as far as it takes to keep them on it. On the author's own shape of screen it is
 * exactly the author's view.
 */
export function poseOn(view: SlideView, boxes: Box[], aspect: number): Pose {
  const content = contentOf(view, boxes);
  const scale = fullness(content, aspect) / fullness(content, view.aspect);
  const { forward, right, up } = axes(view);
  const distance = Math.hypot(...minus(view.targetMm, view.positionMm)) * scale;

  // an edge the author left closer to the screen's stays as close
  const limit = (half: number, low: number, high: number, shape: number) => shape * Math.max(KEEP_INSIDE, -low / half, high / half);
  const halfScreenMm = distance * TAN_HALF_FOV;
  const across = shiftInside(content.left / scale, content.right / scale, limit(view.aspect, content.left, content.right, aspect)) * halfScreenMm;
  const upward = shiftInside(content.bottom / scale, content.top / scale, limit(1, content.bottom, content.top, 1)) * halfScreenMm;
  const targetMm = along(along(view.targetMm, right, across), up, upward);
  return { positionMm: along(targetMm, forward, -distance), targetMm };
}

const FLIGHT_MS = 1500;
/** What a half turn round the table adds to a flight, so that a big turn doesn't rush past. */
const HALF_TURN_MS = 900;

function orbitOf({ positionMm, targetMm }: Pose) {
  const [x, y, z] = minus(positionMm, targetMm);
  const distance = Math.hypot(x, y, z);
  return { distance, azimuth: Math.atan2(x, z), elevation: Math.asin(Math.max(-1, Math.min(1, y / distance))) };
}

/** The shorter way round the table from one pose to another, in radians. */
function turnBetween(from: Pose, to: Pose): number {
  const turn = orbitOf(to).azimuth - orbitOf(from).azimuth;
  return Math.atan2(Math.sin(turn), Math.cos(turn));
}

export const flightMs = (from: Pose, to: Pose) => FLIGHT_MS + (HALF_TURN_MS * Math.abs(turnBetween(from, to))) / Math.PI;

/**
 * The camera a fraction `t` (0 to 1) of the way from one pose to another. It runs halfway between a
 * straight track and a boom swung round the table: a boom alone makes a huge loop of a big turn, and
 * a track alone passes over the table, where the picture whirls round at once.
 */
export function flightPose(from: Pose, to: Pose, t: number): Pose {
  if (t <= 0) return from;
  if (t >= 1) return to;
  // minimum jerk: the smoothest way to leave one view at rest and reach the next at rest
  const k = t ** 3 * (10 - 15 * t + 6 * t * t);
  const mix = (a: number, b: number) => a + (b - a) * k;
  const a = orbitOf(from);
  const b = orbitOf(to);
  const azimuth = a.azimuth + turnBetween(from, to) * k;
  const elevation = mix(a.elevation, b.elevation);
  const distance = Math.exp(mix(Math.log(a.distance), Math.log(b.distance)));
  const targetMm: Vec3 = [
    mix(from.targetMm[0], to.targetMm[0]), mix(from.targetMm[1], to.targetMm[1]), mix(from.targetMm[2], to.targetMm[2]),
  ];
  const boomMm: Vec3 = [
    targetMm[0] + distance * Math.cos(elevation) * Math.sin(azimuth),
    targetMm[1] + distance * Math.sin(elevation),
    targetMm[2] + distance * Math.cos(elevation) * Math.cos(azimuth),
  ];
  const onPath = (axis: 0 | 1 | 2) => (mix(from.positionMm[axis], to.positionMm[axis]) + boomMm[axis]) / 2;
  return { positionMm: [onPath(0), onPath(1), onPath(2)], targetMm };
}

/** Whether two poses look the same, give or take a rounding error. */
export function samePose(a: Pose, b: Pose): boolean {
  const slackMm = Math.hypot(...minus(a.positionMm, a.targetMm)) * 1e-4;
  return Math.hypot(...minus(a.positionMm, b.positionMm)) < slackMm && Math.hypot(...minus(a.targetMm, b.targetMm)) < slackMm;
}

/** Whether a view moved no further than a press that slips: about 3 px on a slide 500 px high. */
export function nudgedByTap(from: Pose, to: Pose): boolean {
  const slipMm = Math.hypot(...minus(from.positionMm, from.targetMm)) * 0.002;
  return Math.hypot(...minus(from.positionMm, to.positionMm)) < slipMm && Math.hypot(...minus(from.targetMm, to.targetMm)) < slipMm;
}
