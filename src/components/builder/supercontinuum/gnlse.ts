// The generalized nonlinear Schrödinger equation for a pulse in a fibre,
// solved in the frequency domain by the fourth-order Runge–Kutta method in the
// interaction picture (Hult, J. Lightwave Technol. 25, 3770, 2007), with the
// step size set by photon-number conservation (Heidt, J. Lightwave Technol.
// 27, 3984, 2009). The equation and the Raman response follow Dudley, Genty
// and Coen, Rev. Mod. Phys. 78, 1135 (2006).
//
// Units: time in fs, angular frequency in rad/fs, length in m, power in W, the
// envelope A in √W. The field is Σ Ã(Ω) e^{i(β(ω)z − ωt)}, so a spectral phase
// +GDD·Ω²/2 is the chirp of ordinary glass, opposite in sign to the fibre's β₂L.

import { planFft } from "./fft.ts";
import { beta2Fs2PerM, type FiberSpec } from "./fiber.ts";

export const SPEED_OF_LIGHT_NM_FS = 299.792458;

/** The frequency grid spans 1,024 THz, so it reaches 337 nm with a 795 nm centre. */
export const TIME_STEP_FS = 1000 / 1024;

export type InputSpectrum =
  | { kind: "gaussian"; fwhmNm: number }
  /** a measured spectrum: power per unit wavelength, any scale, on ascending wavelengths */
  | { kind: "measured"; wavelengthsNm: readonly number[]; values: readonly number[] };

export type SimulationInput = {
  centreNm: number;
  spectrum: InputSpectrum;
  gddFs2: number;
  todFs3: number;
  coupledPowerW: number;
  repRateHz: number;
  fiber: FiberSpec;
  /** a power of two; the time window is points × TIME_STEP_FS */
  points: number;
  /** relative photon-number error per step: a step above 2× this is redone at half the length */
  tolerance: number;
  raman: boolean;
  selfSteepening: boolean;
  /** spectra kept along the fibre, evenly spaced in z, the input and output included */
  snapshots: number;
};

export type Spectrum = {
  /** bin centres, ascending */
  wavelengthsNm: Float64Array;
  /** each bin's width in wavelength */
  binWidthsNm: Float64Array;
  /** average power in each bin, in W */
  binPowersW: Float64Array;
};

export type SimulationResult = {
  input: Spectrum;
  output: Spectrum;
  /** z of each snapshot, in m, and its bin powers on the output's bins */
  snapshots: { zM: number; binPowersW: Float64Array }[];
  /** the pulse entering the fibre, from |A(0, T)|² */
  inputFwhmFs: number;
  inputPeakPowerW: number;
  steps: number;
  rejectedSteps: number;
  /** share of the photons that reached the absorbing edges of the grid */
  absorbedFraction: number;
};

// Silica's Raman response as a damped oscillator (Blow and Wood 1989).
const RAMAN_FRACTION = 0.18;
const RAMAN_TAU1_FS = 12.2;
const RAMAN_TAU2_FS = 32;

// Light past these is taken out of the grid before it wraps round to the other end.
const ABSORB_BELOW_NM = 470;
const ABSORB_ABOVE_NM = 1900;
const ABSORB_PER_M = 200;

// Kept bins: between these, at positive frequencies.
const KEEP_NM = { min: 350, max: 2400 } as const;

export type Progress = (fractionDone: number) => void;

