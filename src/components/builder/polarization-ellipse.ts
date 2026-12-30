import type { Field } from "./polarization.ts";
import { dot, length, scale, add, type Vec3 } from "./quaternion.ts";

export type PolarizationShape = "linear" | "elliptical";

/** below this minor-to-major ratio the light is drawn as linear */
const LINEAR_RATIO = 0.08;

export type PolarizationEllipse = {
  shape: PolarizationShape;
  /** the field's widest swing, unit length, across the beam */
  major: Vec3;
  /** the swing a quarter period later, scaled by minor/major; zero for linear light */
  minor: Vec3;
};

const re = (field: Field): Vec3 => [field[0].re, field[1].re, field[2].re];
const im = (field: Field): Vec3 => [field[0].im, field[1].im, field[2].im];

/**
 * The ellipse the real field traces, E(t) = Re(E e^{-iωt}) = a cos ωt + b sin ωt,
 * the sign convention polarization.ts uses (a slow axis gains phase). `major`
 * then `minor` follow the field's turning sense.
 */
export function polarizationEllipse(field: Field): PolarizationEllipse | null {
  const a = re(field);
  const b = im(field);
  const theta = 0.5 * Math.atan2(2 * dot(a, b), dot(a, a) - dot(b, b));
  const along = (angle: number): Vec3 => add(scale(a, Math.cos(angle)), scale(b, Math.sin(angle)));
  const major = along(theta);
  const minor = along(theta + Math.PI / 2);
  const majorLength = length(major);
  if (!(majorLength > 1e-9)) return null;
  const ratio = length(minor) / majorLength;
  if (ratio < LINEAR_RATIO) return { shape: "linear", major: scale(major, 1 / majorLength), minor: [0, 0, 0] };
  return { shape: "elliptical", major: scale(major, 1 / majorLength), minor: scale(minor, 1 / majorLength) };
}
