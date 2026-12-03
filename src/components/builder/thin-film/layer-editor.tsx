"use client";

import { useState } from "react";

import { MATERIAL_NAMES, customIndex, indexParts, isCustom, newId, type LayerRow, type Material, type RepeatRow, type Row } from "./model";

const CUSTOM = "custom";

function NumberInput({
  value,
  label,
  min,
  integer = false,
  onCommit,
}: {
  value: number;
  label: string;
  min: number;
  integer?: boolean;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="thinFilmEditor__number"
      aria-label={label}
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
  );
}

function LayerLine({
  row,
  position,
  selected,
  onChange,
  onRemove,
  onMove,
}: {
  row: LayerRow;
  position: string;
  selected?: boolean;
  onChange: (row: LayerRow) => void;
  onRemove: () => void;
  onMove?: (delta: -1 | 1) => void;
}) {
  const custom = isCustom(row.material);
  const index = custom ? indexParts(row.material as number | [number, number]) : null;
  return (
    <div className="thinFilmEditor__line" data-selected={selected || undefined} data-row-id={row.id}>
      <span className="thinFilmEditor__index">{position}</span>
      <select
        aria-label={`Material of layer ${position}`}
        value={custom ? CUSTOM : String(row.material)}
        onChange={(event) =>
          onChange({ ...row, material: event.target.value === CUSTOM ? 1.5 : (event.target.value as Material) })
        }
      >
        {MATERIAL_NAMES.map((name) => (
          <option key={name}>{name}</option>
        ))}
        <option value={CUSTOM}>Custom</option>
      </select>
      {index ? (
        <>
          <NumberInput label={`Refractive index of layer ${position}`} value={index.n} min={0.01} onCommit={(n) => onChange({ ...row, material: customIndex(n, index.k) })} />
          <NumberInput label={`Extinction coefficient k of layer ${position}`} value={index.k} min={0} onCommit={(k) => onChange({ ...row, material: customIndex(index.n, k) })} />
        </>
      ) : null}
      <NumberInput label={`Thickness of layer ${position} (nm)`} value={row.thicknessNm} min={0} onCommit={(d) => onChange({ ...row, thicknessNm: d })} />
      <span className="thinFilmEditor__unit">nm</span>
      <span className="thinFilmEditor__actions">
        {onMove ? (
          <>
            <button type="button" aria-label={`Move layer ${position} up`} onClick={() => onMove(-1)}>↑</button>
            <button type="button" aria-label={`Move layer ${position} down`} onClick={() => onMove(1)}>↓</button>
          </>
        ) : null}
        <button type="button" aria-label={`Remove layer ${position}`} onClick={onRemove}>×</button>
      </span>
    </div>
  );
}

const blankLayer = (): LayerRow => ({ kind: "layer", id: newId(), material: "SiO2", thicknessNm: 50 });

export function LayerEditor({ rows, selectedId, onChange, onReset }: { rows: Row[]; selectedId: string | null; onChange: (rows: Row[]) => void; onReset: () => void }) {
  const replace = (index: number, row: Row) => onChange(rows.map((r, i) => (i === index ? row : r)));
  const remove = (index: number) => onChange(rows.filter((_, i) => i !== index));
  const move = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= rows.length) return;
    const next = [...rows];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  return (
    <div className="thinFilmEditor">
      <p className="thinFilmEditor__side">Light enters from air</p>
      {rows.map((row, index) =>
        row.kind === "layer" ? (
          <LayerLine key={row.id} row={row} selected={row.id === selectedId} position={String(index + 1)} onChange={(r) => replace(index, r)} onRemove={() => remove(index)} onMove={(d) => move(index, d)} />
        ) : (
          <RepeatBlock key={row.id} row={row} selectedId={selectedId} position={String(index + 1)} onChange={(r) => replace(index, r)} onRemove={() => remove(index)} onMove={(d) => move(index, d)} />
        ),
      )}
      <p className="thinFilmEditor__side">Substrate: glass</p>
      <div className="thinFilmEditor__add">
        <button type="button" className="buttonLink" onClick={() => onChange([...rows, blankLayer()])}>Add layer</button>
        <button type="button" className="buttonLink" onClick={() => onChange([...rows, { kind: "repeat", id: newId(), count: 2, layers: [blankLayer()] }])}>Add repeat</button>
        <button type="button" className="buttonLink" onClick={onReset}>Reset to microcavity</button>
      </div>
    </div>
  );
}

function RepeatBlock({
  row,
  selectedId,
  position,
  onChange,
  onRemove,
  onMove,
}: {
  row: RepeatRow;
  selectedId: string | null;
  position: string;
  onChange: (row: RepeatRow) => void;
  onRemove: () => void;
  onMove: (delta: -1 | 1) => void;
}) {
  return (
    <div className="thinFilmEditor__repeat">
      <div className="thinFilmEditor__line">
        <span className="thinFilmEditor__index">{position}</span>
        <span className="thinFilmEditor__repeatLabel">Repeat</span>
        <NumberInput label={`Repeat count of block ${position}`} value={row.count} min={1} integer onCommit={(count) => onChange({ ...row, count })} />
        <span className="thinFilmEditor__unit">×</span>
        <span className="thinFilmEditor__actions">
          <button type="button" aria-label={`Move block ${position} up`} onClick={() => onMove(-1)}>↑</button>
          <button type="button" aria-label={`Move block ${position} down`} onClick={() => onMove(1)}>↓</button>
          <button type="button" aria-label={`Remove block ${position}`} onClick={onRemove}>×</button>
        </span>
      </div>
      {row.layers.map((inner, i) => (
        <LayerLine
          key={inner.id}
          row={inner}
          selected={inner.id === selectedId}
          position={`${position}.${i + 1}`}
          onChange={(r) => onChange({ ...row, layers: row.layers.map((l, j) => (j === i ? r : l)) })}
          onRemove={() => onChange({ ...row, layers: row.layers.filter((_, j) => j !== i) })}
        />
      ))}
      <button type="button" className="thinFilmEditor__inner buttonLink" onClick={() => onChange({ ...row, layers: [...row.layers, blankLayer()] })}>
        Add layer to block
      </button>
    </div>
  );
}
