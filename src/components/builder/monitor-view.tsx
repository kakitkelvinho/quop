"use client";

import { useEffect, useMemo, useRef } from "react";

import { formatSignificant } from "@/components/calculators/format-quantity";
import {
  brightestMm, cardIntensity, cardProfile, cardViewHalfMm, oneOverESquaredRadiusMm,
  type MonitorReading, type MonitorSpot, type ProfilePoint,
} from "@/components/builder/monitor";
import { polarizationLabel } from "@/components/builder/polarization";

const IMAGE_PX = 160;
const SIDE = { width: 360, height: 132, left: 34, right: 352, top: 10, bottom: 108 };
const PROFILE = { width: 160, height: 44 };

/** "0.214 mm", or µm below 0.1 mm, to three figures. */
export function lengthLabel(mm: number): string {
  if (!Number.isFinite(mm)) return "∞";
  return Math.abs(mm) < 0.1 ? `${formatSignificant(mm * 1000, 3)} µm` : `${formatSignificant(mm, 3)} mm`;
}

/** "41.4 ps", or ns from 1000 ps. */
export function timeLabel(ps: number): string {
  return Math.abs(ps) >= 1000 ? `${formatSignificant(ps / 1000, 4)} ns` : `${formatSignificant(ps, 3)} ps`;
}

function rgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.replace("#", "").slice(0, 6), 16);
  return Number.isFinite(value) ? [(value >> 16) & 255, (value >> 8) & 255, value & 255] : [255, 255, 255];
}

/** The card as a beam profiler shows it: each spot in its laser's colour, intensities added. */
function CardImage({ spots, halfMm, colorOf }: { spots: MonitorSpot[]; halfMm: number; colorOf: (spot: MonitorSpot) => string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext("2d");
    if (!context) return;
    const image = context.createImageData(IMAGE_PX, IMAGE_PX);
    const colours = spots.map((spot) => rgb(colorOf(spot)));
    const at = (px: number) => -halfMm + ((px + 0.5) / IMAGE_PX) * 2 * halfMm;
    const peak = Math.max(...spots.map((spot) => cardIntensity(spots, ...spot.offsetMm)), 1e-300);
    for (let row = 0; row < IMAGE_PX; row++) {
      const y = -at(row);
      for (let column = 0; column < IMAGE_PX; column++) {
        const x = at(column);
        let [r, g, b] = [0, 0, 0];
        spots.forEach((spot, index) => {
          const share = cardIntensity([spot], x, y) / peak;
          r += colours[index][0] * share;
          g += colours[index][1] * share;
          b += colours[index][2] * share;
        });
        const offset = 4 * (row * IMAGE_PX + column);
        image.data[offset] = Math.min(255, r);
        image.data[offset + 1] = Math.min(255, g);
        image.data[offset + 2] = Math.min(255, b);
        image.data[offset + 3] = 255;
      }
    }
    context.putImageData(image, 0, 0);
  }, [spots, halfMm, colorOf]);

  const px = (mm: number) => ((mm + halfMm) / (2 * halfMm)) * IMAGE_PX;
  const bar = niceStep(halfMm / 2);
  return (
    <div className="builderMonitor__card">
      <canvas ref={ref} width={IMAGE_PX} height={IMAGE_PX} aria-hidden="true" />
      <svg viewBox={`0 0 ${IMAGE_PX} ${IMAGE_PX}`} aria-hidden="true">
        <path d={`M${px(0)} 0V${IMAGE_PX}M0 ${px(0)}H${IMAGE_PX}`} className="builderMonitor__crosshair" />
        {spots.map((spot, index) => spot.gaussian ? (
          <circle key={index} cx={px(spot.offsetMm[0])} cy={px(-spot.offsetMm[1])} r={(spot.gaussian.radiusMm / (2 * halfMm)) * IMAGE_PX} className="builderMonitor__waistRing" />
        ) : null)}
        <path d={`M8 ${IMAGE_PX - 8}h${(bar / (2 * halfMm)) * IMAGE_PX}`} className="builderMonitor__scaleBar" />
        <text x={8} y={IMAGE_PX - 12} className="builderMonitor__scaleText">{lengthLabel(bar)}</text>
      </svg>
    </div>
  );
}

/** 1, 2 or 5 × 10ⁿ, no more than `most`. */
function niceStep(most: number): number {
  const magnitude = 10 ** Math.floor(Math.log10(most));
  const normalised = most / magnitude;
  return (normalised >= 5 ? 5 : normalised >= 2 ? 2 : 1) * magnitude;
}

