import { stack, tmm, type Sample } from "quop-engine";

/** A name from the engine, a real n, or [n, k] where k > 0 absorbs (the engine's own spelling). */
export type Material = string | number | [number, number];

export const isCustom = (material: Material): material is number | [number, number] => typeof material !== "string";

export function indexParts(material: number | [number, number]): { n: number; k: number } {
  return typeof material === "number" ? { n: material, k: 0 } : { n: material[0], k: material[1] };
}

export const customIndex = (n: number, k: number): Material => (k > 0 ? [n, k] : n);

export const materialLabel = (material: Material): string =>
  typeof material === "string" ? material : Array.isArray(material) ? `n = ${material[0]}, k = ${material[1]}` : `n = ${material}`;

export type LayerRow = { kind: "layer"; id: string; material: Material; thicknessNm: number };
export type RepeatRow = { kind: "repeat"; id: string; count: number; layers: LayerRow[] };
export type Row = LayerRow | RepeatRow;

export type SampleSetup = { rows: Row[]; filmMaterial: string };

export const MATERIAL_NAMES = Object.keys(stack.MATERIALS);

export const SPECTRUM_RANGE_NM = { min: 350, max: 1000 } as const;

let nextId = 0;
export const newId = () => `r${nextId++}`;

const layer = (material: Material, thicknessNm: number): LayerRow => ({
  kind: "layer",
  id: newId(),
  material,
  thicknessNm,
});

const repeat = (count: number, layers: LayerRow[]): RepeatRow => ({
  kind: "repeat",
  id: newId(),
  count,
  layers,
});

/** quop-engine's examples/microcavity.json: 35 layers, the film is layer 14. */
export function microcavity(): SampleSetup {
  const pair = () => [layer("Ta2O5", 57.7), layer("SiO2", 83)];
  return {
    filmMaterial: "MeLPPP",
    rows: [
      repeat(6, pair()),
      layer("Ta2O5", 57.7),
      layer("SiO2", 50),
      layer("MeLPPP", 35),
      layer("SiO2", 50),
      repeat(9, pair()),
      layer("Ta2O5", 57.7),
    ],
  };
}

function specOf(row: LayerRow): [Material, number] {
  return [row.material, row.thicknessNm];
}

export function toSpec(rows: Row[]) {
  return {
    incident: "air",
    on: "glass",
    sample: rows.map((row) =>
      row.kind === "layer" ? specOf(row) : { repeat: row.count, layers: row.layers.map(specOf) },
    ),
  };
}

export type SpectrumPoint = { lambda_nm: number; R: number; T: number; A: number };

const COARSE_STEP_NM = 0.25;
const FINEST_STEP_NM = 0.02;
// a change in R larger than this between neighbours means a feature is hiding between them
const REFINE_JUMP = 0.01;

/**
 * R(λ), T(λ) and A(λ) over the range: a coarse grid, then bisected wherever R moves
 * faster than the grid can follow, so a 0.5 nm cavity dip costs only a few
 * hundred extra points instead of a fine step everywhere.
 */
export function sampleSpectrum(
  sample: Sample,
  minNm: number = SPECTRUM_RANGE_NM.min,
  maxNm: number = SPECTRUM_RANGE_NM.max,
): SpectrumPoint[] {
  const at = (lambda_nm: number): SpectrumPoint => ({
    lambda_nm,
    R: tmm.reflectance(sample, lambda_nm),
    T: tmm.transmittance(sample, lambda_nm),
    A: tmm.absorptance(sample, lambda_nm),
  });
  const out: SpectrumPoint[] = [];
  const refine = (a: SpectrumPoint, b: SpectrumPoint) => {
    if (b.lambda_nm - a.lambda_nm > FINEST_STEP_NM && Math.abs(b.R - a.R) > REFINE_JUMP) {
      const mid = at((a.lambda_nm + b.lambda_nm) / 2);
      refine(a, mid);
      out.push(mid);
      refine(mid, b);
    }
  };
  const count = Math.round((maxNm - minNm) / COARSE_STEP_NM);
  let previous = at(minNm);
  out.push(previous);
  for (let i = 1; i <= count; i++) {
    const next = at(minNm + i * COARSE_STEP_NM);
    refine(previous, next);
    out.push(next);
    previous = next;
  }
  return out;
}

export type Computed = { ok: true; points: SpectrumPoint[] } | { ok: false; error: string };

export function compute(setup: SampleSetup): Computed {
  try {
    const sample = stack.parseSample(toSpec(setup.rows));
    if (sample.layers.length === 0) return { ok: false, error: "Add a layer." };
    return { ok: true, points: sampleSpectrum(sample) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message.replace(/^\w+: /, "") : "Can't read this stack." };
  }
}

/** Layer count after repeats are expanded. */
export function layerCount(rows: Row[]): number {
  return rows.reduce((sum, row) => sum + (row.kind === "layer" ? 1 : row.count * row.layers.length), 0);
}
