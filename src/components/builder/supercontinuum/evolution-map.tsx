"use client";

import { useEffect, useRef } from "react";

import { interpolateColor } from "@/components/plotters/colormaps";

const COLUMNS = 480;
const FLOOR_DB = -40;

/**
 * The spectrum along the fibre: wavelength across, distance up, each row's
 * power density in dB below the brightest point anywhere, so the input sits at
 * the bottom and the output at the top.
 */
export function EvolutionMap({
  wavelengthsNm,
  rows,
  lengthMm,
  range,
}: {
  wavelengthsNm: Float64Array;
  /** power density per row, input first */
  rows: Float64Array[];
  lengthMm: number;
  range: { min: number; max: number };
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context || rows.length === 0) return;
    element.width = COLUMNS;
    element.height = rows.length;
    let top = 0;
    for (const row of rows) for (const v of row) top = Math.max(top, v);
    const image = context.createImageData(COLUMNS, rows.length);
    // one column per pixel: the brightest bin that falls in it, so narrow features stay visible
    const columnOf = (l: number) => Math.floor(((l - range.min) / (range.max - range.min)) * COLUMNS);
    rows.forEach((row, r) => {
      const column = new Float64Array(COLUMNS);
      for (let i = 0; i < row.length; i++) {
        const c = columnOf(wavelengthsNm[i]);
        if (c >= 0 && c < COLUMNS) column[c] = Math.max(column[c], row[i]);
      }
      // fill columns narrower than a bin from their neighbour
      for (let c = 1; c < COLUMNS; c++) if (column[c] === 0) column[c] = column[c - 1];
      const y = rows.length - 1 - r;
      for (let c = 0; c < COLUMNS; c++) {
        const db = column[c] > 0 ? 10 * Math.log10(column[c] / top) : FLOOR_DB;
        const [red, green, blue] = interpolateColor("inferno", 1 - Math.max(FLOOR_DB, db) / FLOOR_DB);
        const o = 4 * (y * COLUMNS + c);
        image.data[o] = red;
        image.data[o + 1] = green;
        image.data[o + 2] = blue;
        image.data[o + 3] = 255;
      }
    });
    context.putImageData(image, 0, 0);
  }, [wavelengthsNm, rows, range]);

  const ticks: number[] = [];
  const step = range.max - range.min > 600 ? 200 : 100;
  for (let t = Math.ceil(range.min / step) * step; t <= range.max; t += step) ticks.push(t);

  return (
    <figure className="scMap">
      <div className="scMap__frame">
        <span className="scMap__yLabel">
          {lengthMm.toFixed(0)} mm
        </span>
        <canvas ref={canvas} className="scMap__canvas" aria-label="Spectrum along the fibre" role="img" />
        <span className="scMap__yLabel scMap__yLabel--bottom">0 mm</span>
      </div>
      <div className="scMap__ticks">
        {ticks.map((t) => (
          <span key={t} style={{ left: `${((t - range.min) / (range.max - range.min)) * 100}%` }}>
            {t}
          </span>
        ))}
      </div>
      <figcaption className="field__note">
        Wavelength (nm) across, distance along the fibre up; colour is power density from {FLOOR_DB} dB to 0 dB.
      </figcaption>
    </figure>
  );
}
