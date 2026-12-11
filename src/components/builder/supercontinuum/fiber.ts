// A solid-core supercontinuum fibre: its length, Kerr nonlinearity and
// dispersion. The dispersion parameter D(λ) is a cubic in λ through the two
// zero-dispersion wavelengths, scaled to D at a reference wavelength; its
// shape term sets the slope there and so β₃.

import { SPEED_OF_LIGHT_M_S } from "./glass.ts";

export type FiberSpec = {
  lengthM: number;
  gammaPerWKm: number;
  zdw1Nm: number;
  zdw2Nm: number;
  referenceNm: number;
  dAtReferencePsNmKm: number;
  /** b in D ∝ (λ − λ₁)(λ − λ₂)(1 + b(λ − λ_ref)) */
  shapePerNm: number;
};

/**
 * NKT's SCG-800 (femtoWHITE 800), 12 cm. D at 795 nm and the zero-dispersion
 * wavelengths are read off its data sheet; the shape term gives
 * β₃ ≈ +68,000 fs³/m at 795 nm, as the fit to the data-sheet curve does.
 */
export const SCG_800: FiberSpec = {
  lengthM: 0.12,
  gammaPerWKm: 95,
  zdw1Nm: 754,
  zdw2Nm: 1260,
  referenceNm: 795,
  dAtReferencePsNmKm: 25.3,
  shapePerNm: -0.00088,
};

// Outside this range the cubic is an extrapolation with no data behind it, so it is held flat.
const CLIP_NM = { min: 450, max: 2000 } as const;

export function dispersionPsNmKm(fiber: FiberSpec, lambdaNm: number): number {
  const l = Math.min(CLIP_NM.max, Math.max(CLIP_NM.min, lambdaNm));
  const { zdw1Nm: z1, zdw2Nm: z2, referenceNm: r } = fiber;
  const scale = fiber.dAtReferencePsNmKm / ((r - z1) * (r - z2));
  return scale * (l - z1) * (l - z2) * (1 + fiber.shapePerNm * (l - r));
}

/** β₂ = −λ²D/(2πc). D in ps/(nm km) is 10⁻⁶ s/m². */
export function beta2Fs2PerM(fiber: FiberSpec, lambdaNm: number): number {
  const l = Math.min(CLIP_NM.max, Math.max(CLIP_NM.min, lambdaNm)) * 1e-9;
  return ((-l * l * dispersionPsNmKm(fiber, lambdaNm) * 1e-6) / (2 * Math.PI * SPEED_OF_LIGHT_M_S)) * 1e30;
}

/** β₃ = dβ₂/dω, by a central difference in λ. */
export function beta3Fs3PerM(fiber: FiberSpec, lambdaNm: number): number {
  const h = 0.05;
  const slopePerM = (beta2Fs2PerM(fiber, lambdaNm + h) - beta2Fs2PerM(fiber, lambdaNm - h)) / (2 * h * 1e-9);
  const l = lambdaNm * 1e-9;
  // dλ/dω = −λ²/(2πc), in m·s; to fs
  return slopePerM * (-(l * l) / (2 * Math.PI * SPEED_OF_LIGHT_M_S)) * 1e15;
}