function ProfilePlot({ points, axis }: { points: ProfilePoint[]; axis: "x" | "y" }) {
  const top = Math.max(...points.map((point) => point.intensity), 1e-300);
  const radius = oneOverESquaredRadiusMm(points);
  const [first, last] = [points[0].mm, points.at(-1)!.mm];
  const x = (mm: number) => ((mm - first) / (last - first)) * PROFILE.width;
  const y = (intensity: number) => PROFILE.height - 2 - (intensity / top) * (PROFILE.height - 6);
  const path = points.map((point, index) => `${index ? "L" : "M"}${x(point.mm).toFixed(1)} ${y(point.intensity).toFixed(1)}`).join("");
  return (
    <figure className="builderMonitor__profile">
      <svg viewBox={`0 0 ${PROFILE.width} ${PROFILE.height}`} aria-hidden="true">
        <path d={`M0 ${y(top * Math.exp(-2))}H${PROFILE.width}`} className="builderMonitor__level" />
        <path d={path} className="builderMonitor__curve" />
      </svg>
      <figcaption>
        {axis} profile · w<sub>{axis}</sub> = {radius === undefined ? "—" : lengthLabel(radius)}
      </figcaption>
    </figure>
  );
}

/** Each spot's envelope ±w(z) along the light around the card, solid over the leg it is on, where its q holds. */
function SideView({ spots, colorOf }: { spots: MonitorSpot[]; colorOf: (spot: MonitorSpot) => string }) {
  const beams = spots.filter((spot) => spot.gaussian);
  const halfMm = Math.max(1, ...beams.map((spot) => Math.max(1.25 * Math.abs(spot.gaussian!.waistAheadMm), Math.min(2 * spot.gaussian!.rayleighMm, 500))));
  const widest = Math.max(...beams.flatMap((spot) => [-halfMm, halfMm].map((z) => envelope(spot, z))), 1e-6);
  const x = (z: number) => SIDE.left + ((z + halfMm) / (2 * halfMm)) * (SIDE.right - SIDE.left);
  const y = (r: number) => (SIDE.top + SIDE.bottom) / 2 - (r / widest) * ((SIDE.bottom - SIDE.top) / 2);
  const curve = (spot: MonitorSpot, sign: 1 | -1, from: number, to: number) => {
    if (to <= from) return "";
    return Array.from({ length: 121 }, (_, index) => {
      const z = from + ((to - from) * index) / 120;
      return `${index ? "L" : "M"}${x(z).toFixed(1)} ${y(sign * envelope(spot, z)).toFixed(1)}`;
    }).join("");
  };
  const step = niceStep(halfMm / 2);
  const ticks = Array.from({ length: 2 * Math.floor(halfMm / step) + 1 }, (_, index) => (index - Math.floor(halfMm / step)) * step);
  return (
    <figure className="builderMonitor__side">
      <svg viewBox={`0 0 ${SIDE.width} ${SIDE.height}`} role="img" aria-label="Beam radius along the light, around the Monitor">
        <path d={`M${SIDE.left} ${y(0)}H${SIDE.right}`} className="builderMonitor__axis" />
        {ticks.map((tick) => (
          <g key={tick}>
            <path d={`M${x(tick)} ${SIDE.bottom}v4`} className="builderMonitor__axis" />
            <text x={x(tick)} y={SIDE.bottom + 14} className="builderMonitor__tick">{Number(tick.toPrecision(4))}</text>
          </g>
        ))}
        <text x={SIDE.right} y={SIDE.height - 2} className="builderMonitor__tick builderMonitor__tick--end">mm along the light</text>
        {beams.map((spot, index) => {
          const g = spot.gaussian!;
          const [behind, ahead] = [Math.max(-halfMm, spot.legMm[0]), Math.min(halfMm, spot.legMm[1])];
          const waistShown = Math.abs(g.waistAheadMm) <= halfMm;
          return (
            <g key={index} style={{ color: colorOf(spot) }}>
              {([1, -1] as const).map((sign) => (
                <g key={sign}>
                  <path d={curve(spot, sign, -halfMm, halfMm)} className="builderMonitor__envelope builderMonitor__envelope--beyond" />
                  <path d={curve(spot, sign, behind, ahead)} className="builderMonitor__envelope" />
                </g>
              ))}
              {waistShown ? (
                <>
                  <path d={`M${x(g.waistAheadMm)} ${y(g.waistRadiusMm)}V${y(-g.waistRadiusMm)}`} className="builderMonitor__waist" />
                  <text x={x(g.waistAheadMm)} y={y(g.waistRadiusMm) - 4} className="builderMonitor__mark">w₀</text>
                  {/* named only with room beside the waist's own name */}
                  {[-1, 1].map((sign) => Math.abs(g.waistAheadMm + sign * g.rayleighMm) <= halfMm && Math.abs(x(g.rayleighMm) - x(0)) > 32 ? (
                    <text key={sign} x={x(g.waistAheadMm + sign * g.rayleighMm)} y={y(0) - 3} className="builderMonitor__mark builderMonitor__mark--faint">{sign < 0 ? "−z_R" : "+z_R"}</text>
                  ) : null)}
                </>
              ) : null}
            </g>
          );
        })}
        <path d={`M${x(0)} ${SIDE.top - 4}V${SIDE.bottom}`} className="builderMonitor__here" />
        <text x={x(0) + 3} y={SIDE.top + 4} className="builderMonitor__mark">Monitor</text>
      </svg>
    </figure>
  );
}

function envelope(spot: MonitorSpot, zMm: number): number {
  const g = spot.gaussian!;
  return g.waistRadiusMm * Math.hypot(1, (zMm - g.waistAheadMm) / g.rayleighMm);
}

