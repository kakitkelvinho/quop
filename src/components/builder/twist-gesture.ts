// Two-finger twist to turn the view, as maps do. A pinch or a two-finger pan
// always twists a little by accident, so the turn only engages once the
// fingers have twisted past a threshold; from then on it follows them
// exactly, starting from zero so the view doesn't jump by the threshold.

/** how far two fingers must twist before the view turns, rad (Google Maps uses about this) */
export const TWIST_ENGAGE_RAD = (12 * Math.PI) / 180;

export type ScreenPoint = { x: number; y: number };

/** The angle of the line from `a` to `b` on screen, rad, clockwise positive (screen y points down). */
export function touchAngleRad(a: ScreenPoint, b: ScreenPoint): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

/** An angle brought into (−π, π]. */
export function wrapRad(angle: number): number {
  const wrapped = angle - 2 * Math.PI * Math.floor((angle + Math.PI) / (2 * Math.PI));
  return wrapped === -Math.PI ? Math.PI : wrapped;
}

export type Twist = {
  /** the fingers' angle at the last step, rad */
  lastRad: number;
  /** how far they have twisted since they came down, rad */
  twistedRad: number;
  engaged: boolean;
};

export function startTwist(angleRad: number): Twist {
  return { lastRad: angleRad, twistedRad: 0, engaged: false };
}

/**
 * Follow the fingers to `angleRad`: the next twist, and how far to turn the
 * view this step, rad, clockwise on screen positive.
 */
export function stepTwist(twist: Twist, angleRad: number): { twist: Twist; turnRad: number } {
  const stepRad = wrapRad(angleRad - twist.lastRad);
  const twistedRad = twist.twistedRad + stepRad;
  if (twist.engaged) {
    return { twist: { lastRad: angleRad, twistedRad, engaged: true }, turnRad: stepRad };
  }
  if (Math.abs(twistedRad) < TWIST_ENGAGE_RAD) {
    return { twist: { lastRad: angleRad, twistedRad, engaged: false }, turnRad: 0 };
  }
  return {
    twist: { lastRad: angleRad, twistedRad, engaged: true },
    turnRad: twistedRad - Math.sign(twistedRad) * TWIST_ENGAGE_RAD,
  };
}
