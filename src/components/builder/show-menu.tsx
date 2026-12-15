"use client";

// The Show menu and the status strip that echoes it.

import { type RefObject, Fragment, useRef, useEffect, useCallback } from "react";
import { type IconName, Icon } from "@/components/builder/builder-icons";
import { type ShowBox, ShowBoxes } from "@/components/builder/show-boxes";
import { useBubbleDismiss } from "@/components/builder/use-bubble-dismiss";
import { BEAM_SIZE_RANGE } from "@/components/builder/beam-drawing";
import { type Lighting, BRIGHTNESS_RANGE } from "@/components/builder/scene-theme";
import { formatSignificant } from "@/components/calculators/format-quantity";
import { LABEL_SCALE_RANGE } from "@/components/builder/types";

/** Show's order, in its row and in the strip: what's on the table, a wider gap, how it's drawn. */
const SHOW_ORDER = ["grid", "labels", "posts", "monitors", "directions", "polarization", "distances", "shadows", "light-graphics"];
const SHOW_BREAK = 7;

/**
 * What Show has on, at a glance: a faint row of small icons under the search
 * field, in the weight of the old controls hint. An icon is full ink while its
 * thing is on, grey and slashed while off. The whole strip is one button, and
 * Show's only trigger; it steps aside while Show is open.
 */
function ShowStatusRow({
  ref,
  items,
  breakAfter,
  open,
  onClick,
}: {
  ref: RefObject<HTMLButtonElement | null>;
  items: { id: string; label: string; icon: IconName; on: boolean }[];
  /** a hairline after this many icons, where Show's row has its wider gap */
  breakAfter?: number;
  open: boolean;
  onClick: () => void;
}) {
  const summary = items.map((item) => `${item.label} ${item.on ? "on" : "off"}`).join(" · ");
  return (
    <button
      ref={ref}
      type="button"
      className={`builderShowStatus${open ? " is-open" : ""}`}
      aria-label={`Show: ${summary}`}
      aria-expanded={open}
      title={`${summary}\nClick to change`}
      data-guide="show"
      onClick={onClick}
    >
      {items.map((item, i) => (
        <Fragment key={item.id}>
          {breakAfter === i ? <span className="builderShowStatus__sep" aria-hidden="true" /> : null}
          <span className={`builderShowStatus__icon${item.on ? " is-on" : ""}`}>
            <Icon name={item.icon} size={13} off={!item.on} />
          </span>
        </Fragment>
      ))}
    </button>
  );
}

/**
 * Show: the status strip, and the row of boxes that fans out under the search
 * field from it, one for each thing drawn on the table besides the setup and
 * for how it is drawn: grid, labels, posts, monitors, light directions,
 * polarization marks, beam lengths, then lighting,
 * shadows and simple graphics. While labels are on, their size slider shows
 * under Labels; it is saved with the setup, and a drag previews as it moves
 * and is one undo step (its first change takes the snapshot). Lighting pops
 * the brightness slider, which is neither saved nor undone. `open` is held by
 * the HUD, so a mode starting can close it.
 */
