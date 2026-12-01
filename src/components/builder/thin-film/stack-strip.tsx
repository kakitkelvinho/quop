import type { Row } from "./model";

const COLOURS: Record<string, string> = {
  Ta2O5: "var(--foreground)",
  SiO2: "var(--muted)",
  MeLPPP: "var(--focus-ring)",
  glass: "var(--border)",
  air: "var(--border)",
};

function Bar({ material, thicknessNm }: { material: string | number; thicknessNm: number }) {
  const name = String(material);
  return (
    <span
      className="thinFilmStrip__layer"
      title={`${name}, ${thicknessNm} nm`}
      style={{ flexGrow: Math.max(thicknessNm, 3), background: COLOURS[name] ?? "var(--accent)" }}
    />
  );
}

/** The stack drawn to scale, light entering from the left; a repeat is drawn once in a bracket. */
export function StackStrip({ rows }: { rows: Row[] }) {
  return (
    <div className="thinFilmStrip" aria-hidden="true">
      {rows.map((row) =>
        row.kind === "layer" ? (
          <Bar key={row.id} material={row.material} thicknessNm={row.thicknessNm} />
        ) : (
          <span key={row.id} className="thinFilmStrip__repeat" style={{ flexGrow: row.layers.reduce((s, l) => s + Math.max(l.thicknessNm, 3), 0) }}>
            <span className="thinFilmStrip__bars">
              {row.layers.map((l) => (
                <Bar key={l.id} material={l.material} thicknessNm={l.thicknessNm} />
              ))}
            </span>
            <span className="thinFilmStrip__count">× {row.count}</span>
          </span>
        ),
      )}
    </div>
  );
}
