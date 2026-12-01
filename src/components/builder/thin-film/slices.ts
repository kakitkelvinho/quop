import type { LayerRow, Material, RepeatRow, Row } from "./model";

export type Slice = {
  /** id of the editor row (an inner layer's own id inside a repeat) this slice came from */
  rowId: string;
  material: Material;
  thicknessNm: number;
  topNm: number;
  isFilm: boolean;
  /** set on the first slice of each repeat copy, for the bracket label */
  repeatOf: { rowId: string; count: number; copy: number } | null;
};

export function toSlices(rows: Row[], filmMaterial: string): Slice[] {
  const out: Slice[] = [];
  let top = 0;
  const push = (layer: LayerRow, repeatOf: Slice["repeatOf"]) => {
    out.push({
      rowId: layer.id,
      material: layer.material,
      thicknessNm: layer.thicknessNm,
      topNm: top,
      isFilm: layer.material === filmMaterial,
      repeatOf,
    });
    top += layer.thicknessNm;
  };
  for (const row of rows) {
    if (row.kind === "layer") push(row, null);
    else
      for (let copy = 0; copy < row.count; copy++)
        row.layers.forEach((layer, i) => push(layer, i === 0 ? { rowId: row.id, count: row.count, copy } : null));
  }
  return out;
}

export function totalThicknessNm(slices: Slice[]): number {
  const last = slices[slices.length - 1];
  return last ? last.topNm + last.thicknessNm : 0;
}

/** The depth axis's tick spacing: a round length that gives about five ticks over the stack. */
export function tickStepNm(totalNm: number): number {
  if (totalNm <= 0) return 100;
  const target = totalNm / 5;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  return [1, 2, 5, 10].map((n) => n * magnitude).find((v) => v >= target) ?? magnitude;
}

export type RowLookup = { layer: LayerRow; block: RepeatRow | null };

export function findLayer(rows: Row[], layerId: string): RowLookup | null {
  for (const row of rows) {
    if (row.kind === "layer") {
      if (row.id === layerId) return { layer: row, block: null };
    } else {
      const layer = row.layers.find((l) => l.id === layerId);
      if (layer) return { layer, block: row };
    }
  }
  return null;
}

export function updateLayer(rows: Row[], layerId: string, patch: Partial<Pick<LayerRow, "material" | "thicknessNm">>): Row[] {
  const edit = (layer: LayerRow) => (layer.id === layerId ? { ...layer, ...patch } : layer);
  return rows.map((row) => (row.kind === "layer" ? edit(row) : { ...row, layers: row.layers.map(edit) }));
}

export function setRepeatCount(rows: Row[], blockId: string, count: number): Row[] {
  return rows.map((row) => (row.kind === "repeat" && row.id === blockId ? { ...row, count } : row));
}
