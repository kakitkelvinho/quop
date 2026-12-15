"use client";

// The inspector's shared rows: number, slider and colour fields, sections and orientation rows.

import { useRef, type ReactNode, useId } from "react";
import { IconButton } from "@/components/builder/builder-icons";
import { toYawPitchRollDeg, fromYawPitchRollDeg } from "@/components/builder/quaternion";
import { useNumberDraft, isPendingDraft } from "@/components/use-number-draft";
import { type BuilderComponent, heightRange, clampHeight } from "@/components/builder/types";

export type ComponentPatch = Partial<Omit<BuilderComponent, "id" | "type">>;

export function NumberField({
  label,
  unit,
  value,
  step,
  min,
  max,
  title,
  disabled,
  decimals = 1,
  placeholder,
  onChange,
  onClear,
}: {
  label: string;
  unit: string;
  value: number | undefined;
  step: number;
  min?: number;
  max?: number;
  title?: string;
  disabled?: boolean;
  decimals?: number;
  placeholder?: string;
  onChange: (value: number) => void;
  onClear?: () => void;
}) {
  const scale = 10 ** decimals;
  const shown = value === undefined ? undefined : Math.round(value * scale) / scale;
  const field = useNumberDraft(shown, onChange, { onClear });
  // typed but not yet applied: Enter or clicking away applies it, Esc drops it
  const pending = isPendingDraft(field.value, shown);
  return (
    <label className={pending ? "builderField builderField--pending" : "builderField"} title={title}>
      <span className="builderField__label">{label}</span>
      <span className="builderField__control">
        <input type="number" step={step} min={min} max={max} disabled={disabled} placeholder={placeholder} {...field} />
        <span className="builderField__pending" title="Press Enter or click away to apply · Esc to undo" aria-hidden>
          ↵
        </span>
        <span className="builderField__unit">{unit}</span>
      </span>
    </label>
  );
}

/** Height is clamped to what the part allows, and shows the range it may take. */
export function HeightField({
  component,
  label = "Height",
  onChange,
}: {
  component: BuilderComponent;
  label?: string;
  onChange: (height: number) => void;
}) {
  const [min, max] = heightRange(component.type);
  const fixed = min === max;
  return (
    <NumberField
      label={label}
      unit="mm"
      step={5}
      min={min}
      max={max}
      title={fixed ? "Fixed by the instrument" : `Optical centre above the breadboard, ${min}–${max} mm`}
      value={component.position[1]}
      disabled={fixed || Boolean(component.host)}
      onChange={(height) => onChange(clampHeight(component.type, height))}
    />
  );
}

type SliderProps = {
  value: number;
  range: [number, number];
  step: number;
  onBegin: () => void;
  onChange: (value: number) => void;
};

/**
 * A slider that previews as it moves and records one undo step per gesture:
 * the first change of a drag (or a run of arrow keys) takes the snapshot.
 */
export function Slider({ value, range, step, onBegin, onChange, label }: SliderProps & { label?: string }) {
  const editing = useRef(false);
  const end = () => {
    editing.current = false;
  };
  return (
    <input
      className="builderSlider"
      type="range"
      aria-label={label}
      min={range[0]}
      max={range[1]}
      step={step}
      value={value}
      onChange={(event) => {
        if (!editing.current) {
          editing.current = true;
          onBegin();
        }
        onChange(Number(event.target.value));
      }}
      onPointerUp={end}
      onKeyUp={end}
      onBlur={end}
    />
  );
}

/** A Slider under its label, its value read out beside the label. */
export function SliderField({ label, display, ...slider }: SliderProps & { label: string; display: string }) {
  return (
    <label className="builderField">
      <span className="builderField__label">
        {label}
        <span className="builderReadout">{display}</span>
      </span>
      <Slider {...slider} />
    </label>
  );
}

