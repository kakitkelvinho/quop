"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { SignIcon } from "@/components/sign-icon";
import { CustomizeIcon, JoinDotsIcon, ResetZoomIcon, ZoomInIcon, ZoomOutIcon } from "./chart-icons";

export type ChartFeature = {
  label: string;
  description: string;
  icon: ReactNode;
  active?: boolean;
  disabled?: boolean;
  run: () => void;
};

export function ChartFeatures({ features }: { features: ChartFeature[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) {
      dialogRef.current?.showModal();
      dialogRef.current?.querySelector<HTMLInputElement>("input")?.focus();
    }
    else dialogRef.current?.close();
  }, [open]);
  function close() {
    dialogRef.current?.close();
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  }
  return (
    <>
      <button ref={buttonRef} type="button" className="interactiveChart__featuresButton" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <SignIcon><CustomizeIcon /></SignIcon> Features
      </button>
      <dialog ref={dialogRef} className="chartFeatures" aria-label="Chart features" onClose={() => setOpen(false)} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
        {open ? <FeatureList features={features} onSelect={(feature) => { close(); feature.run(); }} onClose={close} /> : null}
      </dialog>
    </>
  );
}

function FeatureList({ features, onSelect, onClose }: { features: ChartFeature[]; onSelect: (feature: ChartFeature) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const id = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const found = features.filter((feature) => query.toLowerCase().trim().split(/\s+/).every((word) => `${feature.label} ${feature.description}`.toLowerCase().includes(word)));
  const active = Math.min(index, Math.max(0, found.length - 1));
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div className="chartFeatures__body">
      <div className="chartFeatures__heading"><strong>Chart features</strong><button type="button" aria-label="Close chart features" onClick={onClose}>×</button></div>
      <input
        autoFocus
        type="search"
        placeholder="Search features…"
        aria-label="Search chart features"
        role="combobox"
        aria-expanded={found.length > 0}
        aria-controls={id}
        aria-activedescendant={found.length ? `${id}-${active}` : undefined}
        value={query}
        onChange={(event) => { setQuery(event.target.value); setIndex(0); }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") { event.preventDefault(); setIndex(Math.min(active + 1, found.length - 1)); }
          else if (event.key === "ArrowUp") { event.preventDefault(); setIndex(Math.max(0, active - 1)); }
          else if (event.key === "Enter" && found[active] && !found[active].disabled) { event.preventDefault(); onSelect(found[active]); }
        }}
      />
      <div ref={listRef} id={id} role="listbox" aria-label="Chart feature results" className="chartFeatures__results">
        {found.map((feature, i) => (
          <div key={feature.label} id={`${id}-${i}`} role="option" aria-selected={i === active} aria-disabled={feature.disabled}>
            <button type="button" aria-pressed={feature.active} disabled={feature.disabled} onClick={() => onSelect(feature)} onMouseMove={() => setIndex(i)}>
              <SignIcon>{feature.icon}</SignIcon>
              <span><strong>{feature.label}</strong><small>{feature.description}</small></span>
              {feature.active ? <span aria-hidden="true">✓</span> : null}
            </button>
          </div>
        ))}
        {!found.length ? <p>No matching features.</p> : null}
      </div>
    </div>
  );
}

/**
 * One-click zoom, and Join points on a line chart, beside Features: scope
 * software keeps these a click away. Each runs its menu entry's handler under
 * the same name, so the two never disagree.
 */
export function QuickChartButtons({ zoomOut, zoomIn, resetZoom, zoomDisabled = false, joinPoints }: {
  zoomOut: () => void;
  zoomIn: () => void;
  resetZoom: () => void;
  zoomDisabled?: boolean;
  joinPoints?: { pressed: boolean; toggle: () => void };
}) {
  return (
    <div className="interactiveChart__quickButtons" role="group" aria-label="Quick chart tools">
      <button type="button" className="interactiveChart__iconButton" aria-label="Zoom out" title="Zoom out" disabled={zoomDisabled} onClick={zoomOut}><SignIcon><ZoomOutIcon /></SignIcon></button>
      <button type="button" className="interactiveChart__iconButton" aria-label="Zoom in" title="Zoom in" disabled={zoomDisabled} onClick={zoomIn}><SignIcon><ZoomInIcon /></SignIcon></button>
      <button type="button" className="interactiveChart__iconButton" aria-label="Reset zoom" title="Reset zoom" disabled={zoomDisabled} onClick={resetZoom}><SignIcon><ResetZoomIcon /></SignIcon></button>
      {joinPoints ? (
        <button type="button" className="interactiveChart__iconButton" aria-label="Join points" title="Join points" aria-pressed={joinPoints.pressed} onClick={joinPoints.toggle}><SignIcon><JoinDotsIcon /></SignIcon></button>
      ) : null}
    </div>
  );
}
