"use client";

// The badge that names the current mode and its hints.

import { type ModeHint, groupModeHints, selectMoreHints } from "@/components/builder/group-mode";
import { CONNECTION_KINDS, COMPONENT_SPECS } from "@/components/builder/types";
import type { BuilderHudProps } from "@/components/builder/builder-hud-props";

type Hint = ModeHint;

/**
 * Hints appear only inside a mode — the rest of the time the canvas stays quiet. Without `keys`, for
 * a touch screen, they name taps and the buttons that finish or cancel instead of keys.
 */
export function modeHints(props: BuilderHudProps, keys: boolean): { label: string; hints: Hint[] } | null {
  const click = keys ? "Click" : "Tap";
  const byKey = (...hints: Hint[]) => (keys ? hints : []);
  const byTouch = (...hints: Hint[]) => (keys ? [] : hints);
  if (props.aimPickId) return { label: "Aim", hints: [[click, "target"], ...byKey(["Esc", "cancel"])] };
  if (props.groupMode) return { label: "Group", hints: groupModeHints(props.selected.length, keys) };
  if (props.selectMore) return { label: "Select", hints: selectMoreHints() };
  if (props.beamMode)
    return {
      label: "Beam",
      hints: [[click, "stop"], ...byKey(["Enter", "done"], ["Esc", "cancel"]), ...byTouch(["Finish", "done"])],
    };
  // a drag makes a rectangle only before the first corner; after it, it pans
  if (props.drawingFrame)
    return {
      label: "Frame",
      hints:
        props.frameCorners === 0
          ? [["Drag", "rectangle"], [click, "corner"], ...byKey(["Esc", "cancel"]), ...byTouch(["+", "cancel"])]
          : [
              [click, "corner"],
              ...byKey(["Enter", "done"], ["⌫", "undo"], ["Esc", "cancel"]),
              ...byTouch(["First corner", "done"], ["+", "cancel"]),
            ],
    };
  if (props.connectDraft)
    return {
      label: CONNECTION_KINDS[props.connectDraft.kind].label,
      hints: [[click, props.connectDraft.from ? "to" : "from"], ...byKey(["Esc", "cancel"])],
    };
  if (props.addingStops)
    return {
      label: "Stops",
      hints: [[click, "add"], ...byKey(["Enter", "done"])],
    };
  if (props.placingType)
    return {
      label: COMPONENT_SPECS[props.placingType].label,
      hints: [[click, "place"], ...byKey(["Esc", "cancel"])],
    };
  return null;
}

/** While placing, drawing, connecting or grouping: the mode and its hints, in the Show strip's place. */
export function ModeBadge({ label, hints }: { label: string; hints: Hint[] }) {
  return (
    <p className="builderModeBadge">
      <span className="builderModeBadge__label">{label}</span>
      <span className="builderModeBadge__hints">
        {hints.map(([key, action]) => (
          <span key={`${key} ${action}`}>
            <kbd>{key}</kbd> {action}
          </span>
        ))}
      </span>
    </p>
  );
}
