/**
 * Gaussian beam propagation by the complex beam parameter (Kogelnik & Li):
 * q = z + i·z_R, and an ABCD system takes q to (Aq + B)/(Cq + D).
 * Pure: no React, no three.js, so the trace can rerun it on every frame of a drag.
 *
 * Only free space and a thin lens change q here. Every other optic is treated
 * as leaving the beam's size alone, and a beam is round: there is no astigmatism.
 * Millimetres throughout; `z` is signed distance past the waist.
 */

export type GaussianBeam = {
  /** distance from the waist to this plane, mm; negative while the beam is still converging */
  zMm: number;
  rayleighMm: number;
  /** the factor M² ≥ 1 by which the beam is worse than a perfect Gaussian; it sets how fast the beam spreads */
  m2: number;
  wavelengthMm: number;
};

export type GaussianLaser = {
  waistRadiusMm: number;
  wavelengthNm: number;
  m2: number;
  /** how far downstream of the laser's output face the waist lies; negative when the waist is inside the laser */
  waistOffsetMm: number;
};

const MM_PER_NM = 1e-6;

/** The beam at the laser's output face. */
export function gaussianFromLaser({ waistRadiusMm, wavelengthNm, m2, waistOffsetMm }: GaussianLaser): GaussianBeam {
  const wavelengthMm = wavelengthNm * MM_PER_NM;
  return {
    zMm: -waistOffsetMm,
    rayleighMm: (Math.PI * waistRadiusMm ** 2) / (m2 * wavelengthMm),
    m2,
    wavelengthMm,
  };
}

/** Free space: q → q + d. */
export function propagate(beam: GaussianBeam, distanceMm: number): GaussianBeam {
  return { ...beam, zMm: beam.zMm + distanceMm };
}

/** A thin lens, 1/q′ = 1/q − 1/f, in air on both sides. */
export function throughThinLens(beam: GaussianBeam, focalLengthMm: number): GaussianBeam {
  // q′ = q·f / (f − q), worked in parts: q = z + i·zR
  const re = focalLengthMm - beam.zMm;
  const im = -beam.rayleighMm;
  const norm = re * re + im * im;
  const numRe = beam.zMm * focalLengthMm;
  const numIm = beam.rayleighMm * focalLengthMm;
  return { ...beam, zMm: (numRe * re + numIm * im) / norm, rayleighMm: (numIm * re - numRe * im) / norm };
}

/**
 * The second harmonic made where the beam is: half the wavelength and the same wavefronts. The harmonic follows the
 * intensity squared, so it is √2 narrower everywhere, which with λ/2 leaves z and the Rayleigh range as they were.
 */
export function doubled(beam: GaussianBeam): GaussianBeam {
  return { ...beam, wavelengthMm: beam.wavelengthMm / 2 };
}

export function wavelengthNm(beam: GaussianBeam): number {
  return beam.wavelengthMm / MM_PER_NM;
}

/** The 1/e² intensity radius at this plane, mm. */
export function radiusMm(beam: GaussianBeam): number {
  return waistRadiusMm(beam) * Math.hypot(1, beam.zMm / beam.rayleighMm);
}

export function waistRadiusMm(beam: GaussianBeam): number {
  return Math.sqrt((beam.m2 * beam.wavelengthMm * beam.rayleighMm) / Math.PI);
}

/** The beam's radius `distanceMm` further on. */
export function radiusAfterMm(beam: GaussianBeam, distanceMm: number): number {
  return radiusMm(propagate(beam, distanceMm));
}

/** The share of a round Gaussian's power that gets through a round hole of `apertureRadiusMm`, centred. */
export function fractionThroughCircle(beamRadiusMm: number, apertureRadiusMm: number): number {
  return 1 - Math.exp((-2 * apertureRadiusMm ** 2) / beamRadiusMm ** 2);
}

/**
 * The share of a round Gaussian's power on the near side of a straight edge `clearanceMm` from its centre:
 * ½·erfc(−√2·d/w), so half of it when the edge cuts the centre.
 */
export function fractionPastEdge(beamRadiusMm: number, clearanceMm: number): number {
  return (1 + erf((Math.SQRT2 * clearanceMm) / beamRadiusMm)) / 2;
}

/** Abramowitz & Stegun 7.1.26, good to 1.5e-7. */
function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const tail = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return Math.sign(x) * (1 - tail * Math.exp(-x * x));
}
