"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { SignIcon } from "@/components/sign-icon";
import { JoinDotsIcon, ResetZoomIcon, ZoomInIcon, ZoomOutIcon } from "./chart-icons";

export type ChartFeature = {
  label: string;
  description: string;
  icon: ReactNode;
  active?: boolean;
  disabled?: boolean;
  run: () => void;
};

// ⌘K is one key for the whole page, and a page can hold two charts (the FITS
// viewer's slice). It opens the one the pointer or focus was last in, else
// the first on the page.
const mounted: symbol[] = [];
let lastTouched: symbol | null = null;

// the key's name, read in the browser; the server's page says Ctrl K
const subscribeNever = () => () => {};
const shortcutName = () => (/mac|iphone|ipad/i.test(navigator.platform) ? "⌘K" : "Ctrl K");

/** What marks a chart's whole figure, toolbar included, for "last touched". */
const CHART_ROOT = ".interactiveChart, .fitsImageFrame";

/**
 * The toolbar's Features button and the search box it opens, in the look of
 * the Tabletop's (its `builderSpotlight` styles): ⌘K or Ctrl K anywhere on
 * the page, or a click. Type to narrow the list, ↑↓ to choose, Enter or a
 * click to run, Esc or a click outside to close. The whole list shows until
 * something is typed, since it is the chart's index of what it can do.
 */
export function ChartFeatures({ features }: { features: ChartFeature[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [me] = useState(() => Symbol("chart"));
  const shortcut = useSyncExternalStore(subscribeNever, shortcutName, () => "Ctrl K");

  useEffect(() => {
    if (open) dialogRef.current?.showModal();
    else dialogRef.current?.close();
  }, [open]);

  useEffect(() => {
    mounted.push(me);
    const root = buttonRef.current?.closest(CHART_ROOT);
    const touch = () => {
      lastTouched = me;
    };
    root?.addEventListener("pointerenter", touch);
    root?.addEventListener("focusin", touch);

    const onKey = (event: KeyboardEvent) => {
      const commandK = (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k";
      if (!commandK || (lastTouched ?? mounted[0]) !== me) return;
      event.preventDefault();
      setOpen((current) => !current);
    };
    window.addEventListener("keydown", onKey);

    return () => {
      window.removeEventListener("keydown", onKey);
      root?.removeEventListener("pointerenter", touch);
      root?.removeEventListener("focusin", touch);
      mounted.splice(mounted.indexOf(me), 1);
      if (lastTouched === me) lastTouched = null;
    };
  }, [me]);

  function close() {
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="interactiveChart__featuresButton interactiveChart__searchButton"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => setOpen(true)}
      >
        Search
        <kbd aria-hidden="true" className="interactiveChart__featuresKey">{shortcut}</kbd>
      </button>
      <dialog
        ref={dialogRef}
        className="builderSpotlight"
        aria-label="Chart features"
        onClose={() => setOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) close(); }}
      >
        {open ? <FeatureList features={features} onSelect={(feature) => { close(); feature.run(); }} /> : null}
      </dialog>
    </>
  );
}

function FeatureList({ features, onSelect }: { features: ChartFeature[]; onSelect: (feature: ChartFeature) => void }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const id = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const found = features.filter((feature) => words.every((word) => `${feature.label} ${feature.description}`.toLowerCase().includes(word)));
  const active = Math.min(index, Math.max(0, found.length - 1));
  useEffect(() => {
    listRef.current?.querySelector("[data-active]")?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <div className="builderSpotlight__body">
      <div className="builderSpotlight__field">
        <input
          autoFocus
          className="builderSpotlight__input"
          type="search"
          placeholder="Search chart features"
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
      </div>
      <ul ref={listRef} id={id} role="listbox" aria-label="Chart feature results" className="builderSpotlight__results">
        {found.map((feature, i) => (
          <li
            key={feature.label}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === active}
            aria-disabled={feature.disabled}
            data-active={i === active || undefined}
          >
            <button
              type="button"
              className="builderSpotlight__result chartFeatures__result"
              aria-pressed={feature.active}
              disabled={feature.disabled}
              tabIndex={-1}
              onClick={() => onSelect(feature)}
              onMouseMove={() => setIndex(i)}
            >
              <span className="chartFeatures__title">
                <SignIcon>{feature.icon}</SignIcon>
                <span className="builderSpotlight__title">{feature.label}</span>
                {feature.active ? <span aria-hidden="true">✓</span> : null}
              </span>
              <span className="builderSpotlight__where">{feature.description}</span>
            </button>
          </li>
        ))}
        {!found.length ? <li className="builderSpotlight__none">No matching features.</li> : null}
      </ul>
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
      <button type="button" className="interactiveChart__iconButton" aria-label="Zoom in" title="Zoom in" disabled={zoomDisabled} onClick={zoomIn}><SignIcon><ZoomInIcon /></SignIcon></button>
      <button type="button" className="interactiveChart__iconButton" aria-label="Zoom out" title="Zoom out" disabled={zoomDisabled} onClick={zoomOut}><SignIcon><ZoomOutIcon /></SignIcon></button>
      <button type="button" className="interactiveChart__iconButton" aria-label="Reset zoom" title="Reset zoom" disabled={zoomDisabled} onClick={resetZoom}><SignIcon><ResetZoomIcon /></SignIcon></button>
      {joinPoints ? (
        <button type="button" className="interactiveChart__iconButton" aria-label="Join points" title="Join points" aria-pressed={joinPoints.pressed} onClick={joinPoints.toggle}><SignIcon><JoinDotsIcon /></SignIcon></button>
      ) : null}
    </div>
  );
}
