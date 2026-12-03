// m x'' + b x' + k x = F cos(Omega t), in units where the numbers are order one.
export type Params = {
  mass: number;
  damping: number;
  stiffness: number;
  drive: number;
  driveOmega: number;
};

/** Which of the spring, damping and drive terms are on; the mass term is always there. */
export type Terms = { spring: boolean; damping: boolean; drive: boolean };

export const ALL_TERMS: Terms = { spring: true, damping: true, drive: true };

export type SimState = { x: number; v: number; t: number };

export const DEFAULT_PARAMS: Params = { mass: 1, damping: 0.5, stiffness: 1, drive: 1, driveOmega: 0.8 };
export const OMEGA_MAX = 3;

export const omega0 = (p: Params) => Math.sqrt(p.stiffness / p.mass);

/** The amplitude decay rate: the HWHM of the resonance, since b = 2 m gamma. */
export const gamma = (p: Params) => p.damping / (2 * p.mass);

export const qualityFactor = (p: Params) => omega0(p) / (2 * gamma(p));

const BIG = 1e9;

export function amplitude(p: Params, terms: Terms, omega: number): number {
  const spring = terms.spring ? p.stiffness : 0;
  const drag = terms.damping ? p.damping * omega : 0;
  const a = p.drive / Math.hypot(spring - p.mass * omega ** 2, drag);
  return Math.min(a, BIG);
}

/** How far the mass lags the drive, 0 to pi. Undamped, it flips from 0 to pi at omega0 in one jump. */
export function phaseLag(p: Params, terms: Terms, omega: number): number {
  const spring = terms.spring ? p.stiffness : 0;
  const drag = terms.damping ? p.damping * omega : 0;
  return Math.atan2(drag, spring - p.mass * omega ** 2);
}

function accel(p: Params, terms: Terms, x: number, v: number, t: number): number {
  const spring = terms.spring ? p.stiffness : 0;
  const drag = terms.damping ? p.damping : 0;
  const push = terms.drive ? p.drive * Math.cos(p.driveOmega * t) : 0;
  return (push - drag * v - spring * x) / p.mass;
}

/** One RK4 step of length h, in place. */
export function step(s: SimState, p: Params, terms: Terms, h: number): void {
  const k1x = s.v;
  const k1v = accel(p, terms, s.x, s.v, s.t);
  const k2x = s.v + 0.5 * h * k1v;
  const k2v = accel(p, terms, s.x + 0.5 * h * k1x, k2x, s.t + 0.5 * h);
  const k3x = s.v + 0.5 * h * k2v;
  const k3v = accel(p, terms, s.x + 0.5 * h * k2x, k3x, s.t + 0.5 * h);
  const k4x = s.v + h * k3v;
  const k4v = accel(p, terms, s.x + h * k3x, k4x, s.t + h);
  s.x += (h / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
  s.v += (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
  s.t += h;
}
