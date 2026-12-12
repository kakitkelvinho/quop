export const MIN_SCALE_EXPONENT = -300;
export const MAX_SCALE_EXPONENT = 300;
export const SCALE_PRESETS = [-9, -6, -3, 0, 3, 6, 9] as const;

export function automaticScaleExponent(min: number, max: number) {
  const magnitude = Math.max(Math.abs(min), Math.abs(max));
  if (!Number.isFinite(magnitude) || magnitude === 0 || (magnitude >= 1e-3 && magnitude < 1e3)) return 0;
  return Math.max(MIN_SCALE_EXPONENT, Math.min(MAX_SCALE_EXPONENT, Math.floor(Math.log10(magnitude) / 3) * 3));
}

export function scalePreview(value: number, exponent: number) {
  const format = (number: number) => Number(number.toPrecision(5)).toString().replace(/-/g, "−");
  return { original: format(value), scaled: format(value / 10 ** exponent) };
}
