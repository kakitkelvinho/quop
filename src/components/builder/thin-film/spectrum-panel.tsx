"use client";

import { useEffect, useMemo } from "react";

import { Icon } from "@/components/builder/builder-icons";

import { compute, type Row } from "./model";
import { SpectrumPlot } from "./spectrum-plot";

/** R(λ) and T(λ) of the stack in a drawer docked along the bottom, above the status bar. */
export function SpectrumPanel({ rows, filmMaterial, onClose }: { rows: Row[]; filmMaterial: string; onClose: () => void }) {
  const result = useMemo(() => compute({ rows, filmMaterial }), [rows, filmMaterial]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <aside className="builderIsland thinFilmDrawer" aria-label="Spectrum">
      <div className="thinFilmDrawer__bar">
        <strong>Spectrum</strong>
        <button type="button" className="builderIconBtn" aria-label="Close (Esc)" title="Close (Esc)" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </div>
      {result.ok ? <SpectrumPlot points={result.points} measured={null} /> : <p className="thinFilmWindow__note" role="alert">{result.error}</p>}
    </aside>
  );
}
