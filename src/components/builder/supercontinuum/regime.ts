// Closed-form estimates of the pulse and the fibre's length scales: what the
// spectrum will be is left to the propagation, but these say which regime a
// setting is in. Formulas as in Dudley, Genty and Coen, Rev. Mod. Phys. 78,
// 1135 (2006), Secs. V.B and VI.D.

import { beta2Fs2PerM, type FiberSpec } from "./fiber.ts";
import { SPEED_OF_LIGHT_NM_FS } from "./gnlse.ts";

/** Time–bandwidth product of a transform-limited Gaussian, 2 ln 2/π. */
const GAUSSIAN_TBP = (2 * Math.LN2) / Math.PI;
/** Peak power = this × energy / FWHM, for a Gaussian. */
const GAUSSIAN_PEAK = 2 * Math.sqrt(Math.LN2 / Math.PI);
/** Peak power = this × energy / FWHM, for a sech². */
const SECH_PEAK = 0.8814;
/** FWHM of a sech² pulse over its T₀. */
const SECH_FWHM = 2 * Math.log(1 + Math.SQRT2);

export type Regime = {
  energyNJ: number;
  transformLimitFs: number;
  /** Gaussian stretched by the GDD alone */
  stretchedFs: number;
  peakPowerW: number;
  /** what the fibre's dispersion undoes on its own, −β₂L */
  fiberUndoesFs2: number;
  beta2Fs2PerM: number;
  /** GDD left at the output with no nonlinearity */
  linearOutputGddFs2: number;
  nonlinearPhaseRad: number;
  /** soliton order of the pulse once compressed to its transform limit */
  solitonOrder: number;
  dispersionLengthMm: number;
  nonlinearLengthMm: number;
  fissionLengthMm: number;
  modulationInstabilityLengthMm: number;
};

export function regime({
  centreNm,
  fwhmNm,
  gddFs2,
  coupledPowerW,
  repRateHz,
  fiber,
}: {
  centreNm: number;
  fwhmNm: number;
  gddFs2: number;
  coupledPowerW: number;
  repRateHz: number;
  fiber: FiberSpec;
}): Regime {
  const energyJ = coupledPowerW / repRateHz;
  const transformLimitFs = (GAUSSIAN_TBP * centreNm ** 2) / (SPEED_OF_LIGHT_NM_FS * fwhmNm);
  const x = (4 * Math.LN2 * gddFs2) / transformLimitFs ** 2;
  const stretchedFs = transformLimitFs * Math.sqrt(1 + x * x);
  const peakPowerW = (GAUSSIAN_PEAK * energyJ) / (stretchedFs * 1e-15);
  const beta2 = beta2Fs2PerM(fiber, centreNm);
  const gamma = fiber.gammaPerWKm / 1000;

  const t0 = transformLimitFs / SECH_FWHM;
  const compressedPeakW = (SECH_PEAK * energyJ) / (transformLimitFs * 1e-15);
  const dispersionLengthM = (t0 * t0) / Math.abs(beta2);
  const nonlinearLengthM = 1 / (gamma * compressedPeakW);
  const solitonOrder = Math.sqrt(dispersionLengthM / nonlinearLengthM);

  return {
    energyNJ: energyJ * 1e9,
    transformLimitFs,
    stretchedFs,
    peakPowerW,
    fiberUndoesFs2: -beta2 * fiber.lengthM,
    beta2Fs2PerM: beta2,
    linearOutputGddFs2: gddFs2 + beta2 * fiber.lengthM,
    nonlinearPhaseRad: gamma * peakPowerW * fiber.lengthM,
    solitonOrder,
    dispersionLengthMm: dispersionLengthM * 1000,
    nonlinearLengthMm: nonlinearLengthM * 1000,
    fissionLengthMm: (dispersionLengthM / solitonOrder) * 1000,
    modulationInstabilityLengthMm: 16 * nonlinearLengthM * 1000,
  };
}
