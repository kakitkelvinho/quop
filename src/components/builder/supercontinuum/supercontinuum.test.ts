import assert from "node:assert/strict";
import test from "node:test";

import fc from "fast-check";

import { planFft } from "./fft.ts";
import { SCG_800, beta2Fs2PerM, beta3Fs3PerM, dispersionPsNmKm } from "./fiber.ts";
import { dispersionPerMm, findGlass, refractiveIndex, totalDispersion } from "./glass.ts";
import { bandPowerW, densityMwPerNm, simulate, type SimulationInput } from "./gnlse.ts";
import { parseSpectrum } from "./measured-spectrum.ts";
import { glassPresets } from "./presets.ts";
import { regime } from "./regime.ts";

const close = (actual: number, expected: number, relative: number, what = "") =>
  assert.ok(Math.abs(actual - expected) <= relative * Math.abs(expected), `${what} ${actual} is not within ${relative * 100}% of ${expected}`);

test("the FFT's inverse undoes it", () => {
  const fft = planFft(64);
  fc.assert(
    fc.property(fc.array(fc.double({ min: -1e3, max: 1e3, noNaN: true }), { minLength: 128, maxLength: 128 }), (values) => {
      const re = Float64Array.from(values.slice(0, 64));
      const im = Float64Array.from(values.slice(64));
      const original = [re.slice(), im.slice()];
      fft.forward(re, im);
      fft.inverse(re, im);
      for (let i = 0; i < 64; i++) {
        assert.ok(Math.abs(re[i] - original[0][i]) < 1e-9);
        assert.ok(Math.abs(im[i] - original[1][i]) < 1e-9);
      }
    }),
  );
});

test("the FFT matches the direct sum X_k = Σ x_n e^(−2πikn/N)", () => {
  const n = 16;
  const fft = planFft(n);
  const re = Float64Array.from({ length: n }, (_, i) => Math.sin(i) + i / 3);
  const im = Float64Array.from({ length: n }, (_, i) => Math.cos(2 * i));
  const [r0, i0] = [re.slice(), im.slice()];
  fft.forward(re, im);
  for (let k = 0; k < n; k++) {
    let sr = 0;
    let si = 0;
    for (let j = 0; j < n; j++) {
      const angle = (-2 * Math.PI * k * j) / n;
      sr += r0[j] * Math.cos(angle) - i0[j] * Math.sin(angle);
      si += r0[j] * Math.sin(angle) + i0[j] * Math.cos(angle);
    }
    assert.ok(Math.abs(re[k] - sr) < 1e-9 && Math.abs(im[k] - si) < 1e-9);
  }
});

test("glass indices and dispersion at 795 nm match the published fits", () => {
  // n, GDD in fs²/mm, TOD in fs³/mm, as worked out from the same fits elsewhere
  const expected: [string, number, number, number][] = [
    ["N-BK7", 1.511, 45, 32],
    ["N-SF1", 1.701, 150, 98],
    ["N-SF10", 1.712, 158, 103],
    ["fused-silica", 1.453, 37, 27],
    ["MgF2-o", 1.375, 20, 14],
    ["quartz-o", 1.538, 43, 31],
    ["calcite-e", 1.482, 41, 21],
  ];
  for (const [id, n, gdd, tod] of expected) {
    const glass = findGlass(id)!;
    close(refractiveIndex(glass, 0.795)!, n, 0.001, `${id} n`);
    const d = dispersionPerMm(glass, 795);
    close(d.gddFs2, gdd, 0.03, `${id} GDD`);
    close(d.todFs3, tod, 0.05, `${id} TOD`);
  }
});

test("10 mm of N-BK7 adds about 450 fs²", () => {
  const d = totalDispersion([{ id: "a", label: "", kind: "material", materialId: "N-BK7", thicknessMm: 10 }], 795);
  close(d.gddFs2, 450, 0.02);
});

test("the coupling kit's glass sums to 1,850–1,990 fs² and 1,210–1,300 fs³", () => {
  const kit = glassPresets().find((preset) => preset.id === "coupling-kit")!;
  const d = totalDispersion(kit.elements, 795);
  assert.ok(d.gddFs2 > 1850 && d.gddFs2 < 1990, `GDD ${d.gddFs2}`);
  assert.ok(d.todFs3 > 1210 && d.todFs3 < 1300, `TOD ${d.todFs3}`);
});

test("the SCG-800's dispersion: zero at both ZDWs, β₂ and β₃ at 795 nm", () => {
  assert.ok(Math.abs(dispersionPsNmKm(SCG_800, 754)) < 1e-9);
  assert.ok(Math.abs(dispersionPsNmKm(SCG_800, 1260)) < 1e-9);
  close(beta2Fs2PerM(SCG_800, 795), -8500, 0.01, "β₂");
  close(beta3Fs3PerM(SCG_800, 795), 68000, 0.01, "β₃");
  // anomalous between the zero-dispersion wavelengths, normal outside
  assert.ok(beta2Fs2PerM(SCG_800, 1000) < 0 && beta2Fs2PerM(SCG_800, 700) > 0);
});

