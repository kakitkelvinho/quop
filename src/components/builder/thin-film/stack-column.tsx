import { materialLabel, type Material } from "./model";
import { tickStepNm, totalThicknessNm, type Slice } from "./slices";

const WIDTH = 156;
const HEIGHT = 500;
const AXIS_X = 38;
const LEFT = 46;
const RIGHT = 140;
const TOP = 34;
const SUBSTRATE_PX = 46;
const BOTTOM_PAD = 6;

const FILLS: Record<string, string> = {
  Ta2O5: "#5d6b80",
  SiO2: "#c9d3df",
  MeLPPP: "#d6c400",
};

const fillOf = (material: Material) => FILLS[String(material)] ?? "#b07acc";

/**
 * The film cut open, light coming in from the top: slices stacked downward to the
 * glass substrate, each as tall as it is thick, with a depth axis in nm.
 */
export function StackColumn({ slices, selectedId, onSelect }: { slices: Slice[]; selectedId: string | null; onSelect: (rowId: string) => void }) {
  const total = totalThicknessNm(slices);
  const pxPerNm = total > 0 ? (HEIGHT - TOP - SUBSTRATE_PX - BOTTOM_PAD) / total : 0;
  const step = tickStepNm(total);
  const ticks = Array.from({ length: Math.floor(total / step) + 1 }, (_, i) => i * step);
  const bottom = TOP + total * pxPerNm;
  const mid = (LEFT + RIGHT) / 2;
  return (
    <figure className="thinFilmStack">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label="Film layers, cross-section, light entering from the top">
        <line x1={mid} x2={mid} y1={6} y2={TOP - 4} className="thinFilmStack__light" />
        <path d={`M${mid - 4} ${TOP - 9}L${mid} ${TOP - 3}L${mid + 4} ${TOP - 9}`} className="thinFilmStack__light" fill="none" />
        <text x={mid + 8} y={13} className="thinFilmStack__side">light</text>

        <line x1={AXIS_X} x2={AXIS_X} y1={TOP} y2={bottom} className="thinFilmStack__axis" />
        {ticks.map((nm) => (
          <g key={nm}>
            <line x1={AXIS_X - 3} x2={AXIS_X} y1={TOP + nm * pxPerNm} y2={TOP + nm * pxPerNm} className="thinFilmStack__axis" />
            <text x={AXIS_X - 6} y={TOP + nm * pxPerNm + 3} textAnchor="end" className="thinFilmStack__side">{nm}</text>
          </g>
        ))}
        <text x={AXIS_X - 6} y={TOP - 8} textAnchor="end" className="thinFilmStack__side">nm</text>

        {slices.map((slice, i) => (
          <rect
            key={i}
            x={LEFT}
            y={TOP + slice.topNm * pxPerNm}
            width={RIGHT - LEFT}
            height={Math.max(slice.thicknessNm * pxPerNm, 0.6)}
            fill={fillOf(slice.material)}
            className="thinFilmStack__slice"
            onClick={() => onSelect(slice.rowId)}
          >
            <title>{`${i + 1}. ${materialLabel(slice.material)}, ${slice.thicknessNm} nm`}</title>
          </rect>
        ))}

        {slices.map((slice, i) =>
          slice.rowId === selectedId ? (
            <path
              key={i}
              d={`M${RIGHT + 2} ${TOP + (slice.topNm + slice.thicknessNm / 2) * pxPerNm}l8 -3.5v7z`}
              className="thinFilmStack__arrow"
            />
          ) : null,
        )}

        <rect x={LEFT} y={bottom} width={RIGHT - LEFT} height={SUBSTRATE_PX} className="thinFilmStack__substrate" />
        <text x={mid} y={bottom + SUBSTRATE_PX / 2 + 3} textAnchor="middle" className="thinFilmStack__side">glass</text>
      </svg>
    </figure>
  );
}
