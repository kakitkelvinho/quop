export type MeasuredPoint = { lambda_nm: number; R: number };

/**
 * A white-light reflectance export: two numeric columns, wavelength in nm then
 * normalized R. Percent is told from a fraction by its size, since a
 * normalized R above 1.5 can only be a percentage. Header lines are skipped.
 */
export function parseMeasuredCsv(text: string): MeasuredPoint[] | null {
  const points: MeasuredPoint[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.trim().split(/[\s,;]+/).map(Number);
    if (cells.length >= 2 && Number.isFinite(cells[0]) && Number.isFinite(cells[1]) && line.trim() !== "") {
      points.push({ lambda_nm: cells[0], R: cells[1] });
    }
  }
  if (points.length < 2) return null;
  const percent = Math.max(...points.map((p) => p.R)) > 1.5;
  return points
    .map((p) => ({ lambda_nm: p.lambda_nm, R: percent ? p.R / 100 : p.R }))
    .sort((a, b) => a.lambda_nm - b.lambda_nm);
}
