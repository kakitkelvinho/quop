"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Icon, PartEntryIcon, type IconName } from "@/components/builder/builder-icons";
import { PanelBar, PanelResize } from "@/components/builder/panel-frame";
import { PART_GROUPS, partMatches } from "@/components/builder/part-groups";
import type { BlockSymbol, ComponentType } from "@/components/builder/types";
import { PartThumbnailMaker, thumbnailKey, useThumbnails, type ThumbnailPart } from "@/components/builder/part-thumbnails";
import { useScenePalette } from "@/components/builder/scene-theme";
import { useBubbleDismiss } from "@/components/builder/use-bubble-dismiss";
import { usePanel } from "@/components/builder/use-panel-drag";

const VIEW_KEY = "quop-builder-parts-view";

/** how far a press on a part must travel before it is a drag out of the panel, not a click, px */
const DRAG_SLOP_PX = 6;

/** Something drawn on the table instead of placed on it: a beam, frame or cable. */
export type DrawTool = { label: string; hint: string; icon: IconName; run: () => void; disabled?: boolean };

/**
 * The one tray everything is added from, opened by the + in the top-left
 * island: what can be drawn, then every part by group with its icon and name. It stays open while placing,
 * so a run of parts can go down without reopening it.
 */
export default function PartsPanel({
  drawTools,
  placingType,
  placingSymbol,
  onPick,
  onDrop,
  onClose,
  onCancelPlace,
}: {
  drawTools: DrawTool[];
  placingType: ComponentType | null;
  placingSymbol?: BlockSymbol | null;
  onPick: (type: ComponentType, symbol?: BlockSymbol) => void;
  /** a part dragged out of the panel was let go at this point on screen */
  onDrop: (clientX: number, clientY: number) => void;
  onClose: () => void;
  onCancelPlace: () => void;
}) {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"gallery" | "list">(() => {
    try {
      return window.localStorage.getItem(VIEW_KEY) === "list" ? "list" : "gallery";
    } catch {
      return "gallery";
    }
  });
  const [viewsOpen, setViewsOpen] = useState(false);
  const viewsRef = useBubbleDismiss(viewsOpen, () => setViewsOpen(false));
  const gallery = view === "gallery";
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
    return PART_GROUPS
      .map((group) => ({ ...group, entries: group.entries.filter((entry) => !needle || partMatches(entry, needle)) }))
      .filter((group) => group.entries.length);
  }, [query]);

  const tools = drawTools.filter(({ label }) => label.toLowerCase().includes(query.trim().toLowerCase()));

  const everyPart = useMemo<ThumbnailPart[]>(
    () => PART_GROUPS.flatMap((group) => group.entries.map(({ type, symbol }) => ({ type, symbol }))),
    [],
  );

  /** A press that travels becomes a drag: the part follows the pointer and is placed where it is let go. */
  const startDrag = (event: React.PointerEvent, type: ComponentType, symbol?: BlockSymbol) => {
    if (event.button !== 0) return;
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
            const parts = groups.flatMap((group) => group.entries);
            if (event.key === "Enter" && parts.length + tools.length === 1) {
              if (parts.length) onPick(parts[0].type, parts[0].symbol);
              else if (!tools[0].disabled) tools[0].run();
            }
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
        <button type="button" className="builderHud__close" aria-label="Close parts" onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      </header>
      <div className="builderParts__list">
        {tools.length ? (
          <section className="builderParts__group builderParts__group--draw">
            <p className="builderParts__groupName">Draw</p>
            {tools.map(({ label, hint, icon, run, disabled }) => (
              <button key={label} type="button" className="builderPart" title={hint} disabled={disabled} onClick={run}>
                <span className="builderPart__icon"><Icon name={icon} /></span>
                <span className="builderPart__name">{label}</span>
              </button>
            ))}
          </section>
        ) : null}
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
                  ) : <PartEntryIcon type={type} symbol={symbol} />}
                </span>
                <span className="builderPart__name">{label}</span>
              </button>
            ))}
          </section>
        ))}
        {groups.length || tools.length ? null : (
          <p className="builderParts__empty">No match.</p>
        )}
      </div>
      {gallery ? <PartThumbnailMaker parts={everyPart} palette={palette} /> : null}
      {panel.resize ? <PanelResize {...panel.resize} /> : null}
    </aside>
  );
}
