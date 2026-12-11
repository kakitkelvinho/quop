export type MeasuredSpectrum = {
  wavelengthsNm: number[];
  /** power per unit wavelength, any scale, never negative */
  values: number[];
  peakNm: number;
  fwhmNm: number;
};

/**
 * A spectrometer export: wavelength in nm, then intensity, one row a line,
 * split by commas, semicolons or white space. Header lines and other text are
 * skipped. A dark-subtracted export dips below zero in its noise, so negative
 * values are taken as zero.
 */
export function parseSpectrum(text: string): MeasuredSpectrum | null {
  const rows: [number, number][] = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.trim().split(/[\s,;]+/).map(Number);
    if (line.trim() !== "" && cells.length >= 2 && Number.isFinite(cells[0]) && Number.isFinite(cells[1]) && cells[0] > 0) {
      rows.push([cells[0], Math.max(0, cells[1])]);
    }
  }
  rows.sort((a, b) => a[0] - b[0]);
  const unique = rows.filter((row, i) => i === 0 || row[0] > rows[i - 1][0]);
  if (unique.length < 3) return null;
  const wavelengthsNm = unique.map((row) => row[0]);
  const values = unique.map((row) => row[1]);
  let peak = 0;
  for (let i = 1; i < values.length; i++) if (values[i] > values[peak]) peak = i;
  if (!(values[peak] > 0)) return null;
  const half = values[peak] / 2;
  const crossing = (direction: 1 | -1) => {
    for (let i = peak; i + direction >= 0 && i + direction < values.length; i += direction) {
      const next = i + direction;
      if (values[next] < half) {
        const t = (values[i] - half) / (values[i] - values[next]);
        return wavelengthsNm[i] + t * (wavelengthsNm[next] - wavelengthsNm[i]);
      }
    }
    return wavelengthsNm[direction === 1 ? values.length - 1 : 0];
  };
  return { wavelengthsNm, values, peakNm: wavelengthsNm[peak], fwhmNm: crossing(1) - crossing(-1) };
}
