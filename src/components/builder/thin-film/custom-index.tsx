"use client";

import { useState } from "react";

import { Tex } from "./tex";

function Box({ label, min, value, onCommit }: { label: string; min: number; value: number; onCommit: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number"
      inputMode="decimal"
      aria-label={label}
      min={min}
      step="any"
      value={draft ?? String(value)}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = Number(event.target.value);
        if (event.target.value !== "" && Number.isFinite(next) && next >= min) onCommit(next);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

/** N = n + ik with n and k boxed, each with an arrow down to the input that sets it (k ≥ 0 absorbs). */
export function CustomIndex({ n, k, onChange }: { n: number; k: number; onChange: (n: number, k: number) => void }) {
  return (
    <div className="thinFilmIndex">
      <Tex source="N =" />
      <span className="thinFilmIndex__term">
        <Tex source="n" />
        <span className="thinFilmIndex__set"><Box label="Refractive index n" min={0.01} value={n} onCommit={(next) => onChange(next, k)} /></span>
      </span>
      <Tex source="+" />
      <span className="thinFilmIndex__imaginary">
        <Tex source="i" />
        <span className="thinFilmIndex__term">
          <Tex source="k" />
          <span className="thinFilmIndex__set"><Box label="Extinction coefficient k" min={0} value={k} onCommit={(next) => onChange(n, next)} /></span>
        </span>
      </span>
    </div>
  );
}
