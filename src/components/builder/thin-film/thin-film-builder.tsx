"use client";

import { useMemo, useState, type ChangeEvent } from "react";

import { FileDrop, TABLE_FILE_ACCEPT } from "@/components/plotters/file-drop";
import { ToolIntro } from "@/components/tool-intro";

import { LayerEditor } from "./layer-editor";
import { parseMeasuredCsv, type MeasuredPoint } from "./measured";
import { compute, layerCount, microcavity, type Row, type SampleSetup } from "./model";
import { SpectrumPlot } from "./spectrum-plot";
import { StackStrip } from "./stack-strip";

// Three layouts of the same parts, for choosing one; the switcher goes once one is chosen.
const VARIANTS = [
  { id: "sheet", label: "A · Sheet" },
  { id: "stack", label: "B · Stack" },
  { id: "plot", label: "C · Plot first" },
] as const;
type VariantId = (typeof VARIANTS)[number]["id"];

function Readout({ result }: { result: ReturnType<typeof compute> }) {
  if (!result.ok) return <p className="thinFilmReadout thinFilmReadout--error" role="alert">{result.error}</p>;
  const { R, T, fieldAtFilm } = result.atLaser;
  return (
    <dl className="thinFilmReadout">
      <div className="thinFilmReadout__main">
        <dt>Film field at 795 nm</dt>
        <dd>{fieldAtFilm === null ? "—" : fieldAtFilm.toFixed(2)}</dd>
        <dd className="thinFilmReadout__unit">|E/E<sub>inc</sub>|²</dd>
        {result.filmNote ? <dd className="thinFilmReadout__note">{result.filmNote}</dd> : null}
      </div>
      <div>
        <dt>R at 795 nm</dt>
        <dd>{R.toFixed(3)}</dd>
      </div>
      <div>
        <dt>T at 795 nm</dt>
        <dd>{T.toFixed(3)}</dd>
      </div>
    </dl>
  );
}

function MeasuredInput({ measured, onMeasured }: { measured: MeasuredPoint[] | null; onMeasured: (points: MeasuredPoint[] | null) => void }) {
  const [note, setNote] = useState<string | null>(null);
  async function read(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const points = parseMeasuredCsv(await file.text());
    setNote(points ? `${points.length} points` : "No wavelength, R columns found.");
    onMeasured(points);
  }
  return (
    <div className="thinFilmMeasured">
      <FileDrop kind="CSV file" accept={TABLE_FILE_ACCEPT} onChange={read} />
      <p className="field__note">Wavelength (nm), then normalized R.{note ? ` ${note}.` : ""}</p>
      {measured ? (
        <button type="button" className="buttonLink" onClick={() => { onMeasured(null); setNote(null); }}>
          Remove overlay
        </button>
      ) : null}
    </div>
  );
}

export function ThinFilmBuilder() {
  const [setup, setSetup] = useState<SampleSetup>(microcavity);
  const [measured, setMeasured] = useState<MeasuredPoint[] | null>(null);
  const [variant, setVariant] = useState<VariantId>("sheet");

  const result = useMemo(() => compute(setup), [setup]);
  const setRows = (rows: Row[]) => setSetup({ ...setup, rows });

  const editor = <LayerEditor rows={setup.rows} onChange={setRows} onReset={() => setSetup(microcavity())} />;
  const plot = result.ok ? <SpectrumPlot points={result.points} measured={measured} /> : <p className="thinFilmPlot__empty">No spectrum yet.</p>;
  const readout = <Readout result={result} />;
  const overlay = <MeasuredInput measured={measured} onMeasured={setMeasured} />;

  return (
    <section className="pageSection thinFilm">
      <ToolIntro href="/builder/thin-film" />
      <div className="thinFilm__variants" role="group" aria-label="Layout variant">
        {VARIANTS.map((v) => (
          <button key={v.id} type="button" className="buttonLink" aria-pressed={variant === v.id} onClick={() => setVariant(v.id)}>
            {v.label}
          </button>
        ))}
      </div>

      {variant === "sheet" ? (
        <div className="thinFilm__cols">
          <div className="thinFilm__col">
            <h2>Layers</h2>
            {editor}
          </div>
          <div className="thinFilm__col">
            {readout}
            {plot}
            {overlay}
          </div>
        </div>
      ) : null}

      {variant === "stack" ? (
        <>
          <StackStrip rows={setup.rows} />
          {plot}
          {readout}
          <div className="thinFilm__cols thinFilm__cols--even">
            <details className="advancedSettings" open>
              <summary>Layers · {layerCount(setup.rows)}</summary>
              {editor}
            </details>
            <div className="thinFilm__col">
              <h2>Measured</h2>
              {overlay}
            </div>
          </div>
        </>
      ) : null}

      {variant === "plot" ? (
        <>
          {readout}
          {plot}
          <details className="advancedSettings">
            <summary>Layers · {layerCount(setup.rows)}</summary>
            {editor}
          </details>
          <details className="advancedSettings">
            <summary>Compare with a measurement{measured ? " · loaded" : ""}</summary>
            {overlay}
          </details>
        </>
      ) : null}
    </section>
  );
}
