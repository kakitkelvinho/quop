"use client";

import { useRef, useState, type PointerEvent } from "react";

import type { Band } from "./presets";

export type ChartSeries = { id: string; label: string; x: Float64Array; y: Float64Array; className: string };
export type Overlay = { label: string; x: number[]; y: number[] };

const WIDTH = 760;
const HEIGHT = 340;
const PLOT = { left: 62, right: 712, top: 14, bottom: 292 };
// the log scale shows four decades under the highest point
const LOG_DECADES = 4;

function niceStep(span: number, count: number): number {
  const raw = span / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const n = raw / magnitude;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * magnitude;
}

function valueAt(series: ChartSeries, lambda: number): number | null {
  const x = series.x;
  if (x.length === 0 || lambda < x[0] || lambda > x[x.length - 1]) return null;
  let lo = 0;
  let hi = x.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (x[mid] < lambda) lo = mid;
    else hi = mid;
  }
  return Math.abs(x[lo] - lambda) < Math.abs(x[hi] - lambda) ? series.y[lo] : series.y[hi];
}

/**
 * Power per unit wavelength against wavelength, for the spectrum entering the
 * fibre and the one leaving it, with the bands shaded. An overlay such as a
 * cavity's reflectance runs from 0 to 1 on the right axis.
 */
