// The dispersion of the glass a pulse crosses before the fibre: each
// element's group delay dispersion (GDD) and third-order dispersion (TOD) at
// the pulse's centre wavelength, from published refractive-index fits.

export const SPEED_OF_LIGHT_M_S = 299_792_458;

/** n²(λ) − 1 = Σ Bᵢλ²/(λ² − Cᵢ), λ in µm (Schott's form). */
type SellmeierTerms = { kind: "sellmeier"; b: readonly number[]; c: readonly number[] };
/** n²(λ) = A + Bλ²/(λ² − C) + Dλ²/(λ² − E), λ in µm (Ghosh's form for crystals). */
type GhoshTerms = { kind: "ghosh"; a: number; b: number; c: number; d: number; e: number };
/**
 * A material with no index fit here: its GDD and TOD per mm, valid only near
 * the wavelength they were worked out at.
 */
type FixedTerms = { kind: "fixed"; gddFs2PerMm: number; todFs3PerMm: number; atNm: number };

export type GlassMaterial = { id: string; label: string; source: string; terms: SellmeierTerms | GhoshTerms | FixedTerms };

export const GLASSES: readonly GlassMaterial[] = [
  {
    id: "N-BK7",
    label: "N-BK7",
    source: "Schott",
    terms: { kind: "sellmeier", b: [1.03961212, 0.231792344, 1.01046945], c: [0.00600069867, 0.0200179144, 103.560653] },
  },
  {
    id: "fused-silica",
    label: "Fused silica",
    source: "Malitson 1965",
    terms: { kind: "sellmeier", b: [0.6961663, 0.4079426, 0.8974794], c: [0.0684043 ** 2, 0.1162414 ** 2, 9.896161 ** 2] },
  },
  {
    id: "N-SF1",
    label: "N-SF1",
    source: "Schott",
    terms: { kind: "sellmeier", b: [1.60865158, 0.237725916, 1.51530653], c: [0.0119654879, 0.0590589722, 135.521676] },
  },
  {
    id: "N-SF10",
    label: "N-SF10",
    source: "Schott",
    terms: { kind: "sellmeier", b: [1.62153902, 0.256287842, 1.64447552], c: [0.0122241457, 0.0595736775, 147.468793] },
  },
  {
    id: "MgF2-o",
    label: "MgF₂ (ordinary)",
    source: "Dodge 1984",
    terms: { kind: "sellmeier", b: [0.48755108, 0.39875031, 2.3120353], c: [0.04338408 ** 2, 0.09461442 ** 2, 23.793604 ** 2] },
  },
  {
    id: "quartz-o",
    label: "Crystal quartz (ordinary)",
    source: "Ghosh 1999",
    terms: { kind: "ghosh", a: 1.28604141, b: 1.07044083, c: 1.00585997e-2, d: 1.10202242, e: 100 },
  },
  {
    id: "calcite-e",
    label: "Calcite (extraordinary)",
    source: "Ghosh 1999",
    terms: { kind: "ghosh", a: 1.35859695, b: 0.8242783, c: 1.06689543e-2, d: 0.14429128, e: 120 },
  },
  {
    id: "D-ZLAF52LA",
    label: "D-ZLAF52LA",
    source: "CDGM, via refractiveindex.info; per mm at 795 nm",
    terms: { kind: "fixed", gddFs2PerMm: 122, todFs3PerMm: 76, atNm: 795 },
  },
  {
    id: "TGG",
    label: "TGG",
    source: "Franta et al., via refractiveindex.info; per mm at 795 nm",
    terms: { kind: "fixed", gddFs2PerMm: 170, todFs3PerMm: 94, atNm: 795 },
  },
];

export function findGlass(id: string): GlassMaterial | undefined {
  return GLASSES.find((glass) => glass.id === id);
}

/** Refractive index at λ in µm; null for a material stored only as GDD and TOD. */
export function refractiveIndex(material: GlassMaterial, lambdaUm: number): number | null {
  const t = material.terms;
  const l2 = lambdaUm * lambdaUm;
  if (t.kind === "sellmeier") {
    let n2 = 1;
    for (let i = 0; i < t.b.length; i++) n2 += (t.b[i] * l2) / (l2 - t.c[i]);
    return Math.sqrt(n2);
  }
  if (t.kind === "ghosh") return Math.sqrt(t.a + (t.b * l2) / (l2 - t.c) + (t.d * l2) / (l2 - t.e));
  return null;
}

export type Dispersion = { gddFs2: number; todFs3: number };

/**
 * GDD and TOD of 1 mm of the material at λ:
 * GDD = λ³/(2πc²) n″, TOD = −λ⁴/(4π²c³) (3n″ + λn‴), from finite differences of n(λ).
 */
export function dispersionPerMm(material: GlassMaterial, lambdaNm: number): Dispersion {
  const t = material.terms;
  if (t.kind === "fixed") return { gddFs2: t.gddFs2PerMm, todFs3: t.todFs3PerMm };
  const l = lambdaNm / 1000;
  const h = 0.004;
  const n = (x: number) => refractiveIndex(material, x) as number;
  const [m2, m1, p0, p1, p2] = [n(l - 2 * h), n(l - h), n(l), n(l + h), n(l + 2 * h)];
  const second = (-m2 + 16 * m1 - 30 * p0 + 16 * p1 - p2) / (12 * h * h);
  const third = (-m2 + 2 * m1 - 2 * p1 + p2) / (2 * h ** 3);
  // n″ in µm⁻², n‴ in µm⁻³; lengths to metres, then s² and s³ to fs² and fs³
  const lambdaM = l * 1e-6;
  const secondM = second * 1e12;
  const thirdM = third * 1e18;
  const lengthM = 1e-3;
  const c = SPEED_OF_LIGHT_M_S;
  const gdd = ((lambdaM ** 3 * lengthM) / (2 * Math.PI * c * c)) * secondM;
  const tod = -((lambdaM ** 4 * lengthM) / (4 * Math.PI ** 2 * c ** 3)) * (3 * secondM + lambdaM * thirdM);
  return { gddFs2: gdd * 1e30, todFs3: tod * 1e45 };
}

/**
 * One thing in the beam before the fibre: a thickness of a material, or a
 * GDD and TOD typed straight in (an objective, a prism pair, the laser's own chirp).
 */
export type GlassElement =
  | { id: string; label: string; kind: "material"; materialId: string; thicknessMm: number }
  | { id: string; label: string; kind: "custom"; gddFs2: number; todFs3: number };

export function elementDispersion(element: GlassElement, lambdaNm: number): Dispersion | null {
  if (element.kind === "custom") return { gddFs2: element.gddFs2, todFs3: element.todFs3 };
  const material = findGlass(element.materialId);
  if (!material) return null;
  const perMm = dispersionPerMm(material, lambdaNm);
  return { gddFs2: perMm.gddFs2 * element.thicknessMm, todFs3: perMm.todFs3 * element.thicknessMm };
}

export function totalDispersion(elements: readonly GlassElement[], lambdaNm: number): Dispersion {
  let gddFs2 = 0;
  let todFs3 = 0;
  for (const element of elements) {
    const d = elementDispersion(element, lambdaNm);
    if (!d) continue;
    gddFs2 += d.gddFs2;
    todFs3 += d.todFs3;
  }
  return { gddFs2, todFs3 };
}
