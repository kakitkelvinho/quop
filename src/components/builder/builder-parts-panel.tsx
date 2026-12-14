"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Icon, PartIcon } from "@/components/builder/builder-icons";
import { PanelBar, PanelResize } from "@/components/builder/panel-frame";
import {
  PART_CATEGORIES,
  COMPONENT_SPECS,
  BLOCK_SYMBOLS,
  BLOCK_SYMBOL_LABELS,
  type BlockSymbol,
  type ComponentType,
} from "@/components/builder/types";
import { PartThumbnailMaker, thumbnailKey, useThumbnails, type ThumbnailPart } from "@/components/builder/part-thumbnails";
import { useScenePalette } from "@/components/builder/scene-theme";
import { useBubbleDismiss } from "@/components/builder/use-bubble-dismiss";
import { usePanel } from "@/components/builder/use-panel-drag";

/** Name, tag and aliases. */
function matches(type: ComponentType, query: string): boolean {
  const spec = COMPONENT_SPECS[type];
  return [spec.label, spec.tag, ...(spec.aliases ?? [])].some((text) => text.toLowerCase().includes(query));
}

const VIEW_KEY = "quop-builder-parts-view";

/** how far a press on a part must travel before it is a drag out of the panel, not a click, px */
const DRAG_SLOP_PX = 6;

/**
 * The parts panel: opened from the + in the top-left island, it lists every
 * part by group with its icon and name. It stays open while placing,
 * so a run of parts can go down without reopening it.
 */
