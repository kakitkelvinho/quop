"use client";

import { useEffect, useRef, useState } from "react";
import { MAX_SCALE_EXPONENT, MIN_SCALE_EXPONENT, SCALE_PRESETS, scalePreview } from "./axis-scaling";

export function AxisScaleEditor({ axis, exponent, automatic, sample, onChange, onClose }: {
  axis: "x" | "y";
  exponent: number;
  automatic: boolean;
  sample: number;
  onChange: (exponent: number | null) => void;
  onClose: () => void;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(String(exponent));
  const preview = scalePreview(sample, exponent);
  // where the user has dragged it to, from where it opens
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; from: { x: number; y: number } } | null>(null);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      // the tick text's grip belongs to this edit: pressing it keeps the editor open
      if (event.target instanceof Element && event.target.closest("[data-font-grip]")) return;
      if (event.target instanceof Node && !editorRef.current?.contains(event.target)) onClose();
    }
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [onClose]);

  function choose(next: number | null) {
    onChange(next);
    if (next !== null) setDraft(String(next));
  }

  return (
    <div
      ref={editorRef}
      role="dialog"
      aria-label={`${axis}-axis scale`}
      className={`interactiveChart__scaleEditor interactiveChart__scaleEditor--${axis}`}
      style={{ translate: `${offset.x}px ${offset.y}px` }}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerMove={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key === "Escape") { event.stopPropagation(); onClose(); }
      }}
    >
      <div
        className="interactiveChart__scaleHeading"
        title="Drag to move"
        onPointerDown={(event) => {
          if (event.target instanceof Element && event.target.closest("button")) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = { x: event.clientX, y: event.clientY, from: offset };
        }}
        onPointerMove={(event) => {
          const start = dragRef.current;
          if (start) setOffset({ x: start.from.x + event.clientX - start.x, y: start.from.y + event.clientY - start.y });
        }}
        onPointerUp={(event) => {
          dragRef.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
        }}
      >
        <strong>{axis}-axis scale</strong>
        <button type="button" aria-label="Close axis scale editor" onClick={onClose}>×</button>
      </div>
      <div className="interactiveChart__scalePresets">
        <button type="button" aria-pressed={automatic} onClick={() => choose(null)}>Auto</button>
        {SCALE_PRESETS.map((value) => (
          <button key={value} type="button" aria-label={`Use exponent ${value}`} aria-pressed={!automatic && exponent === value} onClick={() => choose(value)}>
            10<sup>{value === 0 ? "0" : String(value).replace("-", "−")}</sup>
          </button>
        ))}
      </div>
      <label className="interactiveChart__scaleField">
        <span>×10<sup>n</sup></span>
        <input
          ref={inputRef}
          aria-label={`${axis}-axis scale exponent`}
          type="number"
          min={MIN_SCALE_EXPONENT}
          max={MAX_SCALE_EXPONENT}
          step="1"
          value={automatic ? exponent : draft}
          onChange={(event) => {
            const value = event.target.value;
            setDraft(value);
            const numeric = Number(value);
            if (value.trim() && Number.isInteger(numeric) && numeric >= MIN_SCALE_EXPONENT && numeric <= MAX_SCALE_EXPONENT) onChange(numeric);
            else if (automatic) onChange(exponent);
          }}
          onBlur={() => setDraft(String(exponent))}
        />
        <span>{automatic ? "Automatic" : "Exponent"}</span>
      </label>
      <output aria-label={`${axis}-axis scale preview`} className="interactiveChart__scalePreview">
        {preview.original} → <strong>{preview.scaled} ×10<sup>{String(exponent).replace("-", "−")}</sup></strong>
      </output>
      <p>Tick values use this scale. Drag the ticks to pan.</p>
    </div>
  );
}
