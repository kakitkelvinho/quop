"use client";

import { stack } from "quop-engine";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";

import { readNumber } from "@/components/calculators/linked-pair";
import { microcavity, sampleSpectrum, toSpec } from "@/components/builder/thin-film/model";
import { ToolIntro } from "@/components/tool-intro";

import { EvolutionMap } from "./evolution-map";
import { SCG_800, type FiberSpec } from "./fiber";
import { GLASSES, elementDispersion, totalDispersion, type GlassElement } from "./glass";
import { bandPowerW, densityMwPerNm, type SimulationInput, type SimulationResult } from "./gnlse";
import { parseSpectrum } from "./measured-spectrum";
import { DEFAULT_BANDS, glassPresets, newElementId, type Band } from "./presets";
import { regime } from "./regime";
import { SpectrumChart, type Overlay } from "./spectrum-chart";
import { useSimulation } from "./use-simulation";

const HREF = "/builder/supercontinuum";
const GRID_OPTIONS = [4096, 8192, 16384] as const;
const SMOOTH_OPTIONS = [0, 1, 5] as const;
// a pause after the last keystroke before the spectrum is worked out again
const RUN_DELAY_MS = 500;

const read = (text: string) => readNumber(text.replace(/−/g, "-"));
const positive = (text: string) => {
  const value = read(text);
  return value !== null && value > 0 ? value : null;
};
const fmt = (value: number, digits = 0) =>
  Number.isFinite(value) ? value.toLocaleString("en-GB", { maximumFractionDigits: digits, minimumFractionDigits: digits }) : "—";
const mw = (watts: number) => fmt(watts * 1000, watts * 1000 < 1 ? 2 : 1);

function NumberField({ label, value, onChange, unit, note, invalid }: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  unit?: string;
  note?: ReactNode;
  invalid?: boolean;
}) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="field__control" data-invalid={invalid || undefined}>
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        {unit ? <span>{unit}</span> : null}
      </div>
      {note ? <p className="field__note">{note}</p> : null}
    </div>
  );
}

type FiberText = { lengthCm: string; gamma: string; zdw1: string; zdw2: string; dRef: string };
const FIBER_TEXT: FiberText = { lengthCm: "12", gamma: "95", zdw1: "754", zdw2: "1260", dRef: "25.3" };

type ScanRow = { gddFs2: number; powerMw: number; bandsW: number[] };