test("the regime estimates for 20 mW through the kit's glass", () => {
  const r = regime({ centreNm: 795, fwhmNm: 55, gddFs2: 1920, coupledPowerW: 0.02, repRateHz: 80e6, fiber: SCG_800 });
  close(r.energyNJ, 0.25, 1e-9);
  close(r.transformLimitFs, 16.9, 0.02, "transform limit");
  assert.ok(r.stretchedFs > 300 && r.stretchedFs < 330, `stretched ${r.stretchedFs}`);
  assert.ok(r.fiberUndoesFs2 > 1000 && r.fiberUndoesFs2 < 1050);
  assert.ok(r.solitonOrder > 3 && r.solitonOrder < 5, `N ${r.solitonOrder}`);
});

const kitRun = (overrides: Partial<SimulationInput> = {}): SimulationInput => ({
  centreNm: 795,
  spectrum: { kind: "gaussian", fwhmNm: 55 },
  gddFs2: 1848,
  todFs3: 0.7 * 1848,
  coupledPowerW: 0.02,
  repRateHz: 80e6,
  fiber: SCG_800,
  points: 4096,
  tolerance: 1e-6,
  raman: true,
  selfSteepening: true,
  snapshots: 5,
  ...overrides,
});

test("with no nonlinearity the spectrum leaves the fibre unchanged", () => {
  const result = simulate(kitRun({ fiber: { ...SCG_800, gammaPerWKm: 0 }, points: 2048 }));
  const input = result.input.binPowersW.reduce((a, b) => a + b, 0);
  const output = result.output.binPowersW.reduce((a, b) => a + b, 0);
  close(output, input, 1e-6);
  for (let i = 0; i < result.input.binPowersW.length; i++) {
    assert.ok(Math.abs(result.output.binPowersW[i] - result.input.binPowersW[i]) < 1e-9 * input);
  }
});

test("glass with GDD alone stretches a Gaussian as T = T_TL √(1 + (4 ln2 GDD/T_TL²)²)", () => {
  const result = simulate(kitRun({ todFs3: 0, gddFs2: 1000, points: 2048, fiber: { ...SCG_800, lengthM: 1e-6 } }));
  const r = regime({ centreNm: 795, fwhmNm: 55, gddFs2: 1000, coupledPowerW: 0.02, repRateHz: 80e6, fiber: SCG_800 });
  // a Gaussian in frequency is a little off one in wavelength, so allow 2%
  close(result.inputFwhmFs, r.stretchedFs, 0.02, "FWHM");
  close(result.input.binPowersW.reduce((a, b) => a + b, 0), 0.02, 1e-6, "power");
});

test("the coupling kit at 20 mW puts 5–7 mW into 881–930 nm", () => {
  const result = simulate(kitRun());
  const stokes = bandPowerW(result.output, 881, 930) * 1000;
  assert.ok(stokes > 5 && stokes < 7, `881–930 nm: ${stokes} mW`);
  assert.ok(result.absorbedFraction < 1e-3);
  assert.equal(result.snapshots.length, 5);
  assert.equal(result.snapshots.at(-1)!.zM, SCG_800.lengthM);
});

test("too much glass leaves the pulse unbroadened", () => {
  const result = simulate(kitRun({ gddFs2: 6000, todFs3: 4200 }));
  assert.ok(bandPowerW(result.output, 881, 930) * 1000 < 0.5);
});

test("the smoothed density keeps the power", () => {
  const result = simulate(kitRun({ points: 2048, fiber: { ...SCG_800, lengthM: 0.01 } }));
  const raw = densityMwPerNm(result.output);
  const smooth = densityMwPerNm(result.output, result.output.binPowersW, 5);
  const integral = (density: Float64Array) => density.reduce((sum, d, i) => sum + d * result.output.binWidthsNm[i], 0);
  close(integral(smooth), integral(raw), 0.01);
});

test("a measured spectrum shaped like the Gaussian runs the same input", () => {
  const wavelengthsNm = Array.from({ length: 401 }, (_, i) => 600 + i);
  const nuWidth = 55 / 795 ** 2;
  const values = wavelengthsNm.map((l) => Math.exp((-4 * Math.LN2 * (1 / l - 1 / 795) ** 2) / nuWidth ** 2) / (l * l));
  const parsed = parseSpectrum(wavelengthsNm.map((l, i) => `${l}, ${values[i]}`).join("\n"))!;
  assert.ok(Math.abs(parsed.peakNm - 793) < 3);
  const measured = simulate(kitRun({ points: 2048, fiber: { ...SCG_800, lengthM: 1e-6 }, spectrum: { kind: "measured", ...parsed } }));
  const gaussian = simulate(kitRun({ points: 2048, fiber: { ...SCG_800, lengthM: 1e-6 } }));
  close(measured.inputFwhmFs, gaussian.inputFwhmFs, 0.01);
});

test("a spectrometer export parses with its header, in any separator", () => {
  const parsed = parseSpectrum("Wavelength (nm);Counts\n780;1\n790;4\n800\t10\n810 4\n820, 1\n");
  assert.ok(parsed);
  assert.equal(parsed.peakNm, 800);
  close(parsed.fwhmNm, 50 / 3, 1e-9);
  assert.equal(parseSpectrum("no numbers here"), null);
});