function waistLabel(aheadMm: number): string {
  if (Math.abs(aheadMm) < 0.05) return "at the Monitor";
  return `${lengthLabel(Math.abs(aheadMm))} ${aheadMm > 0 ? "ahead" : "behind"}`;
}

function wavefrontLabel(curvatureMm: number): string {
  if (!Number.isFinite(curvatureMm)) return "flat (at the waist)";
  return `R = ${lengthLabel(Math.abs(curvatureMm))}, ${curvatureMm > 0 ? "diverging" : "converging"}`;
}

function SpotStats({ spot }: { spot: MonitorSpot }) {
  const g = spot.gaussian;
  const rows: [string, string][] = [
    ["Power", `${formatSignificant(spot.power * 100, 3)}% of the laser`],
    ["Path length", `${formatSignificant(spot.pathLengthMm, 4)} mm · ${timeLabel(spot.timePs)}`],
    ["Centre", Math.hypot(...spot.offsetMm) < 0.001 ? "on the card's centre" : `${lengthLabel(spot.offsetMm[0])} across, ${lengthLabel(spot.offsetMm[1])} up`],
    ...(spot.field ? [["Polarization", polarizationLabel(spot.field, spot.direction)] as [string, string]] : []),
    ...(g ? [
      ["Radius here", lengthLabel(g.radiusMm)],
      ["Waist", `w₀ ${lengthLabel(g.waistRadiusMm)}, ${waistLabel(g.waistAheadMm)}`],
      ["Rayleigh range", lengthLabel(g.rayleighMm)],
      ["Wavefront", wavefrontLabel(g.curvatureMm)],
      ["Wavelength", `${formatSignificant(g.wavelengthNm, 4)} nm${g.m2 !== 1 ? ` · M² ${formatSignificant(g.m2, 3)}` : ""}`],
    ] as [string, string][] : []),
  ];
  return (
    <dl className="builderMonitor__stats">
      {rows.map(([term, value]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A Monitor's view: the card as a profiler shows it, its x and y profiles,
 * each spot's envelope along the light, and the numbers.
 */
export function MonitorView({
  reading,
  laserName,
  laserColor,
}: {
  reading: MonitorReading;
  laserName: (laserId: string) => string;
  laserColor: (laserId: string) => string;
}) {
  const { spots, pairs } = reading;
  const colorOf = useMemo(() => (spot: MonitorSpot) => laserColor(spot.laserId), [laserColor]);
  if (spots.length === 0) {
    return (
      <p className="builderInspector__hint" role="status">
        No light here. Drag the Monitor onto a Beam: it snaps on within 5 mm.
      </p>
    );
  }
  const halfMm = cardViewHalfMm(spots);
  const centre = brightestMm(spots);
  const lasers = [...new Set(spots.map((spot) => spot.laserId))];
  return (
    <div className="builderMonitor" aria-label="Light on the Monitor">
      <div className="builderMonitor__top">
        <CardImage spots={spots} halfMm={halfMm} colorOf={colorOf} />
        <div className="builderMonitor__profiles">
          <ProfilePlot points={cardProfile(spots, "x", centre, halfMm)} axis="x" />
          <ProfilePlot points={cardProfile(spots, "y", centre, halfMm)} axis="y" />
        </div>
      </div>
      <SideView spots={spots} colorOf={colorOf} />
      <p className="builderInspector__hint">
        Between two lenses the waist reads the same from anywhere on the light: move the Monitor along it to find a focus.
      </p>
      {lasers.map((laserId) => (
        <section key={laserId} className="builderMonitor__laser">
          {lasers.length > 1 || spots.length > 1 ? (
            <h4><span className="builderMonitor__swatch" style={{ background: laserColor(laserId) }} />{laserName(laserId)}</h4>
          ) : null}
          {spots.filter((spot) => spot.laserId === laserId).map((spot, index) => (
            spot.name ? (
              <details key={index} className="builderMonitor__spot">
                <summary>
                  {spot.name} · {formatSignificant(spot.power * 100, 3)}%
                  {spot.gaussian ? ` · r ${lengthLabel(spot.gaussian.radiusMm)}` : ""}
                  {spot.deltaPathMm ? ` · Δ ${formatSignificant(spot.deltaPathMm, 4)} mm` : ""}
                </summary>
                <SpotStats spot={spot} />
              </details>
            ) : <SpotStats key={index} spot={spot} />
          ))}
          {pairs.filter((pair) => spots[pair.a].laserId === laserId).map((pair) => (
            <p key={`${pair.a}-${pair.b}`} className="builderMonitor__pair">
              {spots[pair.a].name} ↔ {spots[pair.b].name}: Δ path {formatSignificant(pair.deltaPathMm, 4)} mm · Δ t {timeLabel(pair.deltaTimePs)}
              {Number.isFinite(pair.overlap) ? ` · overlap ${formatSignificant(pair.overlap * 100, 3)}%` : ""}
            </p>
          ))}
        </section>
      ))}
    </div>
  );
}
