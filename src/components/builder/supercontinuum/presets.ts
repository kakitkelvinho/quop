import type { GlassElement } from "./glass.ts";

export type Band = { id: string; label: string; fromNm: number; toNm: number };

export const DEFAULT_BANDS: Band[] = [
  { id: "b1", label: "Stokes", fromNm: 881, toNm: 930 },
  { id: "b2", label: "Above the Stokes", fromNm: 930, toNm: 980 },
];

export type GlassPreset = { id: string; label: string; elements: GlassElement[] };

let nextId = 0;
export const newElementId = () => `g${nextId++}`;

const material = (label: string, materialId: string, thicknessMm: number): GlassElement => ({
  id: newElementId(),
  label,
  kind: "material",
  materialId,
  thicknessMm,
});
const custom = (label: string, gddFs2: number, todFs3: number): GlassElement => ({
  id: newElementId(),
  label,
  kind: "custom",
  gddFs2,
  todFs3,
});

// Zero-order wave plates are air-spaced quartz and MgF₂; 1.5 mm of each is
// the middle of the 2–4 mm per plate assumed when no thickness is published.
const wavePlate = (label: string) => [material(`${label}: quartz`, "quartz-o", 1.5), material(`${label}: MgF₂`, "MgF2-o", 1.5)];

export function glassPresets(): GlassPreset[] {
  return [
    {
      id: "coupling-kit",
      label: "Coupling kit: two λ/2 plates, 10 mm cube, asphere",
      elements: [
        ...wavePlate("λ/2 plate 1"),
        material("Polarizing cube, 10 mm", "N-SF1", 10),
        ...wavePlate("λ/2 plate 2"),
        material("Coupling asphere, 1.9 mm centre", "D-ZLAF52LA", 1.9),
        custom("Laser's own chirp", 0, 0),
      ],
    },
    { id: "none", label: "No glass: transform-limited at the fibre", elements: [custom("Laser's own chirp", 0, 0)] },
  ];
}