export function SupercontinuumTool() {
  const presets = useMemo(() => glassPresets(), []);
  const [centre, setCentre] = useState("795");
  const [fwhm, setFwhm] = useState("55");
  const [spectrumMode, setSpectrumMode] = useState<"gaussian" | "measured">("gaussian");
  const [measuredText, setMeasuredText] = useState("");
  const [power, setPower] = useState("20");
  const [rep, setRep] = useState("80");
  const [elements, setElements] = useState<GlassElement[]>(presets[0].elements);
  const [fiberText, setFiberText] = useState<FiberText>(FIBER_TEXT);
  const [bands, setBands] = useState<Band[]>(DEFAULT_BANDS);
  const [points, setPoints] = useState<number>(8192);
  const [toleranceText, setToleranceText] = useState("1e-6");
  const [raman, setRaman] = useState(true);
  const [steepening, setSteepening] = useState(true);
  const [log, setLog] = useState(false);
  const [smooth, setSmooth] = useState<number>(1);
  const [rangeText, setRangeText] = useState({ min: "550", max: "1150" });
  const [showCavity, setShowCavity] = useState(false);
  const [scanText, setScanText] = useState({ from: "800", to: "3400", step: "200", powers: "20, 35" });

  const single = useSimulation();
  const scan = useSimulation();

  const measured = useMemo(() => (spectrumMode === "measured" ? parseSpectrum(measuredText) : null), [spectrumMode, measuredText]);
  const centreNm = spectrumMode === "measured" && measured ? measured.peakNm : positive(centre);
  const fwhmNm = spectrumMode === "measured" && measured ? measured.fwhmNm : positive(fwhm);
  const powerW = positive(power) !== null ? positive(power)! / 1000 : null;
  const repHz = positive(rep) !== null ? positive(rep)! * 1e6 : null;
  const tolerance = positive(toleranceText);

  const fiber: FiberSpec | null = useMemo(() => {
    const lengthCm = positive(fiberText.lengthCm);
    const gamma = read(fiberText.gamma);
    const zdw1 = positive(fiberText.zdw1);
    const zdw2 = positive(fiberText.zdw2);
    const dRef = read(fiberText.dRef);
    if (lengthCm === null || gamma === null || gamma < 0 || zdw1 === null || zdw2 === null || dRef === null) return null;
    return { ...SCG_800, lengthM: lengthCm / 100, gammaPerWKm: gamma, zdw1Nm: zdw1, zdw2Nm: zdw2, dAtReferencePsNmKm: dRef };
  }, [fiberText]);

  const glass = centreNm !== null ? totalDispersion(elements, centreNm) : null;

  const input: SimulationInput | null =
    centreNm !== null && fwhmNm !== null && powerW !== null && repHz !== null && fiber && glass && tolerance !== null
      ? {
          centreNm,
          spectrum:
            spectrumMode === "measured" && measured
              ? { kind: "measured", wavelengthsNm: measured.wavelengthsNm, values: measured.values }
              : { kind: "gaussian", fwhmNm },
          gddFs2: glass.gddFs2,
          todFs3: glass.todFs3,
          coupledPowerW: powerW,
          repRateHz: repHz,
          fiber,
          points,
          tolerance,
          raman,
          selfSteepening: steepening,
          snapshots: 81,
        }
      : null;
  const inputKey = input ? JSON.stringify(input) : "";

  const { run: runSingle } = single;
  useEffect(() => {
    if (!inputKey) return;
    const timer = window.setTimeout(() => runSingle([JSON.parse(inputKey) as SimulationInput]), RUN_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [inputKey, runSingle]);

  const shown: SimulationResult | null = single.latest?.[0] ?? null;

  const estimates =
    centreNm !== null && fwhmNm !== null && glass && powerW !== null && repHz !== null && fiber
      ? regime({ centreNm, fwhmNm, gddFs2: glass.gddFs2, coupledPowerW: powerW, repRateHz: repHz, fiber })
      : null;

  const range = {
    min: positive(rangeText.min) ?? 550,
    max: Math.max((positive(rangeText.min) ?? 550) + 10, positive(rangeText.max) ?? 1150),
  };

  const cavity: Overlay | null = useMemo(() => {
    if (!showCavity) return null;
    const sample = stack.parseSample(toSpec(microcavity().rows));
    const spectrum = sampleSpectrum(sample, 500, 1000);
    return { label: "Microcavity R", x: spectrum.map((p) => p.lambda_nm), y: spectrum.map((p) => p.R) };
  }, [showCavity]);

  const series = shown
    ? [
        { id: "in", label: "Into the fibre", x: shown.input.wavelengthsNm, y: densityMwPerNm(shown.input, shown.input.binPowersW, smooth), className: "is-input" },
        { id: "out", label: "Out of the fibre", x: shown.output.wavelengthsNm, y: densityMwPerNm(shown.output, shown.output.binPowersW, smooth), className: "is-output" },
      ]
    : [];

  const evolution = useMemo(
    () => (shown ? shown.snapshots.map((s) => densityMwPerNm(shown.output, s.binPowersW, 0)) : []),
    [shown],
  );

  const todRatio = glass && glass.gddFs2 !== 0 ? glass.todFs3 / glass.gddFs2 : 0.7;
  const [scanGrid, setScanGrid] = useState<{ gddFs2: number; powerMw: number }[]>([]);
  const startScan = () => {
    if (!input) return;
    const from = read(scanText.from);
    const to = read(scanText.to);
    const step = positive(scanText.step);
    const powers = scanText.powers.split(/[,;\s]+/).map(read).filter((p): p is number => p !== null && p > 0);
    if (from === null || to === null || step === null || to < from) return;
    const grid: { gddFs2: number; powerMw: number }[] = [];
    for (const p of powers) for (let i = 0; from + i * step <= to + 1e-9 && i < 60; i++) grid.push({ gddFs2: from + i * step, powerMw: p });
    if (grid.length === 0) return;
    setScanGrid(grid);
    scan.run(grid.map((g) => ({ ...input, gddFs2: g.gddFs2, todFs3: todRatio * g.gddFs2, coupledPowerW: g.powerMw / 1000, snapshots: 2 })));
  };
  const scanRows: ScanRow[] =
    scan.state.status === "done" && scan.state.value.length === scanGrid.length
      ? scan.state.value.map((r, i) => ({ ...scanGrid[i], bandsW: bands.map((b) => bandPowerW(r.output, b.fromNm, b.toNm)) }))
      : [];

  const download = () => {
    if (!shown) return;
    const inDensity = densityMwPerNm(shown.input);
    const outDensity = densityMwPerNm(shown.output);
    const lines = [
      `# Supercontinuum model: ${fmt(powerW! * 1000, 1)} mW coupled, GDD ${fmt(glass!.gddFs2)} fs², TOD ${fmt(glass!.todFs3)} fs³`,
      ...bands.map((b) => `# ${b.label} ${b.fromNm}–${b.toNm} nm: ${mw(bandPowerW(shown.output, b.fromNm, b.toNm))} mW`),
      "wavelength_nm,input_mW_per_nm,output_mW_per_nm",
      ...Array.from(shown.output.wavelengthsNm, (l, i) => `${l.toFixed(3)},${inDensity[i].toExponential(5)},${outDensity[i].toExponential(5)}`),
    ];
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "supercontinuum-spectrum.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const setElement = (id: string, patch: Partial<GlassElement>) =>
    setElements((list) => list.map((e) => (e.id === id ? ({ ...e, ...patch } as GlassElement) : e)));

  return (
    <section className="pageSection scTool">
      <ToolIntro href={HREF} aside="Pulse propagation in a nonlinear fibre (GNLSE)" />

      <div className="scTool__layout">
        <div className="scTool__inputs">
          <h2 className="calculatorSheet__heading">Pulse</h2>
          <div className="scTool__segmented" role="radiogroup" aria-label="Input spectrum">
            {(["gaussian", "measured"] as const).map((mode) => (
              <button key={mode} type="button" role="radio" aria-checked={spectrumMode === mode} onClick={() => setSpectrumMode(mode)}>
                {mode === "gaussian" ? "Gaussian" : "Measured spectrum"}
              </button>
            ))}
          </div>
          {spectrumMode === "gaussian" ? (
            <div className="scTool__pair">
              <NumberField label="Centre" value={centre} onChange={setCentre} unit="nm" invalid={positive(centre) === null} />
              <NumberField label="Spectral FWHM" value={fwhm} onChange={setFwhm} unit="nm" invalid={positive(fwhm) === null} />
            </div>
          ) : (
            <div className="field">
              <label htmlFor="sc-measured">Spectrometer export: wavelength (nm), intensity</label>
              <div className="field__control field__control--textarea">
                <textarea
                  id="sc-measured"
                  value={measuredText}
                  placeholder={"780, 0.12\n781, 0.15\n…"}
                  onChange={(event) => setMeasuredText(event.target.value)}
                />
              </div>
              <p className="field__note">
                {measured
                  ? `Peak ${fmt(measured.peakNm, 1)} nm, FWHM ${fmt(measured.fwhmNm, 1)} nm, ${measured.wavelengthsNm.length} points. Its spectral phase is taken as flat.`
                  : "Paste two columns. Header lines are skipped; negative counts are taken as zero."}
              </p>
            </div>
          )}
          <div className="scTool__pair">
            <NumberField label="Power in the core" value={power} onChange={setPower} unit="mW" invalid={powerW === null} />
            <NumberField label="Repetition rate" value={rep} onChange={setRep} unit="MHz" invalid={repHz === null} />
          </div>

          <h2 className="calculatorSheet__heading">
            Glass before the fibre
            <span className="calculatorSheet__headingAside">
              GDD and TOD at the centre wavelength. Add a row with typed values for an objective, a prism pair (negative GDD) or the laser&apos;s own chirp.
            </span>
          </h2>
          <label className="field">
            <span>Start from</span>
            <select
              className="scTool__select"
              defaultValue=""
              onChange={(event) => {
                const preset = glassPresets().find((p) => p.id === event.target.value);
                if (preset) setElements(preset.elements);
                event.target.value = "";
              }}
            >
              <option value="" disabled>
                Choose a preset…
              </option>
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <table className="scTable scGlass">
            <thead>
              <tr>
                <th scope="col">Element</th>
                <th scope="col">Material</th>
                <th scope="col">mm</th>
                <th scope="col">GDD (fs²)</th>
                <th scope="col">TOD (fs³)</th>
                <th scope="col">
                  <span className="scTool__hidden">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {elements.map((element) => {
                const d = centreNm !== null ? elementDispersion(element, centreNm) : null;
                return (
                  <tr key={element.id}>
                    <td>
                      <input aria-label="Element" value={element.label} onChange={(e) => setElement(element.id, { label: e.target.value })} />
                    </td>
                    <td>
                      <select
                        aria-label="Material"
                        value={element.kind === "material" ? element.materialId : "custom"}
                        onChange={(e) => {
                          const value = e.target.value;
                          setElements((list) =>
                            list.map((x) =>
                              x.id !== element.id
                                ? x
                                : value === "custom"
                                  ? { id: x.id, label: x.label, kind: "custom", gddFs2: d?.gddFs2 ?? 0, todFs3: d?.todFs3 ?? 0 }
                                  : { id: x.id, label: x.label, kind: "material", materialId: value, thicknessMm: x.kind === "material" ? x.thicknessMm : 1 },
                            ),
                          );
                        }}
                      >
                        {GLASSES.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.label}
                          </option>
                        ))}
                        <option value="custom">Typed GDD, TOD</option>
                      </select>
                    </td>
                    <td>
                      {element.kind === "material" ? (
                        <NumericCell value={element.thicknessMm} label="Thickness in mm" onChange={(v) => setElement(element.id, { thicknessMm: v })} />
                      ) : null}
                    </td>
                    <td>
                      {element.kind === "custom" ? (
                        <NumericCell value={element.gddFs2} label="GDD in fs²" onChange={(v) => setElement(element.id, { gddFs2: v })} />
                      ) : (
                        fmt(d?.gddFs2 ?? NaN)
                      )}
                    </td>
                    <td>
                      {element.kind === "custom" ? (
                        <NumericCell value={element.todFs3} label="TOD in fs³" onChange={(v) => setElement(element.id, { todFs3: v })} />
                      ) : (
                        fmt(d?.todFs3 ?? NaN)
                      )}
                    </td>
                    <td>
                      <button type="button" className="scTable__remove" aria-label={`Remove ${element.label}`} onClick={() => setElements((list) => list.filter((x) => x.id !== element.id))}>
                        ×
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={3}>
                  Total
                </th>
                <td>{glass ? fmt(glass.gddFs2) : "—"}</td>
                <td>{glass ? fmt(glass.todFs3) : "—"}</td>
                <td />
              </tr>
            </tfoot>
          </table>
          <div className="scTool__actions">
            <button type="button" className="buttonLink" onClick={() => setElements((list) => [...list, { id: newElementId(), label: "Glass", kind: "material", materialId: "N-BK7", thicknessMm: 10 }])}>
              Add glass
            </button>
            <button type="button" className="buttonLink" onClick={() => setElements((list) => [...list, { id: newElementId(), label: "Prism pair", kind: "custom", gddFs2: -1000, todFs3: -8000 }])}>
              Add typed GDD
            </button>
          </div>

          <details className="advancedSettings">
            <summary>
              Fibre <span className="advancedSettings__state">· {fiberText.lengthCm} cm, γ = {fiberText.gamma} W⁻¹km⁻¹, ZDW {fiberText.zdw1} and {fiberText.zdw2} nm</span>
            </summary>
            <p className="advancedSettings__note">
              Set for a 12 cm SCG-800 photonic crystal fibre: D(λ) is a cubic through its two zero-dispersion wavelengths, with β₂ = −8,490 fs²/m and β₃ = +68,000 fs³/m at 795 nm.
            </p>
            <div className="scTool__pair">
              <NumberField label="Length" value={fiberText.lengthCm} onChange={(v) => setFiberText({ ...fiberText, lengthCm: v })} unit="cm" />
              <NumberField label="Nonlinearity γ" value={fiberText.gamma} onChange={(v) => setFiberText({ ...fiberText, gamma: v })} unit="W⁻¹ km⁻¹" />
              <NumberField label="First ZDW" value={fiberText.zdw1} onChange={(v) => setFiberText({ ...fiberText, zdw1: v })} unit="nm" />
              <NumberField label="Second ZDW" value={fiberText.zdw2} onChange={(v) => setFiberText({ ...fiberText, zdw2: v })} unit="nm" />
              <NumberField label="D at 795 nm" value={fiberText.dRef} onChange={(v) => setFiberText({ ...fiberText, dRef: v })} unit="ps/(nm km)" />
            </div>
          </details>

          <details className="advancedSettings">
            <summary>
              Bands <span className="advancedSettings__state">· {bands.map((b) => `${b.fromNm}–${b.toNm} nm`).join(", ")}</span>
            </summary>
            {bands.map((band) => (
              <div key={band.id} className="scTool__band">
                <input aria-label="Band name" value={band.label} onChange={(e) => setBands(bands.map((b) => (b.id === band.id ? { ...b, label: e.target.value } : b)))} />
                <NumericCell value={band.fromNm} label="From, nm" onChange={(v) => setBands(bands.map((b) => (b.id === band.id ? { ...b, fromNm: v } : b)))} />
                <span>–</span>
                <NumericCell value={band.toNm} label="To, nm" onChange={(v) => setBands(bands.map((b) => (b.id === band.id ? { ...b, toNm: v } : b)))} />
                <span>nm</span>
                <button type="button" className="scTable__remove" aria-label={`Remove ${band.label}`} onClick={() => setBands(bands.filter((b) => b.id !== band.id))}>
                  ×
                </button>
              </div>
            ))}
            <button type="button" className="buttonLink" onClick={() => setBands([...bands, { id: `b${Date.now()}`, label: "Band", fromNm: 700, toNm: 750 }])}>
              Add band
            </button>
          </details>

          <details className="advancedSettings">
            <summary>
              Numerics <span className="advancedSettings__state">· {points} points, tolerance {toleranceText}</span>
            </summary>
            <label className="field">
              <span>Grid</span>
              <select className="scTool__select" value={points} onChange={(e) => setPoints(Number(e.target.value))}>
                {GRID_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n} points, {fmt((n * 1000) / 1024 / 1000, 0)} ps window
                  </option>
                ))}
              </select>
            </label>
            <NumberField
              label="Step tolerance"
              value={toleranceText}
              onChange={setToleranceText}
              note="Relative photon-number error a step may make; a step above twice this is redone at half the length."
            />
            <label className="scTool__check">
              <input type="checkbox" checked={raman} onChange={(e) => setRaman(e.target.checked)} /> Raman response of silica
            </label>
            <label className="scTool__check">
              <input type="checkbox" checked={steepening} onChange={(e) => setSteepening(e.target.checked)} /> Self-steepening
            </label>
          </details>
        </div>

        <div className="scTool__results">
          <div className="scTool__bands" aria-live="polite">
            {bands.map((band) => (
              <div key={band.id} className="readout readout--primary">
                <span className="readout__label">
                  {band.label}, {band.fromNm}–{band.toNm} nm
                </span>
                <span className="readout__value">
                  {shown ? mw(bandPowerW(shown.output, band.fromNm, band.toNm)) : "—"}
                  <span className="readout__unit"> mW</span>
                </span>
                {shown ? <span className="field__note">{mw(bandPowerW(shown.input, band.fromNm, band.toNm))} mW before the fibre</span> : null}
              </div>
            ))}
          </div>
          <RunStatus state={single.state} input={input} />

          <div className="scTool__chartControls">
            <label className="scTool__check">
              <input type="checkbox" checked={log} onChange={(e) => setLog(e.target.checked)} /> Log scale
            </label>
            <label className="scTool__inline">
              Smoothing
              <select className="scTool__select" value={smooth} onChange={(e) => setSmooth(Number(e.target.value))}>
                {SMOOTH_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s === 0 ? "none" : `${s} nm FWHM`}
                  </option>
                ))}
              </select>
            </label>
            <label className="scTool__inline">
              From
              <input className="scTool__short" value={rangeText.min} onChange={(e) => setRangeText({ ...rangeText, min: e.target.value })} />
              to
              <input className="scTool__short" value={rangeText.max} onChange={(e) => setRangeText({ ...rangeText, max: e.target.value })} />
              nm
            </label>
            <label className="scTool__check">
              <input type="checkbox" checked={showCavity} onChange={(e) => setShowCavity(e.target.checked)} /> Microcavity R (Thin Film stack)
            </label>
            <button type="button" className="buttonLink scTool__small" disabled={!shown} onClick={download}>
              Download CSV
            </button>
          </div>
          <SpectrumChart series={series} bands={bands} range={range} log={log} overlay={cavity} />

          {estimates ? <RegimeTable estimates={estimates} result={shown} /> : null}

          {shown && fiber ? (
            <>
              <h2 className="calculatorSheet__heading">Along the fibre</h2>
              <EvolutionMap wavelengthsNm={shown.output.wavelengthsNm} rows={evolution} lengthMm={fiber.lengthM * 1000} range={range} />
            </>
          ) : null}

          <h2 className="calculatorSheet__heading">
            Glass scan
            <span className="calculatorSheet__headingAside">
              Band powers against the GDD before the fibre, with TOD kept at {fmt(todRatio, 2)} × GDD as in the glass above, for each coupled power.
            </span>
          </h2>
          <div className="scTool__pair scTool__pair--four">
            <NumberField label="GDD from" value={scanText.from} onChange={(v) => setScanText({ ...scanText, from: v })} unit="fs²" />
            <NumberField label="to" value={scanText.to} onChange={(v) => setScanText({ ...scanText, to: v })} unit="fs²" />
            <NumberField label="step" value={scanText.step} onChange={(v) => setScanText({ ...scanText, step: v })} unit="fs²" />
            <NumberField label="Powers" value={scanText.powers} onChange={(v) => setScanText({ ...scanText, powers: v })} unit="mW" />
          </div>
          <div className="scTool__actions">
            <button type="button" className="buttonLink" disabled={!input} onClick={startScan}>
              {scan.state.status === "running" ? "Restart scan" : "Run scan"}
            </button>
            {scan.state.status === "running" ? (
              <>
                <span className="field__note">{fmt(scan.state.fraction * 100)}% of {scanGrid.length} runs</span>
                <button type="button" className="buttonLink scTool__small" onClick={scan.cancel}>
                  Stop
                </button>
              </>
            ) : null}
          </div>
          {scanRows.length > 0 ? <ScanTable rows={scanRows} bands={bands} currentGdd={glass?.gddFs2 ?? null} /> : null}
        </div>
      </div>
    </section>
  );
}

