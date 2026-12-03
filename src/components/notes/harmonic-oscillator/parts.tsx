"use client";

import "katex/dist/katex.min.css";
import {
  Chart as ChartJS,
  LineController,
  LineElement,
  LinearScale,
  PointElement,
  type ChartOptions,
  type Plugin,
} from "chart.js";
import katex from "katex";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Line } from "react-chartjs-2";

import type { Highlight } from "./constants";
import {
  DEFAULT_PARAMS,
  ALL_TERMS,
  OMEGA_MAX,
  amplitude,
  gamma,
  omega0,
  phaseLag,
  step,
  type Params,
  type SimState,
  type Terms,
} from "./physics";

ChartJS.register(LineController, LineElement, PointElement, LinearScale);

export function Tex({ source, display = false }: { source: string; display?: boolean }) {
  const html = useMemo(
    () => katex.renderToString(source, { displayMode: display, throwOnError: false }),
    [source, display],
  );
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

/** A curve wears the colour of the term that shapes it most: damping, else the spring, else the mass. */
function termsColor(el: Element, terms: Terms): string {
  const name = terms.damping ? "--t-damp" : terms.spring ? "--t-spring" : "--t-mass";
  return getComputedStyle(el).getPropertyValue(name).trim() || "#888888";
}

const termsKey = (t: Terms) => `${+t.spring}${+t.damping}`;

const START: SimState = { x: 1, v: 0, t: 0 };

export function useOscillator() {
  const [params, setParams] = useState<Params>(DEFAULT_PARAMS);
  const [terms, setTermsState] = useState<Terms>(ALL_TERMS);
  const [playing, setPlaying] = useState(true);
  const [frame, setFrame] = useState({ x: START.x, force: DEFAULT_PARAMS.drive });
  const [ruler, setRuler] = useState(1);
  const live = useRef({ params, terms });
  const sim = useRef<SimState>({ ...START });

  useEffect(() => {
    live.current = { params, terms };
  }, [params, terms]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      let remaining = Math.min((now - last) / 1000, 0.05);
      last = now;
      const { params: p, terms: t } = live.current;
      while (remaining > 1e-9) {
        const h = Math.min(0.01, remaining);
        step(sim.current, p, t, h);
        remaining -= h;
      }
      const x = sim.current.x;
      setFrame({ x, force: t.drive ? p.drive * Math.cos(p.driveOmega * sim.current.t) : 0 });
      // no upper limit: an undamped mass at resonance grows without bound, and a capped ruler would pin it at the edge
      const needed = Number.isFinite(x) && Math.abs(x) > 1 ? 2 ** Math.ceil(Math.log2(Math.abs(x))) : 1;
      setRuler((current) => Math.max(current, needed));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const reset = () => {
    sim.current = { ...START };
    setFrame({ x: START.x, force: live.current.terms.drive ? live.current.params.drive : 0 });
    setRuler(1);
  };

  return {
    params,
    set: (patch: Partial<Params>) => {
      setParams((p) => ({ ...p, ...patch }));
      setRuler(1);
    },
    terms,
    toggleTerm: (term: keyof Terms) => {
      const next = { ...live.current.terms, [term]: !live.current.terms[term] };
      setTermsState(next);
      live.current = { ...live.current, terms: next };
      reset();
    },
    playing,
    togglePlaying: () => setPlaying((v) => !v),
    reset,
    frame,
    ruler,
  };
}

export type Oscillator = ReturnType<typeof useOscillator>;

const REST_X = 340;
const HALF_TRACK_PX = 200;

/** A zigzag between two x positions at height y, whichever way round they are. */
function springPath(a: number, b: number, y: number): string {
  const from = Math.min(a, b);
  const length = Math.abs(b - a);
  if (length < 6) return "";
  const lead = Math.min(14, length / 4);
  const coils = 8;
  const span = length - 2 * lead;
  let d = `M${from} ${y}h${lead}`;
  for (let i = 0; i < coils; i++) {
    const x0 = from + lead + (span * i) / coils;
    d += `L${x0 + span / coils / 4} ${y - 13}L${x0 + (3 * span) / coils / 4} ${y + 13}`;
  }
  return `${d}L${from + length - lead} ${y}h${lead}`;
}

/** The carpet's pile: a row of short tufts standing on the floor line. */
const CARPET_PILE = (y: number) => {
  let d = `M0 ${y}`;
  for (let x = 0; x < 640; x += 8) d += `L${x + 2} ${y - 4}L${x + 4} ${y}L${x + 6} ${y - 3}L${x + 8} ${y}`;
  return d;
};

export function SpringView({ osc }: { osc: Oscillator }) {
  const { frame, ruler, params, terms } = osc;
  const scale = HALF_TRACK_PX / ruler;
  const x = Math.max(-ruler, Math.min(ruler, frame.x));
  const radius = 14 + 14 * Math.cbrt(params.mass);
  const ballX = REST_X + x * scale;
  const forcePx = frame.force * 46;
  const forceDir = Math.sign(forcePx);
  const forceLen = Math.abs(forcePx);
  const headLen = Math.min(9, forceLen * 0.45);
  const arrowY = 80 - radius - 14;
  const floorY = 80 + radius + 4;
  const pile = CARPET_PILE(floorY);
  const tickStep = Math.max(1, ruler / 2);
  const ticks: number[] = [];
  for (let t = -ruler; t <= ruler + 1e-9; t += tickStep) ticks.push(t);
  return (
    <svg className="hoSpring" viewBox="0 0 640 220" role="img" aria-label="A mass on a spring, pushed by a driving force">
      {terms.spring ? (
        <>
          <path className="hoSpring__coil" d={springPath(REST_X, ballX - Math.sign(ballX - REST_X) * radius, 80)} />
          <path className="hoSpring__anchor" d={`M${REST_X} 80V${80 + radius + 4}`} />
          <circle className="hoSpring__pin" cx={REST_X} cy="80" r="4" />
        </>
      ) : null}
      <line className="hoSpring__centre" x1={ballX} x2={ballX} y1={80 - radius - 24} y2="170" />
      <circle className="hoSpring__ball" cx={ballX} cy="80" r={radius} />
      <line className="hoSpring__floor" x1="0" x2="640" y1={80 + radius + 4} y2={80 + radius + 4} />
      {terms.damping ? (
        <g className="hoSpring__carpet">
          <rect x="0" y={floorY} width="640" height="9" />
          <path d={pile} />
        </g>
      ) : null}
      {Math.abs(forcePx) > 0.5 ? (
        <>
          <line className="hoSpring__force" x1={ballX} x2={ballX + forceDir * (forceLen - headLen)} y1={arrowY} y2={arrowY} />
          <polygon
            className="hoSpring__head"
            points={`${ballX + forceDir * forceLen},${arrowY} ${ballX + forceDir * (forceLen - headLen)},${arrowY - headLen * 0.55} ${ballX + forceDir * (forceLen - headLen)},${arrowY + headLen * 0.55}`}
          />
          <text className="hoSpring__forceLabel" x={ballX + forcePx / 2} y={arrowY - 8} textAnchor="middle">F</text>
        </>
      ) : null}
      <g className="hoSpring__ruler" transform="translate(0 170)">
        <line x1={REST_X - HALF_TRACK_PX} x2={REST_X + HALF_TRACK_PX} y1="0" y2="0" />
        {ticks.map((t) => (
          <g key={t} transform={`translate(${REST_X + t * scale} 0)`}>
            <line y1="0" y2="7" />
            <text y="24" textAnchor="middle">{t < 0 ? `−${-t}` : t}</text>
          </g>
        ))}
        <text className="hoSpring__axis" x={REST_X + HALF_TRACK_PX + 14} y="5">x</text>
      </g>
    </svg>
  );
}

export function Playback({ osc }: { osc: Oscillator }) {
  return (
    <div className="hoPlayback">
      <button type="button" onClick={osc.togglePlaying}>{osc.playing ? "Pause" : "Play"}</button>
      <button type="button" onClick={osc.reset}>Pull aside</button>
    </div>
  );
}

const CURVE_POINTS = 240;
const gridOmega = (i: number) => 0.02 + ((OMEGA_MAX - 0.02) * i) / CURVE_POINTS;

function curve(p: Params, terms: Terms, kind: "amplitude" | "phase") {
  const y = (w: number) => (kind === "amplitude" ? amplitude(p, terms, w) : (phaseLag(p, terms, w) * 180) / Math.PI);
  const points = Array.from({ length: CURVE_POINTS + 1 }, (_, i) => ({ x: gridOmega(i), y: y(gridOmega(i)) }));
  if (kind === "phase" && terms.spring && !terms.damping) {
    // a jump, not a slope: the undamped phase flips at omega0 exactly
    const w0 = omega0(p);
    const at = points.findIndex((pt) => pt.x >= w0);
    if (at > 0) points.splice(at, 0, { x: w0, y: 0 }, { x: w0, y: 180 });
  }
  return points;
}

/** The curves to draw: the mass alone, the undamped oscillator if the spring is on, then the current one on top. */
function curveSet(terms: Terms): Terms[] {
  const byKey = new Map<string, Terms>();
  for (const t of [{ ...terms, spring: false, damping: false }, ...(terms.spring ? [{ ...terms, spring: true, damping: false }] : []), terms]) {
    byKey.delete(termsKey(t));
    byKey.set(termsKey(t), t);
  }
  return [...byKey.values()];
}

type Span = { from: number; to: number; label: string; row: number };

/** What a hovered quantity is on the frequency axis: a width between two lines, or (from = to) a position. */
function spansFor(p: Params, terms: Terms, hl: Highlight): Span[] {
  const w0 = omega0(p);
  const g = gamma(p);
  const peak = terms.spring && terms.damping && w0 - g > 0.02 && w0 + g < OMEGA_MAX;
  switch (hl) {
    case "omega0":
      return terms.spring ? [{ from: w0, to: w0, label: "ω_0", row: 0 }] : [];
    case "gamma":
      return peak
        ? [
            { from: w0 - g, to: w0, label: "γ", row: 0 },
            { from: w0, to: w0 + g, label: "γ", row: 0 },
          ]
        : [];
    case "Q":
      return peak
        ? [
            { from: w0, to: w0, label: "ω_0", row: 1 },
            { from: w0 - g, to: w0 + g, label: "2γ", row: 0 },
          ]
        : [];
    case "Omega":
      return [{ from: p.driveOmega, to: p.driveOmega, label: "Ω", row: 0 }];
    default:
      return [];
  }
}

export function ResponsePlot({ kind, osc, highlight }: { kind: "amplitude" | "phase"; osc: Oscillator; highlight: Highlight }) {
  const chartRef = useRef<ChartJS<"line"> | null>(null);
  const { params, terms } = osc;
  const live = useRef({ params, terms, kind, highlight });

  useEffect(() => {
    live.current = { params, terms, kind, highlight };
    chartRef.current?.draw();
  }, [params, terms, kind, highlight]);

  const data = useMemo(() => {
    const now = termsKey(terms);
    return {
      datasets: curveSet(terms).map((t) => ({
        data: curve(params, t, kind),
        borderColor: (ctx: { chart: ChartJS }) => termsColor(ctx.chart.canvas, t) + (termsKey(t) === now ? "" : "88"),
        borderWidth: termsKey(t) === now ? 2.5 : 1.5,
        pointRadius: 0,
      })),
    };
  }, [params, terms, kind]);

  const overlays = useMemo<Plugin<"line">>(
    () => ({
      id: "hoOverlays",
      afterDatasetsDraw(chart) {
        const { params: p, terms: t, kind: k, highlight: hl } = live.current;
        const { ctx, chartArea, scales } = chart;
        const css = (name: string) => getComputedStyle(chart.canvas).getPropertyValue(name).trim();
        const pxOf = (omega: number) => scales.x.getPixelForValue(omega);
        ctx.save();

        // The delta of the undamped oscillator is drawn as an arrow, because its height is infinite.
        if (k === "amplitude" && t.spring) {
          const px = pxOf(omega0(p));
          ctx.strokeStyle = css("--t-spring");
          ctx.fillStyle = ctx.strokeStyle;
          ctx.globalAlpha = t.damping ? 0.35 : 1;
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(px, chartArea.bottom);
          ctx.lineTo(px, chartArea.top + 8);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(px, chartArea.top);
          ctx.lineTo(px - 5, chartArea.top + 11);
          ctx.lineTo(px + 5, chartArea.top + 11);
          ctx.fill();
          ctx.globalAlpha = 1;
        }

        const w = p.driveOmega;
        const value = k === "amplitude" ? amplitude(p, t, w) : (phaseLag(p, t, w) * 180) / Math.PI;
        const px = pxOf(w);
        const py = Math.max(chartArea.top, Math.min(chartArea.bottom, scales.y.getPixelForValue(value)));
        ctx.strokeStyle = getComputedStyle(chart.canvas).color;
        ctx.globalAlpha = 0.45;
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px, chartArea.top);
        ctx.lineTo(px, chartArea.bottom);
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.setLineDash([]);
        ctx.fillStyle = css("--t-drive");
        ctx.beginPath();
        ctx.arc(px, py, 5, 0, 2 * Math.PI);
        ctx.fill();

        // A hovered quantity: a line at each end of its stretch, and an arrow between the lines.
        const spans = spansFor(p, t, hl);
        if (spans.length) {
          const ink = css("--foreground");
          ctx.strokeStyle = ink;
          ctx.fillStyle = ink;
          ctx.lineWidth = 1.5;
          const ends = new Set(spans.flatMap((sp) => [sp.from, sp.to]));
          for (const e of ends) {
            ctx.beginPath();
            ctx.moveTo(pxOf(e), chartArea.top);
            ctx.lineTo(pxOf(e), chartArea.bottom);
            ctx.stroke();
          }
          for (const sp of spans) {
            const y = k === "amplitude" ? chartArea.bottom - 18 - sp.row * 28 : chartArea.top + 22 + sp.row * 28;
            const x0 = pxOf(sp.from);
            const x1 = pxOf(sp.to);
            if (x1 > x0) {
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(x0 + 2, y);
              ctx.lineTo(x1 - 2, y);
              ctx.stroke();
              for (const [x, dir] of [[x0, 1], [x1, -1]] as const) {
                ctx.beginPath();
                ctx.moveTo(x, y);
                ctx.lineTo(x + dir * 9, y - 5);
                ctx.lineTo(x + dir * 9, y + 5);
                ctx.fill();
              }
            }
            const [main, sub] = sp.label.split("_");
            ctx.font = "italic 17px serif";
            ctx.textAlign = "left";
            const mainWidth = ctx.measureText(main).width;
            ctx.font = "italic 11px serif";
            const subWidth = sub ? ctx.measureText(sub).width : 0;
            const left = (x0 + x1) / 2 - (mainWidth + subWidth) / 2;
            // a halo in the plot's own background keeps the label readable over the curve
            ctx.lineWidth = 4;
            ctx.strokeStyle = css("--surface");
            ctx.font = "italic 17px serif";
            ctx.strokeText(main, left, y - 8);
            ctx.fillText(main, left, y - 8);
            if (sub) {
              ctx.font = "italic 11px serif";
              ctx.strokeText(sub, left + mainWidth, y - 4);
              ctx.fillText(sub, left + mainWidth, y - 4);
            }
            ctx.strokeStyle = ink;
          }
        }
        ctx.restore();
      },
    }),
    [],
  );

  const yMax = useMemo(() => {
    if (kind === "phase") return 180;
    const peak = Math.max(...Array.from({ length: CURVE_POINTS + 1 }, (_, i) => amplitude(params, ALL_TERMS, gridOmega(i))));
    return Math.max(1, peak * 1.12);
  }, [params, kind]);

  const options = useMemo<ChartOptions<"line">>(() => {
    const color = "#888";
    const grid = { color: "rgba(128,128,128,0.18)" };
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      events: [],
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: {
        x: { type: "linear", min: 0, max: OMEGA_MAX, title: { display: true, text: "drive frequency Ω", color }, ticks: { color }, grid },
        y:
          kind === "amplitude"
            ? { min: 0, max: yMax, title: { display: true, text: "amplitude A", color }, ticks: { color }, grid }
            : { min: 0, max: 180, title: { display: true, text: "phase lag φ (°)", color }, ticks: { color, stepSize: 45 }, grid },
      },
    };
  }, [kind, yMax]);

  const setFromPointer = (e: PointerEvent<HTMLDivElement>) => {
    const chart = chartRef.current;
    if (!chart) return;
    const rect = chart.canvas.getBoundingClientRect();
    const w = chart.scales.x.getValueForPixel(e.clientX - rect.left);
    if (w !== undefined) osc.set({ driveOmega: Math.max(0.05, Math.min(OMEGA_MAX, w)) });
  };

  return (
    <div
      className="hoPlot"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        setFromPointer(e);
      }}
      onPointerMove={(e) => {
        if (e.buttons) setFromPointer(e);
      }}
    >
      <Line ref={chartRef} data={data} options={options} plugins={[overlays]} />
    </div>
  );
}
