import { gamma, omega0, type Params } from "./physics";

export type KnobId = "mass" | "damping" | "stiffness" | "drive" | "driveOmega" | "omega0" | "gamma";

export type Knob = {
  tex: string;
  name: string;
  min: number;
  max: number;
  step: number;
  get: (p: Params) => number;
  set: (p: Params, value: number) => Partial<Params>;
};

// omega0 and gamma are pressed like the terms are, but they change k and b with the mass held,
// because the mass moves both of them.
export const KNOBS: Record<KnobId, Knob> = {
  mass: { tex: "m", name: "mass", min: 0.3, max: 3, step: 0.01, get: (p) => p.mass, set: (_, v) => ({ mass: v }) },
  damping: { tex: "b", name: "damping", min: 0.02, max: 2, step: 0.01, get: (p) => p.damping, set: (_, v) => ({ damping: v }) },
  stiffness: { tex: "k", name: "spring constant", min: 0.2, max: 4, step: 0.01, get: (p) => p.stiffness, set: (_, v) => ({ stiffness: v }) },
  drive: { tex: "F", name: "drive strength", min: 0, max: 2, step: 0.01, get: (p) => p.drive, set: (_, v) => ({ drive: v }) },
  driveOmega: { tex: String.raw`\Omega`, name: "drive frequency", min: 0.05, max: 3, step: 0.01, get: (p) => p.driveOmega, set: (_, v) => ({ driveOmega: v }) },
  omega0: { tex: String.raw`\omega_0`, name: "resonance frequency", min: 0.3, max: 2.5, step: 0.01, get: omega0, set: (p, v) => ({ stiffness: p.mass * v * v }) },
  gamma: { tex: String.raw`\gamma`, name: "decay rate", min: 0.02, max: 1.5, step: 0.01, get: gamma, set: (p, v) => ({ damping: 2 * p.mass * v }) },
};
