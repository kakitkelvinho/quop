"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { AxisGizmo } from "@/components/builder/axis-gizmo";
import { Icon } from "@/components/builder/builder-icons";
import { CornerFan, type CornerFanItem } from "@/components/builder/corner-fan";
import { useScenePalette } from "@/components/builder/scene-theme";
import { HelpTip } from "./help-tip";
import { ThemeMenu } from "@/components/builder/status-pickers";
import { keepPanelsInside } from "@/components/builder/panel-store";
import { PANEL_LAYER_CLASS, usePanelsMove, useRememberedPanels } from "@/components/builder/use-panel-drag";
import { getMode, setMode } from "@/components/mode-toggle";

import type { ViewId } from "./chip-scene";
import { ChipScene } from "./chip-scene-loader";
import { microcavity, type Row } from "./model";
import { toSlices } from "./slices";
import { SliceWindow } from "./slice-window";
import { SpectrumPanel } from "./spectrum-panel";

// layer-editor.tsx, spectrum-plot.tsx and measured.ts are parked, not deleted: this page
// shows only the film, and its slice window edits the layers.

const FILM = "MeLPPP";
const VIEW_ICON = { iso: "iso", face: "fit", edge: "top" } as const;

export function ThinFilmBuilder() {
  const [view, setView] = useState<ViewId>("iso");
  const [rows, setRows] = useState<Row[]>(() => microcavity().rows);
  const [open, setOpen] = useState(false);
  const [spectrumOpen, setSpectrumOpen] = useState(false);
  const palette = useScenePalette();
  const router = useRouter();
  const slices = useMemo(() => toSlices(rows, FILM), [rows]);
  const panelsMove = usePanelsMove();
  useRememberedPanels();
  // when the workspace shrinks, a moved panel slides back in so its bar can be grabbed
  const panelLayer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const layer = panelLayer.current;
    if (!panelsMove || !layer) return;
    const observer = new ResizeObserver(() => keepPanelsInside({ width: layer.clientWidth, height: layer.clientHeight }));
    observer.observe(layer);
    return () => observer.disconnect();
  }, [panelsMove]);


  const cameraItems: CornerFanItem[] = [
    { id: "iso", label: "3/4", hint: "Three-quarter view", icon: "iso", on: view === "iso", run: () => setView("iso") },
    { id: "face", label: "Face", hint: "Looking along the beam", icon: "fit", on: view === "face", run: () => setView("face") },
    { id: "edge", label: "Edge", hint: "Side-on, layers readable", icon: "top", on: view === "edge", run: () => setView("edge") },
  ];

  return (
    <section className="builderPage">
      <h1 className="sr-only">Thin film</h1>
      <div
        className={`builderWorkspace thinFilmWorkspace${spectrumOpen ? " has-drawer" : ""}`}
        style={{ background: `radial-gradient(circle at 50% 45%, ${palette.backdrop[0]}, ${palette.backdrop[1]} 58%, ${palette.backdrop[2]})` }}
      >
        <ChipScene
          view={view}
          drawerOpen={spectrumOpen}
          slices={slices}
          selected={open}
          onSelect={() => setOpen(true)}
          onDeselect={() => setOpen(false)}
        />
        <div ref={panelLayer} className={`${PANEL_LAYER_CLASS}${panelsMove ? " is-on" : ""}`}>
          {open ? <SliceWindow rows={rows} filmMaterial={FILM} onChange={setRows} onReset={() => setRows(microcavity().rows)} onClose={() => setOpen(false)} /> : null}
        </div>
        {spectrumOpen ? <SpectrumPanel rows={rows} filmMaterial={FILM} onClose={() => setSpectrumOpen(false)} /> : null}
        <div className="builderIsland thinFilmWorkspace__back">
          <Link
            className="builderIconBtn"
            href="/"
            aria-label="Back"
            title="Back"
            onClick={(event) => {
              // arriving from another page of the site (the Tabletop), back means that page, as the browser's does
              if (!document.referrer.startsWith(window.location.origin) || window.history.length < 2) return;
              event.preventDefault();
              router.back();
            }}
          >
            <Icon name="back" />
          </Link>
        </div>
        <div className="builderIsland thinFilmWorkspace__material">
          <button
            type="button"
            className="builderIconBtn"
            aria-label="Material inspector"
            aria-pressed={open}
            title="Material inspector"
            onClick={() => setOpen((on) => !on)}
          >
            <Icon name="groups" />
          </button>
        </div>
        <div className="builderIsland thinFilmWorkspace__help">
          <HelpTip />
        </div>
        <div className="builderIsland builderRail" role="toolbar" aria-label="Panels">
          <button
            type="button"
            className={`builderIconBtn builderRail__slot${spectrumOpen ? " is-shown" : ""}`}
            aria-label="Spectrum"
            aria-pressed={spectrumOpen}
            title="Spectrum"
            onClick={() => setSpectrumOpen((on) => !on)}
          >
            <Icon name="spectrum" />
          </button>
        </div>
        <div className="builderHud__viewRow">
          <AxisGizmo />
          <div className="builderIsland builderHud__view">
            <CornerFan corner="br" label="Camera" title={`Camera: ${view}`} items={cameraItems}>
              <Icon name={VIEW_ICON[view]} />
            </CornerFan>
          </div>
        </div>
        <div className="builderStatusBar" role="toolbar" aria-label="Thin film status">
          <div className="builderStatusBar__mode">
            <strong>View</strong>
            <span className="builderStatusBar__hints">
              <span><kbd>Drag</kbd> orbit</span>
              <span><kbd>Right-drag</kbd> pan</span>
              <span><kbd>Scroll</kbd> zoom</span>
            </span>
          </div>
          <span className="builderStatusBar__message" role="status">{open ? "" : "Click the sample to edit its layers"}</span>
          <button type="button" className="builderIconBtn builderMode" aria-label="Day / night" title="Day / night" onClick={() => setMode(getMode() === "dark" ? "light" : "dark")}>
            <Icon name="theme" />
          </button>
          <ThemeMenu />
        </div>
      </div>
    </section>
  );
}