export function simulate(input: SimulationInput, onProgress?: Progress): SimulationResult {
  const n = input.points;
  const fft = planFft(n);
  const dt = TIME_STEP_FS;
  const omega0 = (2 * Math.PI * SPEED_OF_LIGHT_NM_FS) / input.centreNm;
  const lengthM = input.fiber.lengthM;
  const gamma = input.fiber.gammaPerWKm / 1000;

  // Ω in FFT order; ω = ω₀ + Ω
  const detuning = new Float64Array(n);
  for (let k = 0; k < n; k++) detuning[k] = ((2 * Math.PI) / (n * dt)) * (k < n / 2 ? k : k - n);
  const omega = detuning.map((d) => omega0 + d);
  const lambdaNm = omega.map((w) => (w > 0 ? (2 * Math.PI * SPEED_OF_LIGHT_NM_FS) / w : Infinity));

  const linearPhase = dispersionOperator(input.fiber, detuning, lambdaNm);
  const loss = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const l = lambdaNm[k];
    if (!(l > ABSORB_BELOW_NM && l < ABSORB_ABOVE_NM)) loss[k] = ABSORB_PER_M;
  }
  const steepening = omega.map((w) => (input.selfSteepening ? w / omega0 : 1));

  // Raman kernel, causal on the wrapped time grid, summing to 1
  const ramanRe = new Float64Array(n);
  const ramanIm = new Float64Array(n);
  if (input.raman) {
    let sum = 0;
    for (let i = 0; i < n / 2; i++) {
      const t = i * dt;
      ramanRe[i] = Math.exp(-t / RAMAN_TAU2_FS) * Math.sin(t / RAMAN_TAU1_FS);
      sum += ramanRe[i];
    }
    for (let i = 0; i < n; i++) ramanRe[i] /= sum;
    fft.forward(ramanRe, ramanIm);
  }

  // input spectrum, chirped by the glass, scaled to the pulse energy
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const spectralIntensity = inputSpectralIntensity(input, omega, lambdaNm);
  for (let k = 0; k < n; k++) {
    const amplitude = Math.sqrt(spectralIntensity[k]);
    const d = detuning[k];
    const phase = (input.gddFs2 / 2) * d * d + (input.todFs3 / 6) * d * d * d;
    re[k] = amplitude * Math.cos(phase);
    im[k] = amplitude * Math.sin(phase);
  }
  // E = N dt Σ|Ã|², with Ã the inverse transform of A; dt in s for joules
  const energyJ = input.coupledPowerW / input.repRateHz;
  const binEnergy = (r: number, i: number) => n * dt * 1e-15 * (r * r + i * i);
  let total = 0;
  for (let k = 0; k < n; k++) total += binEnergy(re[k], im[k]);
  const scale = total > 0 ? Math.sqrt(energyJ / total) : 0;
  for (let k = 0; k < n; k++) {
    re[k] *= scale;
    im[k] *= scale;
  }

  const kept: number[] = [];
  for (let k = 0; k < n; k++) if (lambdaNm[k] >= KEEP_NM.min && lambdaNm[k] <= KEEP_NM.max) kept.push(k);
  kept.sort((a, b) => lambdaNm[a] - lambdaNm[b]);
  const binWidthsNm = new Float64Array(kept.map((k) => (lambdaNm[k] ** 2 * (2 * Math.PI)) / (n * dt) / (2 * Math.PI * SPEED_OF_LIGHT_NM_FS)));
  const wavelengthsNm = new Float64Array(kept.map((k) => lambdaNm[k]));
  const binPowers = (r: Float64Array, i: Float64Array) =>
    new Float64Array(kept.map((k) => binEnergy(r[k], i[k]) * input.repRateHz));

  const pulse = timeProfile(re, im, fft);

  // the nonlinear operator N̂(Ã) = iγ(ω/ω₀) F{A ∫R(T′)|A(T − T′)|² dT′}
  const tr = new Float64Array(n);
  const ti = new Float64Array(n);
  const ir = new Float64Array(n);
  const ii = new Float64Array(n);
  function nonlinear(srcRe: Float64Array, srcIm: Float64Array, outRe: Float64Array, outIm: Float64Array, h: number) {
    tr.set(srcRe);
    ti.set(srcIm);
    fft.forward(tr, ti);
    for (let i = 0; i < n; i++) {
      ir[i] = tr[i] * tr[i] + ti[i] * ti[i];
      ii[i] = 0;
    }
    if (input.raman) {
      const kerr = ir.slice();
      fft.forward(ir, ii);
      for (let i = 0; i < n; i++) {
        const a = ir[i] * ramanRe[i] - ii[i] * ramanIm[i];
        const b = ir[i] * ramanIm[i] + ii[i] * ramanRe[i];
        ir[i] = a;
        ii[i] = b;
      }
      fft.inverse(ir, ii);
      for (let i = 0; i < n; i++) ir[i] = (1 - RAMAN_FRACTION) * kerr[i] + RAMAN_FRACTION * ir[i];
    }
    for (let i = 0; i < n; i++) {
      tr[i] *= ir[i];
      ti[i] *= ir[i];
    }
    fft.inverse(tr, ti);
    for (let k = 0; k < n; k++) {
      // h·iγs·(x + iy) = h·γs·(−y + ix)
      const f = h * gamma * steepening[k];
      outRe[k] = -f * ti[k];
      outIm[k] = f * tr[k];
    }
  }

  const photons = (r: Float64Array, i: Float64Array) => {
    let sum = 0;
    for (let k = 0; k < n; k++) if (omega[k] > 0) sum += (r[k] * r[k] + i[k] * i[k]) / omega[k];
    return sum;
  };

  const halfRe = new Float64Array(n);
  const halfIm = new Float64Array(n);
  const aiRe = new Float64Array(n);
  const aiIm = new Float64Array(n);
  const k1r = new Float64Array(n);
  const k1i = new Float64Array(n);
  const k2r = new Float64Array(n);
  const k2i = new Float64Array(n);
  const k3r = new Float64Array(n);
  const k3i = new Float64Array(n);
  const k4r = new Float64Array(n);
  const k4i = new Float64Array(n);
  const sr = new Float64Array(n);
  const si = new Float64Array(n);
  const nextRe = new Float64Array(n);
  const nextIm = new Float64Array(n);

  // e^{L̂h/2}, L̂ = iD − α/2
  function halfStep(h: number) {
    for (let k = 0; k < n; k++) {
      const decay = Math.exp((-loss[k] * h) / 4);
      const phase = (linearPhase[k] * h) / 2;
      halfRe[k] = decay * Math.cos(phase);
      halfIm[k] = decay * Math.sin(phase);
    }
  }
  const applyHalf = (r: Float64Array, i: Float64Array, outR: Float64Array, outI: Float64Array) => {
    for (let k = 0; k < n; k++) {
      const a = r[k] * halfRe[k] - i[k] * halfIm[k];
      const b = r[k] * halfIm[k] + i[k] * halfRe[k];
      outR[k] = a;
      outI[k] = b;
    }
  };

  function rk4ip(h: number) {
    halfStep(h);
    applyHalf(re, im, aiRe, aiIm);
    nonlinear(re, im, k1r, k1i, h);
    applyHalf(k1r, k1i, k1r, k1i);
    for (let k = 0; k < n; k++) {
      sr[k] = aiRe[k] + k1r[k] / 2;
      si[k] = aiIm[k] + k1i[k] / 2;
    }
    nonlinear(sr, si, k2r, k2i, h);
    for (let k = 0; k < n; k++) {
      sr[k] = aiRe[k] + k2r[k] / 2;
      si[k] = aiIm[k] + k2i[k] / 2;
    }
    nonlinear(sr, si, k3r, k3i, h);
    for (let k = 0; k < n; k++) {
      sr[k] = aiRe[k] + k3r[k];
      si[k] = aiIm[k] + k3i[k];
    }
    applyHalf(sr, si, sr, si);
    nonlinear(sr, si, k4r, k4i, h);
    for (let k = 0; k < n; k++) {
      sr[k] = aiRe[k] + k1r[k] / 6 + k2r[k] / 3 + k3r[k] / 3;
      si[k] = aiIm[k] + k1i[k] / 6 + k2i[k] / 3 + k3i[k] / 3;
    }
    applyHalf(sr, si, nextRe, nextIm);
    for (let k = 0; k < n; k++) {
      nextRe[k] += k4r[k] / 6;
      nextIm[k] += k4i[k] / 6;
    }
  }

  const inputSpectrum: Spectrum = { wavelengthsNm, binWidthsNm, binPowersW: binPowers(re, im) };
  const snapshotCount = Math.max(2, input.snapshots);
  const snapshotAt = Array.from({ length: snapshotCount }, (_, i) => (i * lengthM) / (snapshotCount - 1));
  const snapshots = [{ zM: 0, binPowersW: inputSpectrum.binPowersW }];
  let nextSnapshot = 1;

  const startPhotons = photons(re, im);
  let absorbedPhotons = 0;
  let z = 0;
  let h = 10e-6;
  const maxStep = lengthM / 200;
  let steps = 0;
  let rejected = 0;
  while (z < lengthM - 1e-12) {
    const target = snapshotAt[nextSnapshot] ?? lengthM;
    const step = Math.min(h, maxStep, target - z);
    const before = photons(re, im);
    let expectedLoss = 0;
    for (let k = 0; k < n; k++) {
      if (loss[k] > 0 && omega[k] > 0) expectedLoss += ((re[k] ** 2 + im[k] ** 2) * (1 - Math.exp(-loss[k] * step))) / omega[k];
    }
    rk4ip(step);
    const after = photons(nextRe, nextIm);
    const error = before > 0 ? Math.abs((after - before + expectedLoss) / before) : 0;
    if (error > 2 * input.tolerance && step > 1e-9) {
      h = step / 2;
      rejected++;
      continue;
    }
    re.set(nextRe);
    im.set(nextIm);
    absorbedPhotons += expectedLoss;
    z += step;
    steps++;
    if (error < input.tolerance / 2) h = step * 2 ** 0.2;
    if (Math.abs(z - target) < 1e-12 && nextSnapshot < snapshotAt.length) {
      snapshots.push({ zM: z, binPowersW: binPowers(re, im) });
      nextSnapshot++;
    }
    onProgress?.(z / lengthM);
  }

  return {
    input: inputSpectrum,
    output: { wavelengthsNm, binWidthsNm, binPowersW: binPowers(re, im) },
    snapshots,
    inputFwhmFs: pulse.fwhmFs,
    inputPeakPowerW: pulse.peakW,
    steps,
    rejectedSteps: rejected,
    absorbedFraction: startPhotons > 0 ? absorbedPhotons / startPhotons : 0,
  };
}

