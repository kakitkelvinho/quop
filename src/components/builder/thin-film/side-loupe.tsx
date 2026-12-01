import type { Ref } from "react";

import { tickStepNm, totalThicknessNm, type Slice } from "./slices";

const SIZE = 260;
const BAND = { top: 60, bottom: 180 };
const STACK_LEFT = 52;
const GLASS_PX = 52;
const STACK_PX = SIZE - STACK_LEFT - GLASS_PX - 14;

const FILLS: Record<string, string> = {
  Ta2O5: "#5d6b80",
  SiO2: "#c9d3df",
  MeLPPP: "#d6c400",
};

/**
 * The inspector's drawing of the stack turned to lie along the beam, as it does in the scene:
 * light enters from the left, through the layers, to the glass on the right, with the depth axis below.
 * The lens is tilted to match the side face as the camera sees it (see LoupeTilt in chip-scene.tsx).
 */
export function SideLoupe({ slices, lensRef }: { slices: Slice[]; lensRef: Ref<HTMLDivElement> }) {
  const total = totalThicknessNm(slices);
  const pxPerNm = total > 0 ? STACK_PX / total : 0;
  const step = tickStepNm(total);
  const ticks = Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => i * step);
  const right = STACK_LEFT + total * pxPerNm;
  const mid = (BAND.top + BAND.bottom) / 2;
  return (
    <div className="thinFilmLoupe" aria-hidden="true">
      <div className="thinFilmLoupe__lens" ref={lensRef}>
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE}>
          <line x1={12} x2={STACK_LEFT - 6} y1={mid} y2={mid} className="thinFilmStack__light" />
          <path d={`M${STACK_LEFT - 12} ${mid - 4}L${STACK_LEFT - 6} ${mid}L${STACK_LEFT - 12} ${mid + 4}`} className="thinFilmStack__light" fill="none" />
          <text x={12} y={mid - 10} className="thinFilmStack__side">light</text>

          {slices.map((slice, i) => (
            <rect
              key={i}
              x={STACK_LEFT + slice.topNm * pxPerNm}
              y={BAND.top}
              width={Math.max(slice.thicknessNm * pxPerNm, 0.6)}
              height={BAND.bottom - BAND.top}
              fill={FILLS[String(slice.material)] ?? "#b07acc"}
              className="thinFilmLoupe__slice"
            />
          ))}

          <rect x={right} y={BAND.top} width={GLASS_PX} height={BAND.bottom - BAND.top} className="thinFilmStack__substrate" />
          <text x={right + GLASS_PX / 2} y={mid + 3} textAnchor="middle" className="thinFilmStack__side">glass</text>

          <line x1={STACK_LEFT} x2={right} y1={BAND.bottom + 10} y2={BAND.bottom + 10} className="thinFilmStack__axis" />
          {ticks.map((nm) => (
            <g key={nm}>
              <line x1={STACK_LEFT + nm * pxPerNm} x2={STACK_LEFT + nm * pxPerNm} y1={BAND.bottom + 10} y2={BAND.bottom + 14} className="thinFilmStack__axis" />
              <text x={STACK_LEFT + nm * pxPerNm} y={BAND.bottom + 26} textAnchor="middle" className="thinFilmStack__side">{nm}</text>
            </g>
          ))}
          <text x={right + 6} y={BAND.bottom + 14} className="thinFilmStack__side">nm</text>
        </svg>
      </div>
    </div>
  );
}
