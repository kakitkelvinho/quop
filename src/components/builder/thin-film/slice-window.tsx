"use client";

import { useEffect, useState } from "react";

import { PanelBar, PanelResize } from "@/components/builder/panel-frame";
import { usePanel } from "@/components/builder/use-panel-drag";

import { MATERIAL_NAMES, customIndex, indexParts, isCustom, type Material, type Row } from "./model";
import { findLayer, setRepeatCount, toSlices, updateLayer } from "./slices";
import { CustomIndex } from "./custom-index";
import { StackColumn } from "./stack-column";

const CUSTOM = "custom";

function NumberField({ label, value, min, integer = false, unit, onCommit }: { label: string; value: number; min: number; integer?: boolean; unit?: string; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="thinFilmWindow__field">
      <span>{label}</span>
      <span className="thinFilmWindow__input">
        <input
          type="number"
          inputMode="decimal"
          min={min}
          step={integer ? 1 : "any"}
          value={draft ?? String(value)}
          onChange={(event) => {
            setDraft(event.target.value);
            const next = Number(event.target.value);
            if (event.target.value !== "" && Number.isFinite(next) && next >= min && (!integer || Number.isInteger(next))) onCommit(next);
          }}
          onBlur={() => setDraft(null)}
        />
        {unit ? <span>{unit}</span> : null}
      </span>
    </label>
  );
}

/** Like the Tabletop's Inspector: a panel that moves, on the right until it is moved. Slices left, the selected slice's properties right. */
export function SliceWindow({ rows, filmMaterial, onChange, onReset, onClose }: { rows: Row[]; filmMaterial: string; onChange: (rows: Row[]) => void; onReset: () => void; onClose: () => void }) {
  const slices = toSlices(rows, filmMaterial);
  const [picked, setPicked] = useState<string | null>(null);
  const selectedId = picked ?? slices.find((s) => s.isFilm)?.rowId ?? slices[0]?.rowId ?? null;
  const found = selectedId ? findLayer(rows, selectedId) : null;
  const number = selectedId ? slices.findIndex((s) => s.rowId === selectedId) + 1 : 0;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // the default pick is "the layer made of the film's material", so an edit that changes the material must pin it first
  const edit = (next: Row[]) => {
    setPicked(selectedId);
    onChange(next);
  };
  const panel = usePanel("thinfilm-layers");
  const material = found?.layer.material;
  const index = material !== undefined && isCustom(material) ? indexParts(material) : null;
  const custom = index !== null;

  return (
    <aside {...panel.frame} className={`builderIsland builderHud__inspector thinFilmInspector${panel.className}`} aria-label="Layers">
      {panel.moves ? <PanelBar title="Layers" {...panel.bar} onClose={onClose} /> : null}
      <div className="thinFilmInspector__body">
        <div className="thinFilmInspector__stack">
          <StackColumn slices={slices} selectedId={selectedId} onSelect={setPicked} />
        </div>
        <div className="thinFilmInspector__fields">
          {found && selectedId ? (
            <>
              <h2>Layer {number} of {slices.length}</h2>
              <label className="thinFilmWindow__field">
                <span>Material</span>
                <select
                  value={custom ? CUSTOM : String(material)}
                  onChange={(event) => edit(updateLayer(rows, selectedId, { material: event.target.value === CUSTOM ? 1.5 : (event.target.value as Material) }))}
                >
                  {MATERIAL_NAMES.map((name) => <option key={name}>{name}</option>)}
                  <option value={CUSTOM}>Custom</option>
                </select>
              </label>
              {index ? (
                <CustomIndex n={index.n} k={index.k} onChange={(n, k) => edit(updateLayer(rows, selectedId, { material: customIndex(n, k) }))} />
              ) : null}
              <NumberField label="Thickness" value={found.layer.thicknessNm} min={0} unit="nm" onCommit={(d) => edit(updateLayer(rows, selectedId, { thicknessNm: d }))} />
              {found.block ? (
                <NumberField label="Repeats" value={found.block.count} min={1} integer unit="×" onCommit={(n) => onChange(setRepeatCount(rows, found.block!.id, n))} />
              ) : null}
            </>
          ) : (
            <p className="thinFilmWindow__note">Click a slice to edit it.</p>
          )}
          <button type="button" className="buttonLink" onClick={() => { setPicked(null); onReset(); }}>Reset to microcavity</button>
        </div>
      </div>
      {panel.resize ? <PanelResize {...panel.resize} /> : null}
    </aside>
  );
}
