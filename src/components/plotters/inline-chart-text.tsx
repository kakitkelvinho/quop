"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

export function InlineChartText({ kind, value, bounds, fontFamily, fontSize, onChange, onFinish, onCancel }: {
  kind: "x" | "y" | "title";
  value: string;
  bounds: CSSProperties;
  fontFamily: string;
  fontSize: number;
  onChange: (value: string) => void;
  onFinish: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  return (
    <div className={`interactiveChart__inlineText interactiveChart__inlineText--${kind}`} style={bounds} onPointerDown={(event) => event.stopPropagation()} onPointerMove={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
      <input ref={ref} aria-label={kind === "title" ? "Chart title text" : `${kind}-axis label text`} style={{ fontFamily, fontSize }} value={value} onChange={(event) => onChange(event.target.value)} onBlur={onFinish} onKeyDown={(event) => {
        if (event.key === "Enter") { event.preventDefault(); onFinish(); }
        else if (event.key === "Escape") { event.preventDefault(); onCancel(); }
        event.stopPropagation();
      }} />
    </div>
  );
}

/**
 * Text on the FITS figure that edits in place. `autoEdit` opens it already
 * editing, for blank text an "Add …" button just asked for; `onDone` runs when
 * that editing ends.
 */
export function EditableFigureText({ value, label, onChange, autoEdit = false, onDone }: { value: string; label: string; onChange: (value: string) => void; autoEdit?: boolean; onDone?: () => void }) {
  const [original, setOriginal] = useState<string | null>(autoEdit ? value : null);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (original !== null) { ref.current?.focus(); ref.current?.select(); } }, [original]);
  function finish() { setOriginal(null); onDone?.(); }
  return original === null ? (
    <button type="button" className="fitsImageFigure__editableText" aria-label={`Edit ${label}`} onClick={() => setOriginal(value)}>{value}</button>
  ) : (
    <input ref={ref} className="fitsImageFigure__inlineInput" aria-label={`${label} text`} value={value} onChange={(event) => onChange(event.target.value)} onBlur={finish} onKeyDown={(event) => {
      if (event.key === "Enter") finish();
      else if (event.key === "Escape") { onChange(original); finish(); }
      event.stopPropagation();
    }} />
  );
}