export default function PartsPanel({
  placingType,
  placingSymbol,
  onPick,
  onDrop,
  onClose,
  onCancelPlace,
}: {
  placingType: ComponentType | null;
  placingSymbol?: BlockSymbol | null;
  onPick: (type: ComponentType, symbol?: BlockSymbol) => void;
  /** a part dragged out of the panel was let go at this point on screen */
  onDrop: (clientX: number, clientY: number) => void;
  onClose: () => void;
  onCancelPlace: () => void;
}) {
  const [query, setQuery] = useState("");
  // A touch screen keeps the plain list: it places a part at once, with no hover or drag to preview.
  const [mouse] = useState(() => !window.matchMedia("(pointer: coarse)").matches);
  const [view, setView] = useState<"gallery" | "list">(() => {
    try {
      return window.localStorage.getItem(VIEW_KEY) === "list" ? "list" : "gallery";
    } catch {
      return "gallery";
    }
  });
  const [viewsOpen, setViewsOpen] = useState(false);
  const viewsRef = useBubbleDismiss(viewsOpen, () => setViewsOpen(false));
  const gallery = mouse && view === "gallery";
  const chooseView = (next: "gallery" | "list") => {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // the choice just isn't remembered
    }
  };
  const palette = useScenePalette();
  const thumbnail = useThumbnails();
  const dropRef = useRef(onDrop);
  useEffect(() => {
    dropRef.current = onDrop;
  }, [onDrop]);
  const dragged = useRef(false);
  const panel = usePanel("parts", { keepHeight: true, opensRestored: true });
  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const standard = PART_CATEGORIES.map((group) => ({
      ...group,
      entries: group.types.filter((type) => !needle || matches(type, needle)).map((type) => ({ type, label: COMPONENT_SPECS[type].label, symbol: undefined as BlockSymbol | undefined })),
    }));
    const electronics = { name: "Electronics", entries: BLOCK_SYMBOLS.filter((symbol) => !needle || `${BLOCK_SYMBOL_LABELS[symbol]} ${symbol}`.toLowerCase().includes(needle)).map((symbol) => ({ type: "block" as ComponentType, label: BLOCK_SYMBOL_LABELS[symbol], symbol })) };
    return [...standard.slice(0, -1), electronics, ...standard.slice(-1)].filter((group) => group.entries.length);
  }, [query]);

  const everyPart = useMemo<ThumbnailPart[]>(
    () => [
      ...PART_CATEGORIES.flatMap((group) => group.types.map((type) => ({ type }))),
      ...BLOCK_SYMBOLS.map((symbol) => ({ type: "block" as ComponentType, symbol })),
    ],
    [],
  );

  /** A press that travels becomes a drag: the part follows the pointer and is placed where it is let go. */
  const startDrag = (event: React.PointerEvent, type: ComponentType, symbol?: BlockSymbol) => {
    if (!mouse || event.button !== 0) return;
    const [startX, startY] = [event.clientX, event.clientY];
    let moved = false;
    const move = (at: PointerEvent) => {
      if (moved || Math.hypot(at.clientX - startX, at.clientY - startY) < DRAG_SLOP_PX) return;
      moved = true;
      onPick(type, symbol);
    };
    const end = (at: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      if (!moved) return;
      // the click that follows this release is not a pick
      dragged.current = true;
      setTimeout(() => { dragged.current = false; }, 0);
      dropRef.current(at.clientX, at.clientY);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  return (
    <aside
      {...panel.frame}
      className={`builderIsland builderParts${gallery ? " builderParts--gallery" : ""}${panel.className}`}
      aria-label="Parts"
    >
      {panel.moves ? <PanelBar title="Parts" {...panel.bar} /> : null}
      <header className="builderParts__head">
        <input
          className="builderParts__search"
          type="search"
          placeholder="Search"
          aria-label="Find a part"
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            // Enter picks the only match, so "trap ⏎" is enough
            const only = groups.length === 1 && groups[0].entries.length === 1;
            if (event.key === "Enter" && only) onPick(groups[0].entries[0].type, groups[0].entries[0].symbol);
            // The builder's own keys skip text fields. Cancel Place before
            // closing Parts, even when the kind was picked from a search.
            if (event.key === "Escape") {
              if (placingType) {
                setQuery("");
                onCancelPlace();
              } else if (query) setQuery("");
              else onClose();
            }
          }}
        />
        <button type="button" className="builderHud__close" aria-label="Close parts" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </header>
      {mouse ? (
        <div className="builderParts__views" ref={viewsRef}>
          <button
            type="button"
            className="builderParts__viewButton"
            aria-label="Parts view"
            aria-haspopup="menu"
            aria-expanded={viewsOpen}
            onClick={() => setViewsOpen((open) => !open)}
          >
            <Icon name={view === "gallery" ? "viewGallery" : "viewList"} size={16} />
            <Icon name="chevron" size={12} />
          </button>
          {viewsOpen ? (
            <div className="builderParts__viewMenu" role="menu" aria-label="Parts view">
              {(["gallery", "list"] as const).map((name) => (
                <button
                  key={name}
                  type="button"
                  role="menuitemradio"
                  aria-checked={view === name}
                  className={`builderParts__viewItem${view === name ? " is-on" : ""}`}
                  onClick={() => {
                    chooseView(name);
                    setViewsOpen(false);
                  }}
                >
                  <Icon name={name === "gallery" ? "viewGallery" : "viewList"} size={16} />
                  {name === "gallery" ? "Gallery" : "List"}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="builderParts__list">
        {groups.map((group) => (
          <section key={group.name} className="builderParts__group">
            <p className="builderParts__groupName">{group.name}</p>
            {group.entries.map(({ type, label, symbol }) => (
              <button
                key={symbol ?? type}
                type="button"
                className={`builderPart${placingType === type && placingSymbol === (symbol ?? null) ? " is-active" : ""}`}
                aria-pressed={placingType === type && placingSymbol === (symbol ?? null)}
                onPointerDown={(event) => startDrag(event, type, symbol)}
                onClick={() => {
                  if (!dragged.current) onPick(type, symbol);
                }}
              >
                <span className="builderPart__icon">
                  {gallery && thumbnail(thumbnailKey(palette, { type, symbol })) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a data URL made just now, not a file to optimise
                    <img src={thumbnail(thumbnailKey(palette, { type, symbol }))} alt="" draggable={false} />
                  ) : symbol ? <span aria-hidden="true">{symbol === "mixer" ? "×" : symbol === "phase-shifter" ? "φ" : symbol === "sum" ? "Σ" : symbol === "rf-source" ? "~" : symbol === "amplifier" ? "▷" : symbol === "scope" ? "▣" : symbol === "pid" ? "PID" : symbol === "driver" ? "DRV" : symbol === "splitter" ? "T" : symbol === "bias-tee" ? "⊥" : "≈"}</span> : <PartIcon type={type} />}
                </span>
                <span className="builderPart__name">{label}</span>
              </button>
            ))}
          </section>
        ))}
        {groups.length ? null : (
          <p className="builderParts__empty">No match.</p>
        )}
      </div>
      {gallery ? <PartThumbnailMaker parts={everyPart} palette={palette} /> : null}
      {panel.resize ? <PanelResize {...panel.resize} /> : null}
    </aside>
  );
}