/** β(ω) − β₀ − β₁Ω in 1/m: β₂(ω) integrated twice from ω₀, in FFT order. */
function dispersionOperator(fiber: FiberSpec, detuning: Float64Array, lambdaNm: Float64Array): Float64Array {
  const n = detuning.length;
  // ascending Ω is FFT order shifted by half
  const order = Array.from({ length: n }, (_, i) => (i + n / 2) % n);
  const beta2 = order.map((k) => beta2Fs2PerM(fiber, lambdaNm[k]));
  const d = (2 * Math.PI) / (n * TIME_STEP_FS);
  const slope = new Float64Array(n);
  const value = new Float64Array(n);
  const centre = n / 2;
  for (let i = centre + 1; i < n; i++) {
    slope[i] = slope[i - 1] + ((beta2[i] + beta2[i - 1]) / 2) * d;
    value[i] = value[i - 1] + ((slope[i] + slope[i - 1]) / 2) * d;
  }
  for (let i = centre - 1; i >= 0; i--) {
    slope[i] = slope[i + 1] - ((beta2[i] + beta2[i + 1]) / 2) * d;
    value[i] = value[i + 1] - ((slope[i] + slope[i + 1]) / 2) * d;
  }
  const out = new Float64Array(n);
  order.forEach((k, i) => (out[k] = value[i]));
  return out;
}

