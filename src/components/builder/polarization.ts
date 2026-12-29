import { add, cross, dot, length, normalize, scale, type Vec3 } from "./quaternion.ts";
import type { Complex } from "./jones.ts";

export type Field = [Complex, Complex, Complex];

const complex = (re: number, im = 0): Complex => ({ re, im });
const plus = (a: Complex, b: Complex): Complex => complex(a.re + b.re, a.im + b.im);
const times = (a: Complex, b: Complex): Complex => complex(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
const scaled = (a: Complex, factor: number): Complex => complex(a.re * factor, a.im * factor);
const magnitude2 = (a: Complex): number => a.re * a.re + a.im * a.im;
const phase = (radians: number): Complex => complex(Math.cos(radians), Math.sin(radians));

export function component(field: Field, axis: Vec3): Complex {
  return plus(plus(scaled(field[0], axis[0]), scaled(field[1], axis[1])), scaled(field[2], axis[2]));
}

export function along(axis: Vec3, amplitude: Complex): Field {
  return [scaled(amplitude, axis[0]), scaled(amplitude, axis[1]), scaled(amplitude, axis[2])];
}

function sum(a: Field, b: Field): Field {
  return [plus(a[0], b[0]), plus(a[1], b[1]), plus(a[2], b[2])];
}

function multiply(field: Field, factor: Complex): Field {
  return [times(field[0], factor), times(field[1], factor), times(field[2], factor)];
}

export function norm2(field: Field): number {
  return magnitude2(field[0]) + magnitude2(field[1]) + magnitude2(field[2]);
}

export function normalized(field: Field): Field {
  const value = norm2(field);
  if (!(value > 0)) throw new Error("polarization field must be nonzero");
  return multiply(field, complex(1 / Math.sqrt(value)));
}

export function sourceField(horizontal: Vec3, vertical: Vec3, angleDeg: number): Field {
  const angle = angleDeg * Math.PI / 180;
  return normalized(sum(along(horizontal, complex(Math.cos(angle))), along(vertical, complex(Math.sin(angle)))));
}

function transverseAxis(direction: Vec3, axis: Vec3): Vec3 {
  const projected = add(axis, scale(direction, -dot(axis, direction)));
  return length(projected) > 1e-10 ? normalize(projected) : normalize(cross(direction, Math.abs(direction[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1]));
}

function incidenceAxes(direction: Vec3, normal: Vec3): { s: Vec3; p: Vec3 } {
  const side = cross(direction, normal);
  const s = length(side) > 1e-10 ? normalize(side) : transverseAxis(direction, [0, 1, 0]);
  return { s, p: cross(s, direction) };
}

export function waveplateField(field: Field, direction: Vec3, fastAxis: Vec3, retardanceRad: number): Field {
  const fast = transverseAxis(direction, fastAxis);
  const slow = cross(direction, fast);
  return normalized(sum(
    along(fast, times(component(field, fast), phase(-retardanceRad / 2))),
    along(slow, times(component(field, slow), phase(retardanceRad / 2))),
  ));
}

export function polarizerField(field: Field, direction: Vec3, axis: Vec3): { field: Field | null; fraction: number } {
  const pass = transverseAxis(direction, axis);
  const projected = component(field, pass);
  const fraction = magnitude2(projected);
  return { field: fraction > 1e-12 ? normalized(along(pass, projected)) : null, fraction };
}

/**
 * Type-I frequency doubling: only the field along the crystal's axis converts, and the harmonic leaves crossed to it.
 * `efficiency` is the share converted of light polarized fully along the axis. The harmonic goes as the square of the
 * share along the axis, as it does of the intensity.
 */
export function doubledFields(field: Field, direction: Vec3, axis: Vec3, efficiency: number): {
  rest: { field: Field; fraction: number } | null;
  harmonic: { field: Field; fraction: number } | null;
} {
  const driving = transverseAxis(direction, axis);
  const crossed = cross(direction, driving);
  const amplitude = component(field, driving);
  const share = magnitude2(amplitude);
  const converted = efficiency * share * share;
  const rest = sum(
    along(driving, scaled(amplitude, Math.sqrt(1 - efficiency * share))),
    along(crossed, component(field, crossed)),
  );
  return {
    rest: 1 - converted > 1e-12 ? { field: normalized(rest), fraction: 1 - converted } : null,
    harmonic: converted > 1e-12 ? { field: along(crossed, complex(1)), fraction: converted } : null,
  };
}

/**
 * A mirror cancels the field along its glass, so S returns opposite to how it came. At normal incidence the
 * whole field then does, whatever its direction, and circular light changes hand. `phaseDeg` is on top of this.
 */
export function mirrorField(field: Field, incoming: Vec3, outgoing: Vec3, normal: Vec3, phaseDeg = 0): Field {
  const { s, p } = incidenceAxes(incoming, normal);
  const pOut = cross(s, outgoing);
  const half = phaseDeg * Math.PI / 360;
  return normalized(sum(
    along(s, scaled(times(component(field, s), phase(-half)), -1)),
    along(pOut, times(component(field, p), phase(half))),
  ));
}

export function pbsFields(field: Field, incoming: Vec3, normal: Vec3): {
  through: { field: Field; fraction: number } | null;
  reflected: { field: Field; fraction: number } | null;
} {
  const { s, p } = incidenceAxes(incoming, normal);
  const sAmplitude = component(field, s);
  const pAmplitude = component(field, p);
  const sPower = magnitude2(sAmplitude);
  const pPower = magnitude2(pAmplitude);
  return {
    through: pPower > 1e-12 ? { field: normalized(along(p, pAmplitude)), fraction: pPower } : null,
    reflected: sPower > 1e-12 ? { field: normalized(along(s, sAmplitude)), fraction: sPower } : null,
  };
}

function turnField(field: Field, axis: Vec3, angle: number): Field {
  const co = Math.cos(angle);
  const si = Math.sin(angle);
  const sideways: Field = [
    plus(scaled(field[2], axis[1]), scaled(field[1], -axis[2])),
    plus(scaled(field[0], axis[2]), scaled(field[2], -axis[0])),
    plus(scaled(field[1], axis[0]), scaled(field[0], -axis[1])),
  ];
  const axial = component(field, axis);
  return normalized([
    plus(plus(scaled(field[0], co), scaled(sideways[0], si)), scaled(axial, axis[0] * (1 - co))),
    plus(plus(scaled(field[1], co), scaled(sideways[1], si)), scaled(axial, axis[1] * (1 - co))),
    plus(plus(scaled(field[2], co), scaled(sideways[2], si)), scaled(axial, axis[2] * (1 - co))),
  ]);
}

export function transportField(field: Field, incoming: Vec3, outgoing: Vec3): Field {
  const turn = cross(incoming, outgoing);
  const sine = length(turn);
  if (sine < 1e-12) return field;
  return turnField(field, scale(turn, 1 / sine), Math.atan2(sine, dot(incoming, outgoing)));
}

export function faradayField(field: Field, direction: Vec3, magneticAxis: Vec3, angleDeg: number): Field {
  // A reverse-going beam gets the opposite angle about its own direction,
  // so both passes rotate in the same lab-frame sense.
  const angle = Math.sign(dot(direction, magneticAxis)) * angleDeg * Math.PI / 180;
  return turnField(field, direction, angle);
}

/** Linear light carries its angle in (-90, 90], from horizontal and positive when tilted up. */
export type PolarizationState =
  | { kind: "linear"; angleDeg: number }
  | { kind: "circular"; handedness: 1 | -1 }
  | { kind: "elliptical"; handedness: 1 | -1 };

export function polarizationState(field: Field, direction: Vec3): PolarizationState {
  const vertical = transverseAxis(direction, [0, 1, 0]);
  const horizontal = cross(vertical, direction);
  const h = component(field, horizontal);
  const v = component(field, vertical);
  const hPower = magnitude2(h);
  const vPower = magnitude2(v);
  const circularity = 2 * (h.re * v.im - h.im * v.re);
  if (hPower > 1 - 1e-6) return { kind: "linear", angleDeg: 0 };
  if (vPower > 1 - 1e-6) return { kind: "linear", angleDeg: 90 };
  const handedness = circularity > 0 ? 1 : -1;
  if (Math.abs(circularity) > 1 - 1e-6) return { kind: "circular", handedness };
  if (Math.abs(circularity) > 1e-6) return { kind: "elliptical", handedness };
  const diagonal = h.re * v.re + h.im * v.im;
  return { kind: "linear", angleDeg: Math.atan2(2 * diagonal, hPower - vPower) * 90 / Math.PI };
}

export function polarizationLabel(field: Field, direction: Vec3): string {
  const state = polarizationState(field, direction);
  if (state.kind !== "linear") return state.kind;
  const angle = Math.round(state.angleDeg);
  if (angle === 0) return "horizontal";
  if (angle === 90 || angle === -90) return "vertical";
  return `linear ${angle}°`;
}