function NumericCell({ value, label, onChange }: { value: number; label: string; onChange: (value: number) => void }) {
  const [text, setText] = useState(String(value));
  const [last, setLast] = useState(value);
  if (value !== last) {
    setLast(value);
    setText(String(value));
  }
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      value={text}
      onChange={(event) => {
        setText(event.target.value);
        const next = read(event.target.value);
        if (next !== null) {
          setLast(next);
          onChange(next);
        }
      }}
    />
  );
}

function RunStatus({ state, input }: { state: ReturnType<typeof useSimulation>["state"]; input: SimulationInput | null }) {
  if (!input) return <p className="field__note scTool__status">Check the fields marked above: one of them is not a number.</p>;
  if (state.status === "running")
    return (
      <p className="field__note scTool__status">
        <progress max={1} value={state.fraction} /> Propagating… {Math.round(state.fraction * 100)}%
      </p>
    );
  if (state.status === "failed") return <p className="field__note scTool__status">{state.message}</p>;
  if (state.status === "done") {
    const r = state.value[0];
    return (
      <p className="field__note scTool__status">
        {r.steps} steps ({r.rejectedSteps} redone); {(r.absorbedFraction * 100).toFixed(2)}% of the photons reached the grid&apos;s absorbing edges.
      </p>
    );
  }
  return null;
}

