export function tableStatus(count: number, skipped = 0, unit: "rows" | "points" = "rows") {
  return `${count} ${unit}${skipped > 0 ? ` · ${skipped} skipped` : ""}`;
}

export function formatFitsValue(value: number) {
  if (!Number.isFinite(value)) return "NaN";
  return Number(value.toPrecision(4)).toString();
}
