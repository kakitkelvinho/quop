"use client";

// The inspector for a frame.

import { type ReactNode, useRef, useEffect } from "react";
import { IconButton } from "@/components/builder/builder-icons";
import {
  FRAME_COLORS, type Frame, FRAME_SIZE_RANGE_MM, cornerBounds, isRectangle, rectangleCorners,
  FRAME_FILL_OPACITY, FRAME_FILL_OPACITY_RANGE,
} from "@/components/builder/types";
import { InspectorSection, NumberField, SliderField } from "@/components/builder/inspector-fields";

/** The frame colours by name, for the swatches' labels. */
const FRAME_COLOR_NAMES: Record<(typeof FRAME_COLORS)[number], string> = {
  "#0891b2": "teal",
  "#ea580c": "orange",
  "#16a34a": "green",
  "#db2777": "pink",
  "#7c3aed": "violet",
  "#ca8a04": "ochre",
};

export function FrameInspector({
  frame,
  onUpdate,
  onCheckpoint,
  onDelete,
  focusLabel,
  onLabelFocused,
  groupsField,
}: {
  /** the frame's Groups checkboxes, last in the inspector */
  groupsField?: ReactNode;
  frame: Frame;
  onUpdate: (patch: Partial<Omit<Frame, "id">>, record?: boolean) => void;
  onCheckpoint: () => void;
  onDelete: () => void;
  /** the frame was just drawn: its label is the next thing to give it */
  focusLabel: boolean;
  onLabelFocused: () => void;
}) {
  const [min, max] = FRAME_SIZE_RANGE_MM;
  const labelRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!focusLabel) return;
    // a touch screen would throw up its keyboard over the frame just drawn
    if (window.matchMedia("(pointer: fine)").matches) labelRef.current?.focus();
    onLabelFocused();
  }, [focusLabel, onLabelFocused]);
  const { minX, minZ, width, depth } = cornerBounds(frame.corners);
  return (
    <div className="builderInspector">
      <div className="builderInspector__head">
        <h2>Frame</h2>
        <IconButton icon="trash" label="Delete frame" onClick={onDelete} />
      </div>
      <label className="builderField">
        <span className="builderField__label">Label</span>
        <span className="builderField__control">
          <input ref={labelRef} type="text" value={frame.label ?? ""} onChange={(event) => onUpdate({ label: event.target.value })} />
        </span>
      </label>
      <InspectorSection title="Size">
        {isRectangle(frame.corners) ? (
          <>
            <NumberField
              label="Width"
              unit="mm"
              step={25}
              min={min}
              max={max}
              value={width}
              onChange={(next) => onUpdate({ corners: rectangleCorners([minX, minZ], next, depth) })}
            />
            <NumberField
              label="Depth"
              unit="mm"
              step={25}
              min={min}
              max={max}
              value={depth}
              onChange={(next) => onUpdate({ corners: rectangleCorners([minX, minZ], width, next) })}
            />
          </>
        ) : (
          <div className="builderField">
            <span className="builderField__label">Size</span>
            <span className="builderReadout">
              {Math.round(width)} × {Math.round(depth)} mm overall
            </span>
          </div>
        )}
      </InspectorSection>
      <InspectorSection title="Appearance" collapsed>
        <div className="builderSwatches">
          {FRAME_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Frame colour: ${FRAME_COLOR_NAMES[color]}`}
              title={FRAME_COLOR_NAMES[color]}
              aria-pressed={frame.color === color}
              className={`builderSwatch${frame.color === color ? " is-active" : ""}`}
              style={{ background: color }}
              onClick={() => onUpdate({ color })}
            />
          ))}
          <input
            type="color"
            aria-label="Custom frame colour"
            className="builderSwatch builderSwatch--custom"
            value={frame.color}
            onChange={(event) => onUpdate({ color: event.target.value })}
          />
        </div>
        <div className="builderChoice" role="group" aria-label="Fill">
          <button type="button" className="builderButton" aria-pressed={frame.fill !== false} onClick={() => onUpdate({ fill: undefined })}>
            Fill
          </button>
          <button type="button" className="builderButton" aria-pressed={frame.fill === false} onClick={() => onUpdate({ fill: false })}>
            No fill
          </button>
        </div>
        {frame.fill === false ? null : (
          <SliderField
            label="Fill opacity"
            value={frame.fillOpacity ?? FRAME_FILL_OPACITY}
            display={`${Math.round((frame.fillOpacity ?? FRAME_FILL_OPACITY) * 100)}%`}
            range={FRAME_FILL_OPACITY_RANGE}
            step={0.01}
            onBegin={onCheckpoint}
            onChange={(next) => onUpdate({ fillOpacity: next }, false)}
          />
        )}
      </InspectorSection>
      {groupsField}
    </div>
  );
}
