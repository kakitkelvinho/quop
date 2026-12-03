"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";

import type { MeasuredPoint } from "./measured";
import { Tex } from "./tex";
import { SPECTRUM_RANGE_NM, type SpectrumPoint } from "./model";

// before the first measure, and wherever the box has no size (the server render)
const FALLBACK_SIZE = { w: 720, h: 320 };
const MARGIN = { left: 48, right: 14, top: 12, bottom: 40 };

type Range = { min: number; max: number };
const FULL: Range = { min: SPECTRUM_RANGE_NM.min, max: SPECTRUM_RANGE_NM.max };
const MIN_ZOOM_NM = 1;

function niceStep(span: number): number {
  const raw = span / 7;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const n = raw / magnitude;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * magnitude;
}

function nearest(points: SpectrumPoint[], lambdaNm: number): SpectrumPoint {
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].lambda_nm < lambdaNm) lo = mid;
    else hi = mid;
  }
  return Math.abs(points[lo].lambda_nm - lambdaNm) <= Math.abs(points[hi].lambda_nm - lambdaNm) ? points[lo] : points[hi];
}

/**
 * R(λ), T(λ) and A(λ), one value per wavelength.
 * Drag across the plot to zoom in on a feature such as the cavity dip.
 */
export function SpectrumPlot({ points, measured }: { points: SpectrumPoint[]; measured: MeasuredPoint[] | null }) {
  const [view, setView] = useState<Range>(FULL);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  // the drawing is made at the pixel size of its box, so it fills it at any shape with text at its own size
  const [size, setSize] = useState(FALLBACK_SIZE);
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width > 0 && height > 0) setSize({ w: Math.round(width), h: Math.round(height) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const WIDTH = size.w;
  const HEIGHT = size.h;
  const PLOT = { left: MARGIN.left, right: WIDTH - MARGIN.right, top: MARGIN.top, bottom: HEIGHT - MARGIN.bottom };

  const x = (lambdaNm: number) => PLOT.left + ((lambdaNm - view.min) / (view.max - view.min)) * (PLOT.right - PLOT.left);
  const y = (value: number) => PLOT.bottom - value * (PLOT.bottom - PLOT.top);

  const lambdaAt = (event: PointerEvent) => {
    const rect = svgRef.current!.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const t = Math.min(1, Math.max(0, (px - PLOT.left) / (PLOT.right - PLOT.left)));
    return view.min + t * (view.max - view.min);
  };

  const path = (select: (p: SpectrumPoint) => number) => {
    const inView = points.filter((p) => p.lambda_nm >= view.min - 1 && p.lambda_nm <= view.max + 1);
    return inView.map((p, i) => `${i ? "L" : "M"}${x(p.lambda_nm).toFixed(1)} ${y(select(p)).toFixed(1)}`).join("");
  };
  const rPath = useMemo(() => path((p) => p.R), [points, view, size]); // eslint-disable-line react-hooks/exhaustive-deps
  const tPath = useMemo(() => path((p) => p.T), [points, view, size]); // eslint-disable-line react-hooks/exhaustive-deps
  const aPath = useMemo(() => path((p) => p.A), [points, view, size]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = niceStep(view.max - view.min);
  const xTicks: number[] = [];
  for (let t = Math.ceil(view.min / step) * step; t <= view.max + 1e-9; t += step) xTicks.push(t);
  const decimals = step < 1 ? 1 : 0;

  const zoomed = view.min !== FULL.min || view.max !== FULL.max;
  const hovered = hover === null ? null : nearest(points, hover);
  const clip = `thinFilmClip`;

  return (
    <figure className="thinFilmPlot">
      <div className="thinFilmPlot__bar">
        <span className="thinFilmPlot__legend">
          <span className="thinFilmPlot__key thinFilmPlot__key--r" /><Tex source="R" />
          <span className="thinFilmPlot__key thinFilmPlot__key--t" /><Tex source="T" />
          <span className="thinFilmPlot__key thinFilmPlot__key--a" /><Tex source="A" />
          {measured ? (
            <>
              <span className="thinFilmPlot__key thinFilmPlot__key--m" />Measured
            </>
          ) : null}
        </span>
        <span className="thinFilmPlot__readout" aria-live="polite">
          {hovered
            ? `${hovered.lambda_nm.toFixed(2)} nm · R ${hovered.R.toFixed(3)} · T ${hovered.T.toFixed(3)} · A ${hovered.A.toFixed(3)}`
            : "Drag across the plot to zoom"}
        </span>
        <button type="button" className="buttonLink" disabled={!zoomed} onClick={() => setView(FULL)}>
          Full range
        </button>
      </div>
      <div className="thinFilmPlot__box" ref={box}>
      <svg
        ref={svgRef}
        className="thinFilmPlot__svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Reflectance, transmittance and absorptance against wavelength"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          const at = lambdaAt(event);
          setDrag({ from: at, to: at });
        }}
        onPointerMove={(event) => {
          const at = lambdaAt(event);
          setHover(at);
          if (drag) setDrag({ ...drag, to: at });
        }}
        onPointerLeave={() => setHover(null)}
        onPointerUp={() => {
          if (drag && Math.abs(drag.to - drag.from) > MIN_ZOOM_NM) {
            setView({ min: Math.min(drag.from, drag.to), max: Math.max(drag.from, drag.to) });
          }
          setDrag(null);
        }}
      >
        <defs>
          <clipPath id={clip}>
            <rect x={PLOT.left} y={PLOT.top} width={PLOT.right - PLOT.left} height={PLOT.bottom - PLOT.top} />
          </clipPath>
        </defs>
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={PLOT.left} x2={PLOT.right} y1={y(v)} y2={y(v)} className="thinFilmPlot__grid" />
            <text x={PLOT.left - 6} y={y(v) + 4} textAnchor="end" className="thinFilmPlot__tick">
              {v}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={t} x={x(t)} y={PLOT.bottom + 16} textAnchor="middle" className="thinFilmPlot__tick">
            {t.toFixed(decimals)}
          </text>
        ))}
        <text x={(PLOT.left + PLOT.right) / 2} y={HEIGHT - 8} textAnchor="middle" className="thinFilmPlot__tick">
          Wavelength <tspan className="thinFilmPlot__math">λ</tspan> (nm)
        </text>
        <g clipPath={`url(#${clip})`}>
          <path d={aPath} className="thinFilmPlot__curve thinFilmPlot__curve--a" />
          <path d={tPath} className="thinFilmPlot__curve thinFilmPlot__curve--t" />
          <path d={rPath} className="thinFilmPlot__curve thinFilmPlot__curve--r" />
          {measured?.map((p, i) => (
            <circle key={i} cx={x(p.lambda_nm)} cy={y(p.R)} r={1.8} className="thinFilmPlot__measured" />
          ))}
          {hovered ? <line x1={x(hovered.lambda_nm)} x2={x(hovered.lambda_nm)} y1={PLOT.top} y2={PLOT.bottom} className="thinFilmPlot__cursor" /> : null}
          {drag ? (
            <rect
              x={x(Math.min(drag.from, drag.to))}
              width={Math.abs(x(drag.to) - x(drag.from))}
              y={PLOT.top}
              height={PLOT.bottom - PLOT.top}
              className="thinFilmPlot__zoomBox"
            />
          ) : null}
        </g>
        <rect x={PLOT.left} y={PLOT.top} width={PLOT.right - PLOT.left} height={PLOT.bottom - PLOT.top} className="thinFilmPlot__frame" />
      </svg>
      </div>
    </figure>
  );
}
