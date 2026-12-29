// Two fingers sliding up or down together tilt the view, as in Google Maps. The same two fingers
// can pinch, pan or twist, so the first few pixels decide which it is, and that holds until one lifts.

import type { ScreenPoint } from "./twist-gesture.ts";

export type Fingers = [ScreenPoint, ScreenPoint];

/** How far both fingers must slide before it can be a tilt, px. */
export const TILT_ENGAGE_PX = 10;
/** Once a finger has gone this far without it being a tilt, it is a pinch, a pan or a twist. */
export const TILT_GIVE_UP_PX = 30;
/** A slide this much steeper than it is wide goes up or down. */
const STEEPNESS = 2;
/** Fingers side by side: one above the other they pan, which keeps a two-finger pan up and down. */
const SIDE_BY_SIDE = 1;

const slope = (point: ScreenPoint) => Math.abs(point.y) / Math.max(Math.abs(point.x), 1e-9);
const between = (from: ScreenPoint, to: ScreenPoint): ScreenPoint => ({ x: to.x - from.x, y: to.y - from.y });

/** What two fingers are doing, from where they came down to where they are now. */
export function tiltIntent(start: Fingers, now: Fingers): "undecided" | "tilt" | "other" {
  if (slope(between(...start)) > SIDE_BY_SIDE) return "other";
  const slides = [between(start[0], now[0]), between(start[1], now[1])];
  const together = Math.sign(slides[0].y) === Math.sign(slides[1].y);
  const [shorter, longer] = slides.map(({ y }) => Math.abs(y)).sort((a, b) => a - b);
  if (together && shorter >= TILT_ENGAGE_PX && longer <= 2 * shorter && slides.every((slide) => slope(slide) >= STEEPNESS)) return "tilt";
  return slides.some(({ x, y }) => Math.hypot(x, y) > TILT_GIVE_UP_PX) ? "other" : "undecided";
}

/** How far the fingers' midpoint slid, px, downwards positive. */
export function slideDownPx(from: Fingers, to: Fingers): number {
  return (to[0].y + to[1].y - from[0].y - from[1].y) / 2;
}

/** The camera's angle from straight above, rad, after a slide: up lowers it towards the table's side, down raises it. */
export function tiltedRad(polarRad: number, slidePx: number, heightPx: number, maxPolarRad: number): number {
  return Math.min(maxPolarRad, Math.max(MIN_POLAR_RAD, polarRad - (Math.PI * slidePx) / heightPx));
}

/** Straight above, short of the pole, where which way is up on screen would be lost. */
const MIN_POLAR_RAD = 1e-4;