function RegimeTable({ estimates, result }: { estimates: ReturnType<typeof regime>; result: SimulationResult | null }) {
  const rows: [string, string, string][] = [
    ["Pulse energy in the core", `${fmt(estimates.energyNJ, 3)} nJ`, "P / f_rep"],
    ["Transform limit", `${fmt(estimates.transformLimitFs, 1)} fs`, "0.441 λ²/(cΔλ), Gaussian"],
    [
      "Pulse length at the fibre",
      result ? `${fmt(result.inputFwhmFs)} fs` : `${fmt(estimates.stretchedFs)} fs`,
      result ? `FWHM of |A(0,T)|², TOD included (GDD alone: ${fmt(estimates.stretchedFs)} fs)` : "GDD alone, Gaussian",
    ],
    ["Peak power at the fibre", result ? `${fmt(result.inputPeakPowerW)} W` : `${fmt(estimates.peakPowerW)} W`, result ? "peak of |A(0,T)|²" : "0.94 E/T"],
    ["Fibre β₂ at the centre", `${fmt(estimates.beta2Fs2PerM)} fs²/m`, "−λ²D/(2πc)"],
    ["GDD the fibre undoes by dispersion alone", `${fmt(estimates.fiberUndoesFs2)} fs²`, "−β₂L"],
    ["GDD left at the output, no nonlinearity", `${fmt(estimates.linearOutputGddFs2)} fs²`, "GDD + β₂L"],
    ["Nonlinear phase at the input peak", `${fmt(estimates.nonlinearPhaseRad, 1)} rad`, "γP₀L"],
    ["Soliton order once compressed", fmt(estimates.solitonOrder, 1), "√(γP₀T₀²/|β₂|), sech² at the transform limit"],
    ["Dispersion length", `${fmt(estimates.dispersionLengthMm, 1)} mm`, "T₀²/|β₂|"],
    ["Fission length", `${fmt(estimates.fissionLengthMm, 1)} mm`, "L_D/N"],
    ["Modulation instability length", `${fmt(estimates.modulationInstabilityLengthMm, 1)} mm`, "16 L_NL; below N ≈ 16 fission comes first and the continuum stays coherent"],
  ];
  return (
    <details className="advancedSettings" open>
      <summary>Pulse and regime</summary>
      <table className="scTable scRegime">
        <tbody>
          {rows.map(([label, value, how]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{value}</td>
              <td className="scTable__how">{how}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

function ScanTable({ rows, bands, currentGdd }: { rows: ScanRow[]; bands: Band[]; currentGdd: number | null }) {
  const powers = [...new Set(rows.map((r) => r.powerMw))];
  const gdds = [...new Set(rows.map((r) => r.gddFs2))];
  const at = (gdd: number, power: number) => rows.find((r) => r.gddFs2 === gdd && r.powerMw === power);
  const best = powers.map((p) => {
    const candidates = rows.filter((r) => r.powerMw === p);
    return candidates.reduce((a, b) => (b.bandsW[0] > a.bandsW[0] ? b : a)).gddFs2;
  });
  const nearest = currentGdd === null ? null : gdds.reduce((a, b) => (Math.abs(b - currentGdd) < Math.abs(a - currentGdd) ? b : a));
  return (
    <div className="scTool__scroll">
      <table className="scTable scScan">
        <thead>
          <tr>
            <th scope="col" rowSpan={2}>
              GDD (fs²)
            </th>
            {powers.map((p) => (
              <th key={p} scope="colgroup" colSpan={bands.length}>
                {fmt(p, 1)} mW
              </th>
            ))}
          </tr>
          <tr>
            {powers.flatMap((p) =>
              bands.map((b) => (
                <th key={`${p}-${b.id}`} scope="col">
                  {b.fromNm}–{b.toNm}
                </th>
              )),
            )}
          </tr>
        </thead>
        <tbody>
          {gdds.map((g) => (
            <tr key={g} className={g === nearest ? "is-current" : undefined}>
              <th scope="row">{fmt(g)}</th>
              {powers.flatMap((p, pi) =>
                bands.map((b, bi) => {
                  const row = at(g, p);
                  return (
                    <td key={`${p}-${b.id}`} className={bi === 0 && best[pi] === g ? "is-best" : undefined}>
                      {row ? mw(row.bandsW[bi]) : "—"}
                    </td>
                  );
                }),
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="field__note">Band powers in mW. The highest first band at each power is marked; the row nearest the glass above is shaded.</p>
    </div>
  );
}
