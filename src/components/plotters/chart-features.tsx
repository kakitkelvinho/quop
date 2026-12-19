"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { SignIcon } from "@/components/sign-icon";
import { JoinDotsIcon, SearchIcon, ZoomInIcon } from "./chart-icons";
import type { ZoomMode } from "./box-zoom";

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
        className="interactiveChart__iconButton interactiveChart__searchButton"
        aria-label="Search"
        title="Search every chart feature"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-keyshortcuts="Control+K Meta+K"
        onClick={() => setOpen(true)}
      >
        <SignIcon><SearchIcon /></SignIcon>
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

export function ChartZoomMenu({ zoomOut, zoomIn, resetZoom, zoomDisabled = false, joinPoints, mode, onModeChange }: {
  zoomOut: () => void;
  zoomIn: () => void;
  resetZoom: () => void;
  zoomDisabled?: boolean;
  mode: ZoomMode;
  onModeChange: (mode: ZoomMode) => void;
  joinPoints?: { pressed: boolean; toggle: () => void };
}) {
  const id = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  function run(action: () => void) {
    action();
    menuRef.current?.hidePopover();
    buttonRef.current?.focus();
  }
  return (
    <div className="interactiveChart__quickButtons" role="group" aria-label="Quick chart tools">
      <button
        ref={buttonRef}
        type="button"
        className="interactiveChart__iconButton interactiveChart__zoomButton"
        aria-label="Zoom"
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={id}
        disabled={zoomDisabled}
      ><SignIcon><ZoomInIcon /></SignIcon><span>Zoom</span><span aria-hidden="true">▾</span></button>
      <div
        id={id}
        ref={menuRef}
        popover="auto"
        role="group"
        aria-label="Zoom options"
        className="interactiveChart__zoomMenu"
        onToggle={(event) => {
          setOpen(event.newState === "open");
          if (event.newState === "open") {
            const menu = menuRef.current;
            const rect = buttonRef.current?.getBoundingClientRect();
            if (!menu || !rect) return;
            const width = menu.offsetWidth;
            const height = menu.offsetHeight;
            menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
            const top = rect.bottom + height + 14 <= window.innerHeight ? rect.bottom + 6 : rect.top - height - 6;
            menu.style.top = `${Math.max(8, Math.min(top, window.innerHeight - height - 8))}px`;
            menu.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
          }
        }}
      >
        <button type="button" onClick={() => run(zoomIn)}>Zoom in</button>
        <button type="button" onClick={() => run(zoomOut)}>Zoom out</button>
        <button type="button" onClick={() => run(resetZoom)}>Cancel zoom</button>
        <fieldset>
          <legend>Zoom mode</legend>
          {([ ["x", "Along x"], ["y", "Along y"], ["box", "Box"] ] as const).map(([value, label]) => (
            <label key={value}>
              <input type="radio" name={`${id}-mode`} checked={mode === value} onChange={() => onModeChange(value)} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <p>Hold Ctrl to switch between x and y. Escape cancels a drag.</p>
      </div>
      {joinPoints ? (
        <button type="button" className="interactiveChart__iconButton" aria-label="Join points" title="Join points" aria-pressed={joinPoints.pressed} onClick={joinPoints.toggle}><SignIcon><JoinDotsIcon /></SignIcon></button>
      ) : null}
    </div>
  );
}