export function YawRow({
  label,
  yaw,
  keys = false,
  onChange,
  onRotate,
}: {
  label: string;
  yaw: number;
  /** the buttons' titles name R and Shift R, which turn the selected part */
  keys?: boolean;
  onChange: (yaw: number) => void;
  onRotate: (direction: 1 | -1) => void;
}) {
  return (
    <div className="builderRotationField">
      <NumberField label={label} unit="°" step={15} value={yaw} onChange={(yaw) => onChange(((yaw % 360) + 360) % 360)} />
      <span className="builderInspector__rotate">
        <IconButton
          icon="rotateLeft"
          label={keys ? "Rotate −15° (Shift R)" : "Rotate −15°"}
          onClick={() => onRotate(-1)}
        />
        <IconButton icon="rotateRight" label={keys ? "Rotate +15° (R)" : "Rotate +15°"} onClick={() => onRotate(1)} />
      </span>
    </div>
  );
}

/**
 * The buttons the folded phone inspector keeps in its head: turning, since a phone has no R
 * and F keys and the same controls are further down, hidden while it is folded, and Select, which
 * starts and ends picking more parts by tap (#486). They are in the markup at every size; CSS
 * shows them only while the sheet is folded.
 */
export function HeadTurn({
  flipLabel,
  onRotate,
  onFlip,
  selectMore,
  onToggleSelectMore,
}: {
  /** the Reflection section's Flip button, which the head repeats; absent where that button is */
  flipLabel?: string;
  onRotate: (direction: 1 | -1) => void;
  onFlip?: () => void;
  /** Select mode is on: the button reads Done */
  selectMore: boolean;
  onToggleSelectMore: () => void;
}) {
  return (
    <span className="builderInspector__headTurn">
      <IconButton icon="rotateLeft" label="Rotate −15° (Shift R)" onClick={() => onRotate(-1)} />
      <IconButton icon="rotateRight" label="Rotate +15° (R)" onClick={() => onRotate(1)} />
      {flipLabel && onFlip ? <IconButton icon="flip" label={flipLabel} onClick={onFlip} /> : null}
      <IconButton
        icon={selectMore ? "check" : "select"}
        label={selectMore ? "Done selecting" : "Select more parts"}
        active={selectMore}
        onClick={onToggleSelectMore}
      />
    </span>
  );
}

export function PitchRollRows({ component, omitRoll = false, onChange }: {
  component: BuilderComponent;
  omitRoll?: boolean;
  onChange: (orientation: BuilderComponent["orientation"]) => void;
}) {
  const angles = toYawPitchRollDeg(component.orientation);
  return (
    <div className="builderFieldRow">
      {(omitRoll ? ["pitchDeg"] as const : ["pitchDeg", "rollDeg"] as const).map((angle) => (
        <NumberField
          key={angle}
          label={angle === "pitchDeg" ? "Pitch" : "Roll"}
          unit="°"
          step={1}
          value={angles[angle]}
          onChange={(value) => onChange(fromYawPitchRollDeg({ ...angles, [angle]: value }))}
        />
      ))}
    </div>
  );
}

export function InspectorSection({ title, collapsed = false, children }: {
  title: string;
  collapsed?: boolean;
  children: ReactNode;
}) {
  const headingId = useId();
  if (collapsed) {
    return (
      <details className="builderInspectorSection">
        <summary className="builderInspectorSection__heading">{title}</summary>
        <div className="builderInspectorSection__body">{children}</div>
      </details>
    );
  }
  return (
    <section className="builderInspectorSection" aria-labelledby={headingId}>
      <h3 className="builderInspectorSection__heading" id={headingId}>{title}</h3>
      <div className="builderInspectorSection__body">{children}</div>
    </section>
  );
}

export function ColorField({
  label,
  value,
  title,
  readout = value,
  onBegin,
  onChange,
}: {
  label: string;
  value: string;
  title?: string;
  /** what the field reads, when that isn't the value */
  readout?: string;
  /** once at the start of a pick, before its first change: a checkpoint makes the pick one undo step */
  onBegin?: () => void;
  onChange: (color: string) => void;
}) {
  const picking = useRef(false);
  return (
    <label className="builderField" title={title}>
      <span className="builderField__label">{label}</span>
      <span className="builderField__control builderField__control--color">
        <input
          type="color"
          value={value}
          onChange={(event) => {
            if (!picking.current) {
              picking.current = true;
              onBegin?.();
            }
            onChange(event.target.value);
          }}
          onBlur={() => {
            picking.current = false;
          }}
        />
        <span className="builderReadout">{readout}</span>
      </span>
    </label>
  );
}
