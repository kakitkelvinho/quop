/** A row of a scrolling sheet, in px down from the sheet's top with the sheet scrolled to its top. */
export type SheetRow = { topPx: number; bottomPx: number };

/**
 * The height, at most `capPx`, at which the sheet ends between rows, so no row is cut by its
 * edge: just under a row's foot, with up to `padEndPx` of room below it before the next row
 * begins. Null when every row fits under the cap, or when even the first row does not.
 */
export function wholeRowsHeightPx(rows: readonly SheetRow[], capPx: number, padEndPx: number): number | null {
  if (rows.every((row) => row.bottomPx + padEndPx <= capPx)) return null;
  let best: number | null = null;
  for (const { bottomPx } of rows) {
    // a row beside this one that reaches lower would be cut here
    if (rows.some((row) => row.topPx < bottomPx && row.bottomPx > bottomPx)) continue;
    const nextTopPx = Math.min(...rows.filter((row) => row.topPx >= bottomPx).map((row) => row.topPx));
    const cutPx = Math.min(bottomPx + padEndPx, nextTopPx);
    if (cutPx <= capPx && (best === null || cutPx > best)) best = cutPx;
  }
  return best;
}