export function SpectrumChart({
  series,
  bands,
  range,
  log,
  overlay,
}: {
  series: ChartSeries[];
  bands: Band[];
  range: { min: number; max: number };
  log: boolean;
  overlay: Overlay | null;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  let top = 0;
  for (const s of series) for (let i = 0; i < s.x.length; i++) if (s.x[i] >= range.min && s.x[i] <= range.max) top = Math.max(top, s.y[i]);
  if (!(top > 0)) top = 1;
  const floor = top / 10 ** LOG_DECADES;
  const yMax = log ? Math.log10(top) + 0.1 : top * 1.05;
  const yMin = log ? Math.log10(floor) : 0;

  const px = (lambda: number) => PLOT.left + ((lambda - range.min) / (range.max - range.min)) * (PLOT.right - PLOT.left);
  const py = (value: number) => {
    const v = log ? Math.log10(Math.max(value, floor)) : value;
    return PLOT.bottom - ((v - yMin) / (yMax - yMin)) * (PLOT.bottom - PLOT.top);
  };
  const pyOverlay = (value: number) => PLOT.bottom - value * (PLOT.bottom - PLOT.top);

  const path = (s: ChartSeries) => {
    let d = "";
    for (let i = 0; i < s.x.length; i++) {
      const l = s.x[i];
      if (l < range.min || l > range.max) continue;
      d += `${d ? "L" : "M"}${px(l).toFixed(1)},${py(s.y[i]).toFixed(1)}`;
    }
    return d;
  };

  const xStep = niceStep(range.max - range.min, 8);
  const xTicks: number[] = [];
  for (let t = Math.ceil(range.min / xStep) * xStep; t <= range.max; t += xStep) xTicks.push(t);
  const yTicks: { value: number; label: string }[] = [];
  if (log) {
    for (let e = Math.ceil(yMin); e <= yMax; e++) yTicks.push({ value: 10 ** e, label: `10${superscript(e)}` });
  } else {
    const step = niceStep(yMax, 5);
    for (let t = 0; t <= yMax; t += step) yTicks.push({ value: t, label: String(Number(t.toPrecision(3))) });
  }

  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box) return;
    const x = ((event.clientX - box.left) / box.width) * WIDTH;
    if (x < PLOT.left || x > PLOT.right) return setHover(null);
    setHover(range.min + ((x - PLOT.left) / (PLOT.right - PLOT.left)) * (range.max - range.min));
  };

  return (
    <figure className="scChart">
      <svg
        ref={svg}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Spectrum before and after the fibre"
        onPointerMove={onMove}
        onPointerLeave={() => setHover(null)}
      >
        {bands.map((band, index) => {
          const from = Math.max(range.min, band.fromNm);
          const to = Math.min(range.max, band.toNm);
          if (to <= from) return null;
          return (
            <g key={band.id} className="scChart__band">
              <rect x={px(from)} y={PLOT.top} width={px(to) - px(from)} height={PLOT.bottom - PLOT.top} />
              {/* neighbouring bands' names alternate in height so they never overlap */}
              <text x={(px(from) + px(to)) / 2} y={PLOT.top + 12 + (index % 2) * 14} textAnchor="middle">
                {band.label}
              </text>
            </g>
          );
        })}
        <g className="scChart__grid">
          {xTicks.map((t) => (
            <line key={t} x1={px(t)} x2={px(t)} y1={PLOT.top} y2={PLOT.bottom} />
          ))}
          {yTicks.map((t) => (
            <line key={t.value} x1={PLOT.left} x2={PLOT.right} y1={py(t.value)} y2={py(t.value)} />
          ))}
        </g>
        <g className="scChart__axis">
          <line x1={PLOT.left} x2={PLOT.right} y1={PLOT.bottom} y2={PLOT.bottom} />
          <line x1={PLOT.left} x2={PLOT.left} y1={PLOT.top} y2={PLOT.bottom} />
          {xTicks.map((t) => (
            <text key={t} x={px(t)} y={PLOT.bottom + 16} textAnchor="middle">
              {t}
            </text>
          ))}
          {yTicks.map((t) => (
            <text key={t.value} x={PLOT.left - 6} y={py(t.value) + 4} textAnchor="end">
              {t.label}
            </text>
          ))}
          <text x={(PLOT.left + PLOT.right) / 2} y={HEIGHT - 6} textAnchor="middle">
            Wavelength (nm)
          </text>
          <text transform={`translate(14 ${(PLOT.top + PLOT.bottom) / 2}) rotate(-90)`} textAnchor="middle">
            Power density (mW/nm)
          </text>
          {overlay ? (
            <>
              <line x1={PLOT.right} x2={PLOT.right} y1={PLOT.top} y2={PLOT.bottom} />
              {[0, 0.5, 1].map((v) => (
                <text key={v} x={PLOT.right + 6} y={pyOverlay(v) + 4}>
                  {v}
                </text>
              ))}
              <text transform={`translate(${WIDTH - 8} ${(PLOT.top + PLOT.bottom) / 2}) rotate(90)`} textAnchor="middle">
                {overlay.label}
              </text>
            </>
          ) : null}
        </g>
        {overlay ? (
          <path
            className="scChart__overlay"
            d={overlay.x
              .map((l, i) => (l >= range.min && l <= range.max ? `${px(l).toFixed(1)},${pyOverlay(overlay.y[i]).toFixed(1)}` : null))
              .filter(Boolean)
              .map((point, i) => `${i ? "L" : "M"}${point}`)
              .join("")}
          />
        ) : null}
        {series.map((s) => (
          <path key={s.id} className={`scChart__line ${s.className}`} d={path(s)} />
        ))}
        {hover !== null ? <line className="scChart__cursor" x1={px(hover)} x2={px(hover)} y1={PLOT.top} y2={PLOT.bottom} /> : null}
      </svg>
      <figcaption className="scChart__legend">
        {series.map((s) => {
          const v = hover === null ? null : valueAt(s, hover);
          return (
            <span key={s.id} className="scChart__key">
              <span className={`scChart__swatch ${s.className}`} aria-hidden="true" />
              {s.label}
              {v !== null ? <strong> {formatDensity(v)} mW/nm</strong> : null}
            </span>
          );
        })}
        {hover !== null ? <span className="scChart__key">at {hover.toFixed(1)} nm</span> : null}
      </figcaption>
    </figure>
  );
}

function superscript(n: number): string {
  const digits = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  return String(n)
    .replace("-", "⁻")
    .replace(/\d/g, (d) => digits[Number(d)]);
}

export function formatDensity(value: number): string {
  if (value === 0) return "0";
  if (value >= 0.1) return value.toFixed(2);
  return value.toExponential(1);
}
