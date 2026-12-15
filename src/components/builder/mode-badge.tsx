"use client";

// The badge that names the current mode and its key hints.

import { type ModeHint, groupModeHints, selectMoreHints } from "@/components/builder/group-mode";
import { CONNECTION_KINDS, COMPONENT_SPECS } from "@/components/builder/types";
import type { BuilderHudProps } from "@/components/builder/builder-hud-props";

type Hint = ModeHint;

/** Key hints appear only inside a mode — the rest of the time the canvas stays quiet. */
export function modeHints(props: BuilderHudProps): { label: string; hints: Hint[] } | null {
  if (props.aimPickId) return { label: "Aim", hints: [["Click", "target"], ["Esc", "cancel"]] };
  if (props.groupMode) return { label: "Group", hints: groupModeHints(props.selected.length) };
  if (props.selectMore) return { label: "Select", hints: selectMoreHints() };
  if (props.beamMode)
    return {
      label: "Beam",
      hints: [
        ["Click", "stop"],
        ["Enter", "done"],
        ["Esc", "cancel"],
      ],
    };
  // a drag makes a rectangle only before the first corner; after it, it pans
  if (props.drawingFrame)
    return {
      label: "Frame",
      hints:
        props.frameCorners === 0
          ? [
              ["Drag", "rectangle"],
              ["Click", "corner"],
              ["Esc", "cancel"],
            ]
          : [
              ["Click", "corner"],
              ["Enter", "done"],
              ["⌫", "undo"],
              ["Esc", "cancel"],
            ],
    };
  if (props.connectDraft)
    return {
      label: CONNECTION_KINDS[props.connectDraft.kind].label,
      hints: [
        ["Click", props.connectDraft.from ? "to" : "from"],
        ["Esc", "cancel"],
      ],
    };
  if (props.addingStops)
    return {
      label: "Stops",
      hints: [
        ["Click", "add"],
        ["Enter", "done"],
      ],
    };
  if (props.placingType)
    return {
      label: COMPONENT_SPECS[props.placingType].label,
      hints: [
        ["Click", "place"],
        ["Esc", "cancel"],
      ],
    };
  return null;
}

/** While placing, drawing, connecting or grouping: the mode and its keys, in the Show strip's place. */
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
