"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

import { FontGrip } from "@/components/plotters/font-grip";

/**
 * A label or title edited where it is drawn. The box is as wide as the text
 * in it (so it grows as you type, at any size), and the grip in its corner
 * drags the text bigger or smaller. A click anywhere else ends the edit.
 */
export function InlineChartText({ kind, value, bounds, fontFamily, fontSize, onChange, onFontSize, onFinish, onCancel }: {
  kind: "x" | "y" | "title";
  value: string;
  bounds: CSSProperties;
  fontFamily: string;
  fontSize: number;
  onChange: (value: string) => void;
  onFontSize: (size: number) => void;
  onFinish: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  // a press anywhere outside ends the edit; the plot's own drags cancel pointer
  // events, so the input would otherwise keep its focus through a click on the plot
  useEffect(() => {
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !boxRef.current?.contains(event.target)) onFinish();
    }
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [onFinish]);
  const name = kind === "title" ? "chart title" : `${kind}-axis label`;
  return (
    <div className={`interactiveChart__inlineText interactiveChart__inlineText--${kind}`} style={bounds} onPointerDown={(event) => event.stopPropagation()} onPointerMove={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
      <div className="interactiveChart__inlineBox" ref={boxRef}>
        <input
          ref={ref}
          aria-label={kind === "title" ? "Chart title text" : `${kind}-axis label text`}
          style={{ fontFamily, fontSize, width: `${Math.max(12, value.length + 3)}ch`, height: `${Math.round(fontSize * 1.7)}px` }}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={onFinish}
          onKeyDown={(event) => {
            if (event.key === "Enter") { event.preventDefault(); onFinish(); }
            else if (event.key === "Escape") { event.preventDefault(); onCancel(); }
            event.stopPropagation();
          }}
        />
        <FontGrip label={name} size={fontSize} rotated={kind === "y"} onSize={onFontSize} />
      </div>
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