/** Power per unit angular frequency, any scale; λ² turns per-wavelength data into per-frequency. */
function inputSpectralIntensity(input: SimulationInput, omega: Float64Array, lambdaNm: Float64Array): Float64Array {
  const spectrum = input.spectrum;
  if (spectrum.kind === "gaussian") {
    const omega0 = (2 * Math.PI * SPEED_OF_LIGHT_NM_FS) / input.centreNm;
    const width = (2 * Math.PI * SPEED_OF_LIGHT_NM_FS * spectrum.fwhmNm) / input.centreNm ** 2;
    return omega.map((w) => Math.exp((-4 * Math.LN2 * (w - omega0) ** 2) / width ** 2));
  }
  const xs = spectrum.wavelengthsNm;
  const ys = spectrum.values;
  return lambdaNm.map((l) => {
    if (!(l >= xs[0] && l <= xs[xs.length - 1])) return 0;
    let hi = 1;
    while (xs[hi] < l) hi++;
    const lo = hi - 1;
    const t = xs[hi] === xs[lo] ? 0 : (l - xs[lo]) / (xs[hi] - xs[lo]);
    const value = ys[lo] + t * (ys[hi] - ys[lo]);
    return Math.max(0, value) * l * l;
  });
}

/** The intensity FWHM and peak power of the pulse whose spectrum is (re, im). */
function timeProfile(re: Float64Array, im: Float64Array, fft: ReturnType<typeof planFft>) {
  const n = re.length;
  const tr = re.slice();
  const ti = im.slice();
  fft.forward(tr, ti);
  const power = tr.map((r, i) => r * r + ti[i] * ti[i]);
  let peak = 0;
  for (let i = 1; i < n; i++) if (power[i] > power[peak]) peak = i;
  const half = power[peak] / 2;
  const edge = (direction: 1 | -1) => {
    for (let s = 1; s < n / 2; s++) {
      const a = power[(peak + direction * (s - 1) + n) % n];
      const b = power[(peak + direction * s + n) % n];
      if (b < half) return (s - 1 + (a - half) / (a - b)) * TIME_STEP_FS;
    }
    return (n / 2) * TIME_STEP_FS;
  };
  return { fwhmFs: edge(1) + edge(-1), peakW: power[peak] };
}

