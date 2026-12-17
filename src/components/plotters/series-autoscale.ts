import type { Bounds, Series } from "./figure-spec.ts";

export function autoscaleYBounds(
  series: Series,
  xBounds: Pick<Bounds, "xMin" | "xMax">,
  paddingPercent: number,
): Pick<Bounds, "yMin" | "yMax"> | null {
  let yMin = Infinity;
  let yMax = -Infinity;
  let fullMin = Infinity;
  let fullMax = -Infinity;
  for (const { x, y } of series.points) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    fullMin = Math.min(fullMin, y);
    fullMax = Math.max(fullMax, y);
    if (x >= xBounds.xMin && x <= xBounds.xMax) {
      yMin = Math.min(yMin, y);
      yMax = Math.max(yMax, y);
    }
  }
  // Gaps keep a useful scale rather than creating an empty or invalid axis.
  if (yMin === Infinity) { yMin = fullMin; yMax = fullMax; }
  if (yMin === Infinity) return null;

  const range = yMax - yMin;
  const padding = range === 0
    ? Math.max(Math.abs(yMin), 1) * Math.max(paddingPercent / 100, 0.01)
    : range * paddingPercent / 100;
  return { yMin: yMin - padding, yMax: yMax + padding };
}
