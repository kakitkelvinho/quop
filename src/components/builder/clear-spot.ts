/** How far, in grid steps, a part picked on a touch screen looks for a free spot before it gives up. */
export const CLEAR_SPOT_MAX_STEPS = 20;

/**
 * Where a part added at (xMm, zMm) can stand without landing on another: that spot, or else the
 * first one stepping `stepMm` along +X that has no part within `stepMm` in both X and Z. After
 * `CLEAR_SPOT_MAX_STEPS` steps it gives up and returns the last spot tried.
 */
export function clearSpot(
  others: ReadonlyArray<{ position: readonly number[] }>,
  xMm: number,
  zMm: number,
  stepMm: number,
): [number, number] {
  const taken = (x: number) =>
    others.some((part) => Math.abs(part.position[0] - x) < stepMm && Math.abs(part.position[2] - zMm) < stepMm);
  let x = xMm;
  for (let step = 0; step < CLEAR_SPOT_MAX_STEPS && taken(x); step += 1) x += stepMm;
  return [x, zMm];
}