/** Average power between two wavelengths: the sum of the bins whose centres lie in it. */
export function bandPowerW(spectrum: { wavelengthsNm: Float64Array; binPowersW: Float64Array }, fromNm: number, toNm: number): number {
  let sum = 0;
  for (let i = 0; i < spectrum.wavelengthsNm.length; i++) {
    const l = spectrum.wavelengthsNm[i];
    if (l >= fromNm && l < toNm) sum += spectrum.binPowersW[i];
  }
  return sum;
}

/** Power per unit wavelength in mW/nm, smoothed with a Gaussian of the given FWHM (0: none). */
export function densityMwPerNm(spectrum: Spectrum, binPowersW: Float64Array = spectrum.binPowersW, smoothFwhmNm = 0): Float64Array {
  const raw = binPowersW.map((p, i) => (p * 1000) / spectrum.binWidthsNm[i]);
  if (!(smoothFwhmNm > 0)) return raw;
  const sigma = smoothFwhmNm / (2 * Math.sqrt(2 * Math.LN2));
  const x = spectrum.wavelengthsNm;
  const out = new Float64Array(raw.length);
  let lo = 0;
  for (let i = 0; i < raw.length; i++) {
    while (x[lo] < x[i] - 4 * sigma) lo++;
    let weight = 0;
    let sum = 0;
    for (let j = lo; j < raw.length && x[j] <= x[i] + 4 * sigma; j++) {
      const w = Math.exp(-((x[j] - x[i]) ** 2) / (2 * sigma * sigma)) * spectrum.binWidthsNm[j];
      weight += w;
      sum += w * raw[j];
    }
    out[i] = weight > 0 ? sum / weight : 0;
  }
  return out;
}