export function ShowMenu({
  posts,
  monitors,
  onToggleMonitors,
  directions,
  onToggleDirections,
  polarization,
  onTogglePolarization,
  grid,
  labels,
  distances,
  onTogglePosts,
  onToggleGrid,
  onToggleLabels,
  onToggleDistances,
  scale,
  onBegin,
  onChange,
  lighting,
  onLightingChange,
  lightGraphics,
  onToggleQuality,
  beamSize,
  open,
  setOpen,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  posts: boolean;
  monitors: boolean;
  onToggleMonitors: () => void;
  directions: boolean;
  onToggleDirections: () => void;
  polarization: boolean;
  onTogglePolarization: () => void;
  grid: boolean;
  labels: boolean;
  distances: boolean;
  onTogglePosts: () => void;
  onToggleGrid: () => void;
  onToggleLabels: () => void;
  onToggleDistances: () => void;
  scale: number;
  onBegin: () => void;
  onChange: (scale: number) => void;
  lighting: Lighting;
  onLightingChange: (patch: Partial<Lighting>) => void;
  lightGraphics: boolean;
  onToggleQuality: () => void;
  /** Beam drawing v2's Beam size, shown only while v2 is on */
  beamSize?: { value: number; onChange: (size: number) => void };
}) {
  const stripRef = useRef<HTMLButtonElement>(null);
  // the strip is hidden while the row is open, so focus can only go back to it once it shows again
  const refocus = useRef(false);
  useEffect(() => {
    if (open || !refocus.current) return;
    refocus.current = false;
    stripRef.current?.focus();
  }, [open]);
  const closeAndRefocus = useCallback(() => {
    refocus.current = true;
    setOpen(false);
  }, [setOpen]);
  const dismiss = useBubbleDismiss(open, useCallback(() => setOpen(false), [setOpen]));
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeAndRefocus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeAndRefocus]);
  const toggles: Record<string, ShowBox> = {
    grid: { id: "grid", label: "Grid", description: "The grid holes on the table", icon: "grid", on: grid, onToggle: onToggleGrid },
    labels: {
      id: "labels",
      label: "Labels",
      description: "Part names on the table, and their size",
      icon: "labels",
      on: labels,
      onToggle: onToggleLabels,
      slider: { label: "Label size", range: LABEL_SCALE_RANGE, value: scale, onBegin, onChange },
    },
    posts: { id: "posts", label: "Posts", description: "Posts under the parts", icon: "posts", on: posts, onToggle: onTogglePosts },
    monitors: { id: "monitors", label: "Monitors", description: "Monitors on the table and in a PNG", icon: "monitor", on: monitors, onToggle: onToggleMonitors },
    directions: {
      id: "directions",
      label: "Directions",
      description: "Arrows on all light; off, only on the selected light",
      icon: "direction",
      on: directions,
      onToggle: onToggleDirections,
    },
    polarization: {
      id: "polarization",
      label: "Polarization",
      description: "Polarization marks on all light; off, only on the selected light",
      icon: "polarization",
      on: polarization,
      onToggle: onTogglePolarization,
    },
    distances: {
      id: "distances",
      label: "Lengths",
      description: "Distances between Components reached by light",
      icon: "ruler",
      on: distances,
      onToggle: onToggleDistances,
    },
    shadows: {
      id: "shadows",
      label: "Shadows",
      description: "Shadows cast by the key light",
      icon: "shadow",
      on: lighting.shadows,
      onToggle: () => onLightingChange({ shadows: !lighting.shadows }),
    },
    "light-graphics": {
      id: "light-graphics",
      label: "Simple",
      description: "Simpler drawing, for a slow computer",
      icon: "gauge",
      on: lightGraphics,
      onToggle: onToggleQuality,
    },
  };
  const lightingBox: ShowBox = {
    id: "lighting",
    label: "Lighting",
    description: "Brightness of the light",
    icon: "light",
    slider: {
      label: "Brightness",
      range: BRIGHTNESS_RANGE,
      value: lighting.brightness,
      onChange: (brightness) => onLightingChange({ brightness }),
    },
  };
  // the slider runs on ln(size), so each step is the same ratio, ×1 to ×20
  const beamSizeBox: ShowBox | null = beamSize ? {
    id: "beam-size",
    label: "Beam size",
    description: "How many times its real size traced light is drawn",
    icon: "beams",
    slider: {
      label: "Beam size",
      range: [Math.log(BEAM_SIZE_RANGE[0]), Math.log(BEAM_SIZE_RANGE[1])],
      // 100 steps from end to end, so both ends are on the grid
      step: (Math.log(BEAM_SIZE_RANGE[1]) - Math.log(BEAM_SIZE_RANGE[0])) / 100,
      value: Math.log(beamSize.value),
      onBegin,
      onChange: (logSize) => beamSize.onChange(Math.round(Math.exp(logSize) * 10) / 10),
      display: (logSize) => `×${formatSignificant(Math.exp(logSize), 2)}`,
    },
  } : null;
  const items = [
    ...SHOW_ORDER.slice(0, SHOW_BREAK).map((id) => toggles[id]),
    lightingBox,
    ...SHOW_ORDER.slice(SHOW_BREAK).map((id) => toggles[id]),
    ...beamSizeBox ? [beamSizeBox] : [],
  ];

  return (
    <div className="builderShow" ref={dismiss}>
      <ShowStatusRow
        ref={stripRef}
        open={open}
        onClick={() => setOpen(!open)}
        breakAfter={SHOW_BREAK}
        items={[
          { id: "grid", label: "Grid holes", icon: "grid", on: grid },
          { id: "labels", label: "Labels", icon: "labels", on: labels },
          { id: "posts", label: "Posts", icon: "posts", on: posts },
          { id: "monitors", label: "Monitors", icon: "monitor", on: monitors },
          { id: "directions", label: "Light directions", icon: "direction", on: directions },
          { id: "polarization", label: "Polarization marks", icon: "polarization", on: polarization },
          { id: "distances", label: "Distances between Components", icon: "ruler", on: distances },
          { id: "shadows", label: "Shadows", icon: "shadow", on: lighting.shadows },
          { id: "light-graphics", label: "Light graphics", icon: "gauge", on: lightGraphics },
        ]}
      />
      {open ? <ShowBoxes items={items} breakAfter={SHOW_BREAK} onClose={closeAndRefocus} /> : null}
    </div>
  );
}
