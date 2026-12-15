"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { Icon, IconButton } from "@/components/builder/builder-icons";
import { measureBeam } from "@/components/builder/beam-measurement";
import { joinsOnToggle, membership } from "@/components/builder/groups";
import { useScenePalette } from "@/components/builder/scene-theme";
import { useRowDrag } from "@/components/builder/use-row-drag";
import { fromYawPitchRollDeg, rotate, toYawPitchRollDeg } from "@/components/builder/quaternion";
import { gaussianFromLaser } from "@/components/builder/gaussian-beam";
import { canAim, type AimStatus } from "@/components/builder/aim-settling";
import { readMonitor } from "@/components/builder/monitor";
import { MonitorView } from "@/components/builder/monitor-view";
import { polarizationLabel } from "@/components/builder/polarization";
import { segmentRadiusMm, type TraceResult } from "@/components/builder/trace-scene";
import type { LightRoute } from "@/components/builder/trace-routes";
import { isPendingDraft, useNumberDraft } from "@/components/use-number-draft";
import {
  BEAM_COLORS,
  fieldValue,
  BEAM_OPACITY_RANGE,
  BEAM_WIDTH_MM,
  BEAM_WIDTH_RANGE_MM,
  BLOCK_SIZE_RANGE_MM,
  BLOCK_SYMBOLS,
  BLOCK_SYMBOL_LABELS,
  BLOCK_SIZE_MM,
  SYMBOL_BLOCK_SIZE_MM,
  SCOPE_BLOCK_SIZE_MM,
  blockSize,
  COMPONENT_SPECS,
  CONNECTION_KINDS,
  CONNECTION_KIND_IDS,
  CONNECTION_LENGTH_RANGE_M,
  DEFAULT_BLOCK_COLOR,
  DEFAULT_OBJECTIVE_COLOR,
  DEFAULT_PARTICLE_COLOR,
  DEFAULT_PHOTODIODE_COLOR,
  DEFAULT_HOUSING_COLORS,
  BEAM_M2_RANGE,
  BEAM_WAIST_OFFSET_RANGE_MM,
  BEAM_WAIST_RANGE_MM,
  BEAM_WAVELENGTH_RANGE_NM,
  INTERNAL_PATH_RANGE_MM,
  LASER_POWER_RANGE_MW,
  PERISCOPE_RISE_RANGE_MM,
  PERISCOPE_TURN_RANGE_DEG,
  periscopeHeightGapMm,
  periscopeRiseMm,
  periscopeTurnDeg,
  referencePoint,
  laserBeam,
  laserLightColor,
  lengthToPicoseconds,
  LASER_LENGTH_RANGE_MM,
  OBJECTIVE_LENGTH_RANGE_MM,
  CAVITY_LENGTH_RANGE_MM,
  FOCAL_LENGTH_RANGE_MM,
  PARTICLE_RADIUS_RANGE_MM,
  clamp,
  type Vec3,
  DEFAULT_MOUNT_COLOR,
  DEFAULT_SAMPLE_COLOR,
  FRAME_COLORS,
  FRAME_FILL_OPACITY,
  FRAME_FILL_OPACITY_RANGE,
  FRAME_SIZE_RANGE_MM,
  MOUNTED_TYPES,
  hasStage,
  SAMPLE_OPACITY_RANGE,
  STAGE_MOUNTABLE_TYPES,
  stageAxes,
  toggleStageAxis,
  yawOf,
  withYaw,
  type StageAxis,
  clampHeight,
  heightRange,
  delaySetting,
  DELAY_MIN_PATH_RANGE_MM,
  DELAY_TRAVEL_RANGE_MM,
  componentById,
  componentDisplayName,
  componentTag,
  cornerBounds,
  isRectangle,
  rectangleCorners,
  AOM_EFFICIENCY_RANGE,
  AOM_ORDER_ANGLE_RANGE_DEG,
  connectionDelayPs,
  connectionIndex,
  moveStopTo,
  removeStop,
  switchConnectionKind,
  type Beam,
  type BuilderComponent,
  type Connection,
  type ConnectionKind,
  type Frame,
  type Group,
  type LensShape,
} from "@/components/builder/types";

const LENS_SHAPES: { value: LensShape; label: string }[] = [
  { value: "plano-convex", label: "Plano-convex" },
  { value: "biconvex", label: "Biconvex" },
];

type ComponentPatch = Partial<Omit<BuilderComponent, "id" | "type">>;

/**
 * What is typed stays a draft until it is a number, and applies on Enter or
 * leaving the field (or at once for a step). A lone "-" or an empty field is
 * not a number: it reverts instead of snapping the part to 0, and typing "1"
 * on the way to "150" never moves the part to 1 first. The shown value is
 * rounded to `decimals` places, a tenth by default, so a typed -12.5 still
 * reads -12.5. With `onClear` the value is optional: missing, the field is
 * empty, and emptying it calls `onClear` instead of reverting.
 */
/** " · beam radius 0.52 mm": the 1/e² radius to three figures, or nothing for a beam that has none. */
function beamRadiusLabel(radiusMm: number | undefined): string {
  return radiusMm === undefined ? "" : ` · beam radius ${Number(radiusMm.toPrecision(3))} mm`;
}

function NumberField({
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
function HeightField({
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
function Slider({ value, range, step, onBegin, onChange, label }: SliderProps & { label?: string }) {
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
function SliderField({ label, display, ...slider }: SliderProps & { label: string; display: string }) {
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

/** A periscope's Rise and Turn. Turn is set by the aim while there is one. */
function PeriscopeFields({ component, onUpdate, onCheckpoint }: {
  component: BuilderComponent;
  onUpdate: (patch: ComponentPatch, record?: boolean) => void;
  onCheckpoint: () => void;
}) {
  const rise = periscopeRiseMm(component);
  return (
    <>
      <div className="builderFieldRow">
        <NumberField
          label="Rise"
          unit="mm"
          step={5}
          min={PERISCOPE_RISE_RANGE_MM[0]}
          max={PERISCOPE_RISE_RANGE_MM[1]}
          title="From the lower mirror up to the top one; negative goes down"
          value={rise}
          onChange={(next) => onUpdate({ riseMm: clamp(next, PERISCOPE_RISE_RANGE_MM) })}
        />
        <NumberField
          label="Turn"
          unit="°"
          step={15}
          min={PERISCOPE_TURN_RANGE_DEG[0]}
          max={PERISCOPE_TURN_RANGE_DEG[1]}
          title={component.aim ? "Set by the aim" : "From straight on: positive turns left, seen from above"}
          disabled={Boolean(component.aim)}
          value={periscopeTurnDeg(component)}
          onChange={(next) => onUpdate({ turnDeg: clamp(next, PERISCOPE_TURN_RANGE_DEG) })}
        />
      </div>
      <Slider
        label="Rise"
        value={rise}
        range={PERISCOPE_RISE_RANGE_MM}
        step={5}
        onBegin={onCheckpoint}
        onChange={(next) => onUpdate({ riseMm: next }, false)}
      />
    </>
  );
}

/** Below 0.5 mm a target counts as level with a periscope's output. */
const LEVEL_TOLERANCE_MM = 0.5;

/** A periscope's aim at the wrong height, with the fix, and what its turn does to the polarisation. */
function PeriscopeReflectionNotes({ component, components, onUpdate }: {
  component: BuilderComponent;
  components: BuilderComponent[];
  onUpdate: (patch: ComponentPatch, record?: boolean) => void;
}) {
  const target = component.aim ? componentById(components, component.aim) : undefined;
  const gap = target ? periscopeHeightGapMm(component, referencePoint(target)) : 0;
  const turn = Math.abs(Math.round(periscopeTurnDeg(component)));
  return (
    <>
      {Math.abs(gap) > LEVEL_TOLERANCE_MM ? (
        <div className="builderField">
          <p className="builderInspector__hint" role="status">
            Target is {Math.abs(Math.round(gap * 10) / 10)} mm {gap < 0 ? "below" : "above"} the output
          </p>
          <div className="builderInspector__actions">
            <button
              type="button"
              className="builderButton"
              onClick={() => onUpdate({ riseMm: clamp(periscopeRiseMm(component) + gap, PERISCOPE_RISE_RANGE_MM) })}
            >
              Match height
            </button>
          </div>
        </div>
      ) : null}
      {turn !== 0 ? (
        <p className="builderInspector__hint">Turning {turn}° rotates the polarisation {turn}°.</p>
      ) : null}
    </>
  );
}

function StopList({ components, path }: { components: BuilderComponent[]; path: string[] }) {
  return (
    <ol className="builderStops">
      {path.map((id, index) => {
        const component = componentById(components, id);
        return <li key={`${id}-${index}`}>{component ? componentDisplayName(component) : "—"}</li>;
      })}
    </ol>
  );
}

/**
 * A saved beam's stops, editable: press a row and drag it to a new place (the
 * rows around it open a gap; Alt+↑ / Alt+↓ moves a focused row one place), or
 * use its button to remove it. A drop the rule forbids sends the row back and
 * says why under the list.
 */
function EditableStopList({
  components,
  path,
  onChange,
}: {
  components: BuilderComponent[];
  path: string[];
  onChange: (path: string[]) => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  // Keyboard focus follows a moved stop, and stays on the row that closes the
  // gap after a remove.
  const focusAfter = useRef<number | null>(null);
  useEffect(() => {
    const row = focusAfter.current;
    focusAfter.current = null;
    const rows = listRef.current?.children;
    if (row === null || !rows?.length) return;
    rows[Math.min(row, rows.length - 1)].querySelector("button")?.focus();
  }, [path]);

  // Tied to the path it was refused on, so any later edit clears it.
  const [refusal, setRefusal] = useState<{ path: string[]; message: string } | null>(null);
  const nameAt = (index: number) => {
    const held = componentById(components, path[index]);
    return held ? componentDisplayName(held) : "—";
  };

  const { listClass, rowProps } = useRowDrag({
    listRef,
    count: path.length,
    canMove: (from, to) => moveStopTo(path, from, to).ok,
    onMove: (from, to, how) => {
      const edit = moveStopTo(path, from, to);
      if (!edit.ok) {
        setRefusal({ path, message: `Can't move ${nameAt(from)} there: ${edit.reason}` });
        return false;
      }
      if (how === "keyboard") focusAfter.current = to;
      setRefusal(null);
      onChange(edit.path);
      return true;
    },
  });
  const shownRefusal = refusal?.path === path ? refusal : null;

  return (
    <>
      <ol ref={listRef} className={`builderStops builderStops--editable ${listClass}`}>
        {path.map((_, index) => {
          const name = nameAt(index);
          const remove = removeStop(path, index);
          const drag = rowProps(index);
          return (
            // keyed by position: rows stay mounted, and focus is moved by hand above
            <li key={index} {...drag}>
              <span className="builderStops__name">{name}</span>
              <span className="builderStops__actions" data-no-drag>
                <IconButton
                  icon="close"
                  label={remove.ok ? `Remove ${name}` : `Can't remove ${name}: ${remove.reason}`}
                  disabled={!remove.ok}
                  onClick={() => {
                    if (!remove.ok) return;
                    focusAfter.current = index;
                    onChange(remove.path);
                  }}
                />
              </span>
            </li>
          );
        })}
      </ol>
      {shownRefusal ? (
        <p className="builderInspector__hint" role="status">
          {shownRefusal.message}
        </p>
      ) : null}
    </>
  );
}

export function BeamSwatches({
  value,
  onChange,
}: {
  value: string;
  onChange: (color: string) => void;
}) {
  return (
    <div className="builderSwatches">
      {BEAM_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={`Beam colour ${color}`}
          aria-pressed={value === color}
          className={`builderSwatch${value === color ? " is-active" : ""}`}
          style={{ background: color }}
          onClick={() => onChange(color)}
        />
      ))}
      <input
        type="color"
        aria-label="Custom beam colour"
        className="builderSwatch builderSwatch--custom"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

/**
 * A delay line's minimum delay, its travel, and how far its stage has
 * travelled, typed or on a slider, with the path a beam through it gains:
 * the minimum delay and twice the position.
 */
function DelayFields({
  component,
  onUpdate,
  onCheckpoint,
}: {
  component: BuilderComponent;
  onUpdate: (patch: ComponentPatch, record?: boolean) => void;
  onCheckpoint: () => void;
}) {
  const { minPath, travel, stage, path } = delaySetting(component);
  return (
    <>
      <NumberField
        label="Minimum delay"
        unit="mm"
        step={10}
        min={DELAY_MIN_PATH_RANGE_MM[0]}
        max={DELAY_MIN_PATH_RANGE_MM[1]}
        value={minPath}
        onChange={(next) => onUpdate({ delayMinPathMm: clamp(next, DELAY_MIN_PATH_RANGE_MM) })}
      />
      <div className="builderFieldRow">
        <NumberField
          label="Travel"
          unit="mm"
          step={10}
          min={DELAY_TRAVEL_RANGE_MM[0]}
          max={DELAY_TRAVEL_RANGE_MM[1]}
          value={travel}
          // a shorter travel carries the stage with it, so it is never saved outside it
          onChange={(next) => {
            const held = clamp(next, DELAY_TRAVEL_RANGE_MM);
            onUpdate({ delayTravelMm: held, delayStageMm: Math.min(stage, held) });
          }}
        />
        <NumberField
          label="Carriage position"
          unit="mm"
          step={1}
          min={0}
          max={travel}
          value={stage}
          onChange={(next) => onUpdate({ delayStageMm: clamp(next, [0, travel]) })}
        />
      </div>
      <Slider
        label="Carriage position"
        value={stage}
        range={[0, travel]}
        step={1}
        onBegin={onCheckpoint}
        onChange={(next) => onUpdate({ delayStageMm: next }, false)}
      />
      <p className="builderInspector__hint">Adds {Math.round(path)} mm to path.</p>
    </>
  );
}

/** The light drawn inside a cavity (its mode) or a delay line (its beam): shown or hidden, and its colour. */
function LightFields({
  component,
  onUpdate,
}: {
  component: BuilderComponent;
  onUpdate: (patch: ComponentPatch, record?: boolean) => void;
}) {
  const name = component.type === "cavity" ? "Mode" : "Beam";
  const color = fieldValue(component, "lightColor");
  return (
    <>
      <div className="builderChoice" role="group" aria-label={name}>
        <button
          type="button"
          className="builderButton"
          aria-pressed={!component.lightHidden}
          onClick={() => onUpdate({ lightHidden: undefined })}
        >
          {name} shown
        </button>
        <button
          type="button"
          className="builderButton"
          aria-pressed={Boolean(component.lightHidden)}
          onClick={() => onUpdate({ lightHidden: true })}
        >
          Hidden
        </button>
      </div>
      {component.lightHidden ? null : (
        <ColorField label={`${name} colour`} value={color} onChange={(next) => onUpdate({ lightColor: next })} />
      )}
    </>
  );
}

/**
 * The plates of the translation stage a part stands on: the theme's own until
 * set, with a way back to it. The micrometers stay silver whatever it is.
 *
 * A colour picker reports every step of a drag; the first one of a pick
 * checkpoints and the rest preview, so one pick is one undo step. The pick
 * ends when the picker commits (its native `change`) or loses focus.
 */
function StageColorField({
  component,
  onUpdate,
  onCheckpoint,
}: {
  component: BuilderComponent;
  onUpdate: (patch: ComponentPatch, record?: boolean) => void;
  onCheckpoint: () => void;
}) {
  const palette = useScenePalette();
  const color = component.stageColor;
  const picking = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const element = input.current;
    if (!element) return;
    const end = () => {
      picking.current = false;
    };
    element.addEventListener("change", end);
    element.addEventListener("blur", end);
    return () => {
      element.removeEventListener("change", end);
      element.removeEventListener("blur", end);
    };
  }, []);
  return (
    <>
      <label className="builderField">
        <span className="builderField__label">Stage colour</span>
        <span className="builderField__control builderField__control--color">
          <input
            ref={input}
            type="color"
            value={color ?? palette.stage}
            onChange={(event) => {
              if (!picking.current) {
                picking.current = true;
                onCheckpoint();
              }
              onUpdate({ stageColor: event.target.value }, false);
            }}
          />
          <span className="builderReadout">{color ?? "Theme default"}</span>
        </span>
      </label>
      {color ? (
        <button type="button" className="builderButton" onClick={() => onUpdate({ stageColor: undefined })}>
          Reset to theme default
        </button>
      ) : null}
    </>
  );
}

const SAMPLE_STAGES:{ value: BuilderComponent["sampleStage"]; label: string }[] = [
  { value: undefined, label: "Below" },
  { value: "side", label: "Side" },
  { value: "none", label: "None" },
];

/**
 * The XYZ stage a sample is drawn on: under it, beside it (left or right of
 * the beam) or none. Its own choice, apart from the view's Posts toggle; each
 * click is one undo step.
 */
function SampleStageFields({
  component,
  onUpdate,
}: {
  component: BuilderComponent;
  onUpdate: (patch: ComponentPatch, record?: boolean) => void;
}) {
  const stage = component.sampleStage;
  return (
    <>
      <div className="builderField">
        <span className="builderField__label" id={`stage-${component.id}`}>Stage</span>
        <div className="builderChoice builderChoice--three" role="group" aria-labelledby={`stage-${component.id}`}>
          {SAMPLE_STAGES.map(({ value, label }) => (
            <button
              key={label}
              type="button"
              className="builderButton"
              aria-pressed={stage === value}
              onClick={() =>
                onUpdate(
                  value === "side"
                    ? { sampleStage: "side" }
                    : { sampleStage: value, sampleStageLeft: undefined },
                )
              }
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {stage === "side" ? (
        <div className="builderChoice" role="group" aria-label="Side of the beam">
          <button
            type="button"
            className="builderButton"
            aria-pressed={Boolean(component.sampleStageLeft)}
            onClick={() => onUpdate({ sampleStageLeft: true })}
          >
            Left
          </button>
          <button
            type="button"
            className="builderButton"
            aria-pressed={!component.sampleStageLeft}
            onClick={() => onUpdate({ sampleStageLeft: undefined })}
          >
            Right
          </button>
        </div>
      ) : null}
    </>
  );
}

function YawRow({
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
function HeadTurn({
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

function PitchRollRows({ component, omitRoll = false, onChange }: {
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

function InspectorSection({ title, collapsed = false, children }: {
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

export function ComponentInspector({
  component,
  components,
  trace,
  aimStatus,
  pickingAim,
  onSetAim,
  onPickAim,
  onFlipAim,
  onSnapAim,
  onUpdate,
  onUpdateOther,
  onSelectComponent,
  onCheckpoint,
  onRotate,
  onDuplicate,
  onDelete,
  selectMore,
  onToggleSelectMore,
  groupsField,
}: {
  /** the part's Groups checkboxes, last in the inspector */
  groupsField?: ReactNode;
  component: BuilderComponent;
  components: BuilderComponent[];
  trace: TraceResult;
  aimStatus?: AimStatus;
  pickingAim?: boolean;
  onSetAim?: (targetId: string) => void;
  onPickAim?: () => void;
  onFlipAim?: () => void;
  onSnapAim?: () => void;
  onUpdate: (patch: ComponentPatch, record?: boolean) => void;
  /** edits another Component, such as an optic mounted on a stage */
  onUpdateOther: (id: string, patch: ComponentPatch, record?: boolean) => void;
  onSelectComponent: (id: string) => void;
  onCheckpoint: () => void;
  onRotate: (direction: 1 | -1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  /** touch Select mode (#486): on, and its toggle, from the folded head's Select / Done button */
  selectMore: boolean;
  onToggleSelectMore: () => void;
}) {
  const spec = COMPONENT_SPECS[component.type];
  const palette = useScenePalette();
  const [x, , z] = component.position;
  const host = component.host ? componentById(components, component.host) : undefined;
  const mountedPart = component.type === "translation-stage"
    ? components.find((part) => part.mountStage === component.id)
    : undefined;
  const outgoingLight = trace.trees.flatMap((tree) => tree.segments
    .filter((segment) => segment.fromId === component.id && segment.toId !== component.id)
    .map((segment) => ({ laserId: tree.laserId, segment })));
  const incomingLight = outgoingLight.length ? [] : trace.trees.flatMap((tree) => tree.segments
    .filter((segment) => segment.toId === component.id)
    .map((segment) => ({ laserId: tree.laserId, segment })));
  const liveLight = outgoingLight.length ? outgoingLight : incomingLight;
  const moveTo = (nextX: number, nextZ: number) => {
    onUpdate({ position: [nextX, component.position[1], nextZ] as Vec3 });
  };

  return (
    <div className="builderInspector" key={component.id}>
      <div className="builderInspector__head">
        <h2>{spec.label}</h2>
        <HeadTurn
          flipLabel={canAim(component) ? (component.type === "periscope" ? "Step turn (F)" : "Flip (F)") : undefined}
          onRotate={onRotate}
          onFlip={onFlipAim}
          selectMore={selectMore}
          onToggleSelectMore={onToggleSelectMore}
        />
        <IconButton icon="duplicate" label="Duplicate (D)" onClick={onDuplicate} />
        <IconButton icon="trash" label="Delete (Delete)" onClick={onDelete} />
      </div>
      <label className="builderField">
        <span className="builderField__label">Label</span>
        <span className="builderField__control">
          <input
            type="text"
            value={component.label ?? ""}
            placeholder={componentTag(component)}
            onChange={(event) => onUpdate({ label: event.target.value })}
          />
        </span>
      </label>
      {component.type === "monitor" ? (
        <InspectorSection title="Light here">
          <MonitorView
            reading={readMonitor(trace, component.position, rotate(component.orientation, [1, 0, 0]), (id) => componentDisplayName(componentById(components, id) ?? component))}
            laserName={(id) => componentDisplayName(componentById(components, id) ?? component)}
            laserColor={(id) => { const laser = componentById(components, id); return laser ? laserLightColor(laser) : palette.accent; }}
          />
        </InspectorSection>
      ) : null}
      <InspectorSection title="Placement" collapsed={component.type === "monitor"}>
        <div className="builderFieldRow">
          <NumberField label="X" unit="mm" step={5} value={x} disabled={Boolean(host)} onChange={(next) => moveTo(next, z)} />
          <NumberField label="Z" unit="mm" step={5} value={z} disabled={Boolean(host)} onChange={(next) => moveTo(x, next)} />
        </div>
        <div className="builderFieldRow">
          {component.type === "translation-stage" ? null : (
            <HeightField key={component.id} component={component} onChange={(height) => onUpdate({ position: [x, height, z] })} />
          )}
          {component.type === "monitor" ? null : <YawRow
            label="Rotation"
            yaw={yawOf(component)}
            keys
            onChange={(yaw) => onUpdate({ orientation: withYaw(component, yaw).orientation })}
            onRotate={onRotate}
          />}
        </div>
      </InspectorSection>
      {component.type === "periscope" ? (
        <InspectorSection title="Periscope">
          <PeriscopeFields component={component} onUpdate={onUpdate} onCheckpoint={onCheckpoint} />
        </InspectorSection>
      ) : null}
      {canAim(component) ? (
        <InspectorSection title="Reflection">
          <label className="builderField">
            <span className="builderField__label">Aim reflected light at</span>
            <span className="builderField__control">
              <select
                value={component.aim ?? ""}
                onChange={(event) => (event.target.value ? onSetAim?.(event.target.value) : onUpdate({ aim: undefined }))}
              >
                <option value="">{component.type === "periscope" ? "No target (use Turn)" : "No target (45° fold)"}</option>
                {components
                  .filter((part) => part.id !== component.id && part.type !== "monitor")
                  .map((part) => (
                    <option key={part.id} value={part.id}>
                      {componentDisplayName(part)}
                    </option>
                  ))}
              </select>
            </span>
          </label>
          <div className="builderInspector__actions">
            <button type="button" className="builderButton" aria-pressed={pickingAim} onClick={onPickAim}>
              {pickingAim ? "Picking… (Esc to cancel)" : "Pick on table"}
            </button>
            <button type="button" className="builderButton" onClick={onFlipAim}>
              {component.type === "periscope" ? "Step turn (F)" : "Flip (F)"}
            </button>
            {component.free ? (
              <button type="button" className="builderButton" onClick={onSnapAim}>
                {component.type === "periscope" ? "Face the light" : "Snap 45° to the light"}
              </button>
            ) : null}
          </div>
          {component.type === "periscope" ? (
            <PeriscopeReflectionNotes component={component} components={components} onUpdate={onUpdate} />
          ) : null}
          {aimStatus?.kind === "waiting" ? (
            <p className="builderInspector__hint" role="status">
              ◌ {aimStatus.reason}
            </p>
          ) : null}
        </InspectorSection>
      ) : null}
      {component.type === "laser-source" ? (
        <InspectorSection title="Beam">
          <div className="builderChoice" role="group" aria-label="Laser">
            <button type="button" className="builderButton" aria-pressed={component.on !== false} onClick={() => onUpdate({ on: undefined })}>
              On
            </button>
            <button type="button" className="builderButton" aria-pressed={component.on === false} onClick={() => onUpdate({ on: false })}>
              Off
            </button>
          </div>
          <NumberField
            label="Power"
            unit="mW"
            step={1}
            min={LASER_POWER_RANGE_MW[0]}
            max={LASER_POWER_RANGE_MW[1]}
            placeholder="unknown"
            value={component.powerMw}
            onChange={(next) => onUpdate({ powerMw: clamp(next, LASER_POWER_RANGE_MW) })}
            onClear={() => onUpdate({ powerMw: undefined })}
          />
          <SliderField
            label="Linear polarization"
            value={fieldValue(component, "polarizationAngleDeg")}
            display={`${fieldValue(component, "polarizationAngleDeg")}°`}
            range={[0, 180]}
            step={0.5}
            onBegin={onCheckpoint}
            onChange={(next) => onUpdate({ polarizationAngleDeg: next }, false)}
          />
          <ColorField label="Light colour" value={laserLightColor(component)} onChange={(next) => onUpdate({ lightColor: next })} />
          <NumberField
            label="Built-in path"
            unit="mm"
            step={50}
            min={INTERNAL_PATH_RANGE_MM[0]}
            max={INTERNAL_PATH_RANGE_MM[1]}
            placeholder="none"
            value={component.internalPathMm}
            onChange={(next) => onUpdate({ internalPathMm: clamp(next, INTERNAL_PATH_RANGE_MM) })}
            onClear={() => onUpdate({ internalPathMm: undefined })}
          />
          <NumberField
            label="Waist radius"
            unit="mm"
            step={0.1}
            decimals={3}
            min={BEAM_WAIST_RANGE_MM[0]}
            max={BEAM_WAIST_RANGE_MM[1]}
            title="The 1/e² intensity radius of the beam at its waist"
            value={fieldValue(component, "beamWaistMm")}
            onChange={(next) => onUpdate({ beamWaistMm: clamp(next, BEAM_WAIST_RANGE_MM) })}
          />
          <NumberField
            label="Waist position"
            unit="mm"
            step={10}
            min={BEAM_WAIST_OFFSET_RANGE_MM[0]}
            max={BEAM_WAIST_OFFSET_RANGE_MM[1]}
            title="From the output face to the waist: positive is downstream, negative is inside the laser"
            value={fieldValue(component, "beamWaistOffsetMm")}
            onChange={(next) => onUpdate({ beamWaistOffsetMm: clamp(next, BEAM_WAIST_OFFSET_RANGE_MM) })}
          />
          <NumberField
            label="Wavelength"
            unit="nm"
            step={5}
            decimals={0}
            min={BEAM_WAVELENGTH_RANGE_NM[0]}
            max={BEAM_WAVELENGTH_RANGE_NM[1]}
            title="In vacuum. It sets how fast the beam spreads; the drawn colour is separate"
            value={fieldValue(component, "beamWavelengthNm")}
            onChange={(next) => onUpdate({ beamWavelengthNm: clamp(next, BEAM_WAVELENGTH_RANGE_NM) })}
          />
          <NumberField
            label="M²"
            unit=""
            step={0.1}
            decimals={2}
            min={BEAM_M2_RANGE[0]}
            max={BEAM_M2_RANGE[1]}
            value={fieldValue(component, "beamM2")}
            onChange={(next) => onUpdate({ beamM2: clamp(next, BEAM_M2_RANGE) })}
          />
          <p className="builderInspector__hint">
            Rayleigh range {Math.round(gaussianFromLaser(laserBeam(component)).rayleighMm)} mm
          </p>
        </InspectorSection>
      ) : null}
      {["waveplate", "polarizer", "beam-splitter", "faraday-rotator", "lens"].includes(component.type) ? (
        <InspectorSection title="Optics">
          {component.type === "waveplate" || component.type === "polarizer" ? (
            <SliderField
              label={component.type === "waveplate" ? "Fast axis" : "Transmission axis"}
              value={toYawPitchRollDeg(component.orientation).rollDeg}
              display={`${toYawPitchRollDeg(component.orientation).rollDeg.toFixed(1)}°`}
              range={component.type === "waveplate" ? [-90, 90] : [-180, 180]}
              step={0.5}
              onBegin={onCheckpoint}
              onChange={(rollDeg) =>
                onUpdate({ orientation: fromYawPitchRollDeg({ ...toYawPitchRollDeg(component.orientation), rollDeg }) }, false)
              }
            />
          ) : null}
          {component.type === "beam-splitter" ? (
            <label className="builderField">
              <span className="builderField__label">Optical rule</span>
              <span className="builderField__control">
                <select
                  value={fieldValue(component, "cubeMode")}
                  onChange={(event) => onUpdate({ cubeMode: event.target.value as "non-polarizing" | "polarizing" })}
                >
                  <option value="non-polarizing">Non-polarizing · 50/50</option>
                  <option value="polarizing">Polarizing · P through, S reflected</option>
                </select>
              </span>
            </label>
          ) : null}
          {component.type === "faraday-rotator" ? (
            <SliderField
              label="Polarization rotation"
              value={fieldValue(component, "faradayAngleDeg")}
              display={`${fieldValue(component, "faradayAngleDeg")}°`}
              range={[-90, 90]}
              step={1}
              onBegin={onCheckpoint}
              onChange={(next) => onUpdate({ faradayAngleDeg: next }, false)}
            />
          ) : null}
          {component.type === "lens" ? (
            <>
              <div className="builderChoice" role="group" aria-label="Lens shape">
                {LENS_SHAPES.map((shape) => (
                  <button
                    key={shape.value}
                    type="button"
                    className="builderButton"
                    aria-pressed={fieldValue(component, "lensShape") === shape.value}
                    onClick={() => onUpdate({ lensShape: shape.value })}
                  >
                    {shape.label}
                  </button>
                ))}
              </div>
              <NumberField
                label="Focal length"
                unit="mm"
                step={5}
                min={FOCAL_LENGTH_RANGE_MM[0]}
                max={FOCAL_LENGTH_RANGE_MM[1]}
                value={fieldValue(component, "focalLength")}
                onChange={(next) => onUpdate({ focalLength: clamp(next, FOCAL_LENGTH_RANGE_MM) })}
              />
            </>
          ) : null}
        </InspectorSection>
      ) : null}
      {component.type === "mirror-mount" ? (
        <InspectorSection title="Polarization" collapsed>
          <SliderField
            label="S/P phase"
            value={fieldValue(component, "mirrorPhaseDeg")}
            display={`${fieldValue(component, "mirrorPhaseDeg")}°`}
            range={[-180, 180]}
            step={1}
            onBegin={onCheckpoint}
            onChange={(next) => onUpdate({ mirrorPhaseDeg: next }, false)}
          />
        </InspectorSection>
      ) : null}
      {component.type === "aom" ? (
        <InspectorSection title="Diffraction">
          <SliderField
            label="Efficiency"
            value={fieldValue(component, "aomEfficiency")}
            display={`${Math.round(fieldValue(component, "aomEfficiency") * 100)}%`}
            range={AOM_EFFICIENCY_RANGE}
            step={0.01}
            onBegin={onCheckpoint}
            onChange={(next) => onUpdate({ aomEfficiency: next }, false)}
          />
          <SliderField
            label="Order angle"
            value={fieldValue(component, "aomOrderAngleDeg")}
            display={`${fieldValue(component, "aomOrderAngleDeg").toFixed(1)}°`}
            range={AOM_ORDER_ANGLE_RANGE_DEG}
            step={0.1}
            onBegin={onCheckpoint}
            onChange={(next) => onUpdate({ aomOrderAngleDeg: next }, false)}
          />
        </InspectorSection>
      ) : null}
      {component.type === "delay-line" ? (
        <InspectorSection title="Delay">
          <DelayFields component={component} onUpdate={onUpdate} onCheckpoint={onCheckpoint} />
        </InspectorSection>
      ) : null}
      {["laser-source", "particle", "objective", "block", "cavity"].includes(component.type) ? (
        <InspectorSection title="Dimensions">
          {component.type === "laser-source" ? (
            <>
              <NumberField
                label="Body length"
                unit="mm"
                step={2}
                min={LASER_LENGTH_RANGE_MM[0]}
                max={LASER_LENGTH_RANGE_MM[1]}
                value={fieldValue(component, "laserLength")}
                onChange={(next) => onUpdate({ laserLength: clamp(next, LASER_LENGTH_RANGE_MM) })}
              />
            </>
          ) : null}
          {component.type === "particle" ? (
            <>
              <SliderField
                label="Radius"
                value={fieldValue(component, "particleRadius")}
                display={`${fieldValue(component, "particleRadius").toFixed(1)} mm`}
                range={PARTICLE_RADIUS_RANGE_MM}
                step={0.5}
                onBegin={onCheckpoint}
                onChange={(next) => onUpdate({ particleRadius: next }, false)}
              />
            </>
          ) : null}
          {component.type === "objective" ? (
            <>
              <NumberField
                label="Length"
                unit="mm"
                step={2}
                min={OBJECTIVE_LENGTH_RANGE_MM[0]}
                max={OBJECTIVE_LENGTH_RANGE_MM[1]}
                value={fieldValue(component, "objectiveLength")}
                onChange={(next) => onUpdate({ objectiveLength: clamp(next, OBJECTIVE_LENGTH_RANGE_MM) })}
              />
            </>
          ) : null}
          {component.type === "block" ? (
            <>
              <label className="builderField">
                <span className="builderField__label">Symbol</span>
                <span className="builderField__control">
                  <select
                    value={component.symbol ?? ""}
                    onChange={(event) => {
                      const symbol = event.target.value || undefined;
                      const defaultSize = !component.size || component.size.every((side, index) => side === BLOCK_SIZE_MM[index]);
                      const size = symbol === "scope" ? SCOPE_BLOCK_SIZE_MM : SYMBOL_BLOCK_SIZE_MM;
                      onUpdate(
                        symbol && defaultSize
                          ? {
                              symbol: symbol as BuilderComponent["symbol"],
                              size: [...size] as Vec3,
                              color: component.color === DEFAULT_BLOCK_COLOR ? undefined : component.color,
                              position: [component.position[0], size[1] / 2, component.position[2]],
                            }
                          : { symbol: symbol as BuilderComponent["symbol"] },
                      );
                    }}
                  >
                    <option value="">Plain block</option>
                    {BLOCK_SYMBOLS.map((symbol) => (
                      <option key={symbol} value={symbol}>
                        {BLOCK_SYMBOL_LABELS[symbol]}
                      </option>
                    ))}
                  </select>
                </span>
              </label>
              <div className="builderFieldRow">
                {(["Length", "Height", "Width"] as const).map((name, axisIndex) => {
                  const size = blockSize(component);
                  return (
                    <NumberField
                      key={name}
                      label={name === "Height" ? "Body height" : name}
                      unit="mm"
                      step={1}
                      value={size[axisIndex]}
                      onChange={(next) => {
                        const nextSize = [...size] as Vec3;
                        nextSize[axisIndex] = clamp(next, BLOCK_SIZE_RANGE_MM);
                        onUpdate({ size: nextSize });
                      }}
                    />
                  );
                })}
              </div>
            </>
          ) : null}
          {component.type === "cavity" ? (
            <NumberField
              label="Length"
              unit="mm"
              step={5}
              min={CAVITY_LENGTH_RANGE_MM[0]}
              max={CAVITY_LENGTH_RANGE_MM[1]}
              value={fieldValue(component, "cavityLength")}
              onChange={(next) => onUpdate({ cavityLength: clamp(next, CAVITY_LENGTH_RANGE_MM) })}
            />
          ) : null}
        </InspectorSection>
      ) : null}
      {Boolean(host) ||
      component.type === "translation-stage" ||
      component.type === "sample" ||
      (STAGE_MOUNTABLE_TYPES.has(component.type) && components.some((part) => part.type === "translation-stage")) ? (
        <InspectorSection title="Mounting">
          {host ? (
            <div className="builderInspector__host">
              <span>
                Inside <strong>{componentDisplayName(host)}</strong>
              </span>
              <button type="button" className="builderButton" onClick={() => onUpdate({ host: undefined })}>
                Take out
              </button>
            </div>
          ) : null}
          {component.type === "translation-stage" ? (
            <div className="builderInspector__host">
              <span>
                Mounted part: <strong>{mountedPart ? componentDisplayName(mountedPart) : "None"}</strong>
              </span>
              {mountedPart ? (
                <>
                  <button type="button" className="builderButton" onClick={() => onSelectComponent(mountedPart.id)}>
                    Select
                  </button>
                  <button type="button" className="builderButton" onClick={() => onUpdateOther(mountedPart.id, { mountStage: undefined })}>
                    Detach
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
          {component.type === "translation-stage" && !mountedPart ? (
            <p className="builderInspector__hint">Ctrl/⌘ click a compatible optic to select both, then press Mount.</p>
          ) : null}
          {component.type === "translation-stage" ? (
            <div className="builderField">
              <span className="builderField__label" id={`stage-axes-${component.id}`}>
                Axes
              </span>
              <div className="builderChoice builderChoice--three" role="group" aria-labelledby={`stage-axes-${component.id}`}>
                {(["x", "y", "z"] as const).map((axis: StageAxis) => {
                  const selected = stageAxes(component);
                  const next = toggleStageAxis(selected, axis);
                  return (
                    <button
                      key={axis}
                      type="button"
                      className="builderButton"
                      aria-pressed={selected.includes(axis)}
                      disabled={next === selected}
                      onClick={() => onUpdate({ stageAxes: next === "xy" ? undefined : next })}
                    >
                      {axis.toUpperCase()}
                    </button>
                  );
                })}
              </div>
              <p className="builderInspector__hint">X and Y run across the table; Z stands upright.</p>
            </div>
          ) : null}
          {STAGE_MOUNTABLE_TYPES.has(component.type) && components.some((part) => part.type === "translation-stage") ? (
            <div className="builderField">
              <span className="builderField__label">Mount on stage</span>
              <span className="builderField__control">
                <select
                  aria-label="Mount on stage"
                  value={component.mountStage ?? ""}
                  onChange={(event) => onUpdate({ mountStage: event.target.value || undefined })}
                >
                  <option value="">None</option>
                  {components
                    .filter((part) => part.type === "translation-stage")
                    .map((stage) => {
                      const taken = components.some((part) => part.id !== component.id && part.mountStage === stage.id);
                      return (
                        <option key={stage.id} value={stage.id} disabled={taken}>
                          {componentDisplayName(stage)}
                        </option>
                      );
                    })}
                </select>
              </span>
              {component.mountStage ? (
                <button type="button" className="builderButton" onClick={() => onSelectComponent(component.mountStage!)}>
                  Select stage
                </button>
              ) : null}
            </div>
          ) : null}
          {component.type === "sample" ? (
            <>{!component.mountStage ? <SampleStageFields component={component} onUpdate={onUpdate} /> : null}</>
          ) : null}
        </InspectorSection>
      ) : null}
      {component.type === "cavity" ? (
        <InspectorSection title="Mode">
          <LightFields component={component} onUpdate={onUpdate} />
        </InspectorSection>
      ) : null}
      {MOUNTED_TYPES.has(component.type) ||
      (hasStage(component) && !component.mountStage) ||
      ["sample", "particle", "block", "objective", "photodiode", "delay-line"].includes(component.type) ||
      Boolean(DEFAULT_HOUSING_COLORS[component.type]) ? (
        <InspectorSection title="Appearance" collapsed>
          {MOUNTED_TYPES.has(component.type) ? (
            <label className="builderField">
              <span className="builderField__label">Mount colour</span>
              <span className="builderField__control builderField__control--color">
                <input
                  type="color"
                  value={component.color ?? DEFAULT_MOUNT_COLOR}
                  onChange={(event) => onUpdate({ color: event.target.value })}
                />
                <span className="builderReadout">{component.color ?? DEFAULT_MOUNT_COLOR}</span>
              </span>
            </label>
          ) : null}
          {hasStage(component) && !component.mountStage ? (
            <StageColorField component={component} onUpdate={onUpdate} onCheckpoint={onCheckpoint} />
          ) : null}
          {component.type === "sample" ? (
            <>
              <label className="builderField">
                <span className="builderField__label">Colour</span>
                <span className="builderField__control builderField__control--color">
                  <input
                    type="color"
                    value={component.color ?? DEFAULT_SAMPLE_COLOR}
                    onChange={(event) => onUpdate({ color: event.target.value })}
                  />
                  <span className="builderReadout">{component.color ?? DEFAULT_SAMPLE_COLOR}</span>
                </span>
              </label>
              <SliderField
                label="Opacity"
                value={fieldValue(component, "opacity")}
                display={`${Math.round(fieldValue(component, "opacity") * 100)}%`}
                range={SAMPLE_OPACITY_RANGE}
                step={0.05}
                onBegin={onCheckpoint}
                onChange={(next) => onUpdate({ opacity: next }, false)}
              />
            </>
          ) : null}
          {component.type === "particle" ? (
            <>
              <ColorField label="Colour" value={component.color ?? DEFAULT_PARTICLE_COLOR} onChange={(color) => onUpdate({ color })} />
            </>
          ) : null}
          {component.type === "block" ? (
            <>
              <ColorField
                label="Colour"
                value={component.color ?? (component.symbol ? palette.body : DEFAULT_BLOCK_COLOR)}
                onChange={(color) => onUpdate({ color })}
              />
            </>
          ) : null}
          {component.type === "objective" ? (
            <>
              <ColorField
                label="Barrel colour"
                value={component.color ?? DEFAULT_OBJECTIVE_COLOR}
                onChange={(color) => onUpdate({ color })}
              />
            </>
          ) : null}
          {component.type === "photodiode" ? (
            <ColorField label="Dome colour" value={component.color ?? DEFAULT_PHOTODIODE_COLOR} onChange={(color) => onUpdate({ color })} />
          ) : null}
          {DEFAULT_HOUSING_COLORS[component.type] ? (
            <ColorField
              label="Housing colour"
              value={component.color ?? DEFAULT_HOUSING_COLORS[component.type]!}
              onChange={(color) => onUpdate({ color })}
            />
          ) : null}
          {component.type === "delay-line" ? <LightFields component={component} onUpdate={onUpdate} /> : null}
        </InspectorSection>
      ) : null}
      {component.type === "periscope" || component.type === "monitor" ? null : <InspectorSection title="3D orientation" collapsed>
        <PitchRollRows
          component={component}
          omitRoll={component.type === "waveplate" || component.type === "polarizer"}
          onChange={(orientation) => onUpdate({ orientation })}
        />
      </InspectorSection>}
      {liveLight.length > 0 && component.type !== "monitor" ? (
        <InspectorSection title="Live light" collapsed>
          <div className="builderField" aria-label="Live light">
            {liveLight.map(({ laserId, segment }, index) => (
              <p className="builderInspector__hint" key={`${laserId}-${segment.routeId}-${index}`}>
                {componentDisplayName(componentById(components, laserId) ?? component)}
                {component.type === "beam-splitter" ? ` · ${segment.arm}` : ""}: {Math.round(segment.power * 100)}% ·{" "}
                {segment.field && segment.direction ? polarizationLabel(segment.field, segment.direction) : "polarization unavailable"}
                {beamRadiusLabel(segmentRadiusMm(segment, outgoingLight.length ? "start" : "end"))}
              </p>
            ))}
          </div>
        </InspectorSection>
      ) : null}
      {component.type === "sample" ? (
        <>
          {/* inline style: the Tabletop's button class is for <button>, and this one is a link */}
          <Link
            href="/builder/thinfilm"
            className="builderButton"
            style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }}
          >
            Open in Thin Film
          </Link>
        </>
      ) : null}
      {groupsField}
    </div>
  );
}

/**
 * Several parts at once. They turn, copy and delete together, and share the
 * fields that mean the same for each: height while they all stand at one
 * (and none sits in a host, which sets its particle's), and the mount colour
 * of those held in a mount.
 */
export function GroupInspector({
  selected,
  allComponents,
  onRotate,
  onDuplicate,
  onDelete,
  selectMore,
  onToggleSelectMore,
  onSetHeight,
  onSetMountColor,
  onSetStageMount,
  group,
  canGroup,
  onGroup,
  onUngroup,
  onSetGroupColor,
  onCheckpoint,
  groupsMenu,
}: {
  selected: BuilderComponent[];
  allComponents: BuilderComponent[];
  onRotate: (direction: 1 | -1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  selectMore: boolean;
  onToggleSelectMore: () => void;
  onSetHeight: (height: number) => void;
  onSetMountColor: (color: string) => void;
  onSetStageMount: (opticId: string, stageId: string | undefined) => void;
  /** the group these parts are, exactly, if any: Ungroup in place of Group */
  group: Group | null;
  /** false while a tool (a beam, a frame, a part to place) holds the table, as for ⌘G */
  canGroup: boolean;
  /** ⌘G's own action */
  onGroup: () => void;
  onUngroup: (id: string) => void;
  /** unrecorded: a pick is made one undo step by onCheckpoint at its start */
  onSetGroupColor: (id: string, color: string) => void;
  onCheckpoint: () => void;
  /** the Add to group menu */
  groupsMenu?: ReactNode;
}) {
  const height = selected[0].position[1];
  const sharedHeight = selected.every((component) => component.position[1] === height && !component.host);
  const ranges = selected.map((component) => heightRange(component.type));
  const min = Math.min(...ranges.map(([low]) => low));
  const max = Math.max(...ranges.map(([, high]) => high));
  const mounted = selected.filter((component) => MOUNTED_TYPES.has(component.type));
  const mountColors = new Set(mounted.map((component) => component.color ?? DEFAULT_MOUNT_COLOR));
  const selectedStage = selected.length === 2 ? selected.find((component) => component.type === "translation-stage") : undefined;
  const selectedOptic = selected.length === 2 ? selected.find((component) => STAGE_MOUNTABLE_TYPES.has(component.type)) : undefined;
  const pairAttached = selectedOptic?.mountStage === selectedStage?.id;
  const stageTaken = selectedStage && allComponents.some((component) => component.id !== selectedOptic?.id && component.mountStage === selectedStage.id);

  return (
    <div className="builderInspector">
      <div className="builderInspector__head">
        <h2>{selected.length} parts selected</h2>
        <HeadTurn onRotate={onRotate} selectMore={selectMore} onToggleSelectMore={onToggleSelectMore} />
        <IconButton icon="duplicate" label="Duplicate (D)" onClick={onDuplicate} />
        <IconButton icon="trash" label="Delete (Delete)" onClick={onDelete} />
      </div>
      <InspectorSection title="Placement">
        <div className="builderInspector__turn">
          <span>Rotate about their centre</span>
          <span className="builderInspector__rotate">
            <IconButton icon="rotateLeft" label="Rotate −15° (Shift R)" onClick={() => onRotate(-1)} />
            <IconButton icon="rotateRight" label="Rotate +15° (R)" onClick={() => onRotate(1)} />
          </span>
        </div>
        {sharedHeight ? (
          <NumberField
            key={selected.map((component) => component.id).join()}
            label="Height"
            unit="mm"
            step={5}
            min={min}
            max={max}
            title={`Optical centre above the breadboard, ${min}–${max} mm; each part stops at its own limits`}
            value={height}
            onChange={onSetHeight}
          />
        ) : null}
      </InspectorSection>
      {selectedStage && selectedOptic ? (
        <InspectorSection title="Mounting">
          <div className="builderInspector__turn">
            <span>Optic on stage</span>
            <button
              type="button"
              className="builderButton"
              disabled={!canGroup || Boolean(stageTaken)}
              title={
                stageTaken
                  ? "This stage already carries another optic"
                  : pairAttached
                    ? "Detach the optic from this stage"
                    : "Mount the optic on this stage"
              }
              onClick={() => onSetStageMount(selectedOptic.id, pairAttached ? undefined : selectedStage.id)}
            >
              {pairAttached ? "Detach" : "Mount"}
            </button>
          </div>
        </InspectorSection>
      ) : null}
      {mounted.length || group ? (
        <InspectorSection title="Appearance" collapsed>
          {mounted.length ? (
            <ColorField
              label={mounted.length === selected.length ? "Mount colour" : `Mount colour (${mounted.length} of ${selected.length})`}
              value={mounted[0].color ?? DEFAULT_MOUNT_COLOR}
              readout={mountColors.size > 1 ? "mixed" : undefined}
              onChange={onSetMountColor}
            />
          ) : null}
          {group ? (
            <ColorField
              key={group.id}
              label="Group colour"
              title={`${group.name}'s colour, as in the Groups box`}
              value={group.color}
              onBegin={onCheckpoint}
              onChange={(color) => onSetGroupColor(group.id, color)}
            />
          ) : null}
        </InspectorSection>
      ) : null}
      <InspectorSection title="Groups">
        <div className="builderInspector__turn">
          {group ? (
            <>
              <span className="builderInspector__group">
                <span className="builderBeamRow__dot" style={{ background: group.color }} />
                <strong>{group.name}</strong>
              </span>
              <button
                type="button"
                className="builderButton"
                title={`Ungroup ${group.name}; its parts stay on the table`}
                disabled={!canGroup}
                onClick={() => onUngroup(group.id)}
              >
                Ungroup
              </button>
            </>
          ) : (
            <>
              <span>Keep them together</span>
              <button
                type="button"
                className="builderButton"
                title="Group the selection (⌘G)"
                aria-keyshortcuts="Meta+G Control+G"
                disabled={!canGroup}
                onClick={onGroup}
              >
                Group
              </button>
            </>
          )}
        </div>
        {groupsMenu}
      </InspectorSection>
    </div>
  );
}

function ColorField({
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

export function BeamInspector({
  beam,
  components,
  tracedLengthMm,
  pinned = false,
  onUpdate,
  onCheckpoint,
  onDelete,
  addingStops,
  onToggleAddStops,
}: {
  beam: Beam;
  components: BuilderComponent[];
  tracedLengthMm?: number;
  pinned?: boolean;
  onUpdate: (patch: Partial<Omit<Beam, "id">>, record?: boolean) => void;
  onCheckpoint: () => void;
  onDelete: () => void;
  /** clicking parts on the canvas inserts them into the beam */
  addingStops: boolean;
  onToggleAddStops: () => void;
}) {
  const measured = measureBeam(components, beam);
  const { laserInternalMm: insideLaser, delayLineMm: inDelayLines } = measured;
  const length = tracedLengthMm ?? measured.lengthMm;
  const timeOfFlightPs = lengthToPicoseconds(length);
  const width = beam.width ?? BEAM_WIDTH_MM;
  const opacity = beam.opacity ?? 1;

  return (
    <div className="builderInspector">
      <div className="builderInspector__head">
        <h2>{pinned ? "Pinned route" : "Beam"}</h2>
        <IconButton icon="trash" label={pinned ? "Unpin route" : "Delete beam"} onClick={onDelete} />
      </div>
      <label className="builderField">
        <span className="builderField__label">Name</span>
        <span className="builderField__control">
          <input
            type="text"
            value={beam.label ?? ""}
            placeholder={`${beam.path.length}-stop beam`}
            onChange={(event) => onUpdate({ label: event.target.value, inheritLabel: undefined })}
          />
        </span>
      </label>
      {beam.parentId ? (
        <button
          type="button"
          className="builderBranchInherit"
          aria-pressed={Boolean(beam.inheritLabel)}
          onClick={() =>
            onUpdate({ inheritLabel: beam.inheritLabel ? undefined : true, label: beam.inheritLabel ? beam.label : undefined })
          }
        >
          {beam.inheritLabel ? "Name from parent" : "Use parent name"}
        </button>
      ) : null}
      <InspectorSection title="Route">
        <EditableStopList components={components} path={beam.path} onChange={(path) => onUpdate({ path })} />
        <button type="button" className="builderButton" aria-pressed={addingStops} onClick={onToggleAddStops}>
          {addingStops ? "Done adding stops" : "Add stops"}
        </button>
      </InspectorSection>
      <InspectorSection title="Measurements">
        <dl className="builderMetrics">
          <div>
            <dt>{tracedLengthMm === undefined ? "Drawn length" : "Traced length"}</dt>
            <dd>{Math.round(length)} mm</dd>
          </div>
          <div>
            <dt>Time of flight</dt>
            <dd>{timeOfFlightPs.toFixed(1)} ps</dd>
          </div>
        </dl>
        {insideLaser > 0 ? <p className="builderInspector__hint">Includes {Math.round(insideLaser)} mm inside the laser.</p> : null}
        {inDelayLines > 0 ? <p className="builderInspector__hint">Includes {Math.round(inDelayLines)} mm in delay lines.</p> : null}
      </InspectorSection>
      <InspectorSection title="Appearance" collapsed>
        <BeamSwatches value={beam.color} onChange={(color) => onUpdate({ color, inheritColor: undefined })} />
        {beam.parentId ? (
          <div className="builderBranchInheritActions">
            <button
              type="button"
              className="builderBranchInherit"
              aria-pressed={Boolean(beam.inheritColor)}
              onClick={() => onUpdate({ inheritColor: beam.inheritColor ? undefined : true, color: beam.color })}
            >
              {beam.inheritColor ? "Colour from parent" : "Use parent colour"}
            </button>
            <button
              type="button"
              className="builderBranchInherit"
              aria-pressed={Boolean(beam.inheritHidden)}
              onClick={() => onUpdate({ inheritHidden: beam.inheritHidden ? undefined : true, hidden: beam.hidden })}
            >
              {beam.inheritHidden ? "Visibility from parent" : "Use parent visibility"}
            </button>
          </div>
        ) : null}
        <SliderField
          label="Width"
          value={width}
          display={`${width.toFixed(1)} mm`}
          range={BEAM_WIDTH_RANGE_MM}
          step={0.5}
          onBegin={onCheckpoint}
          onChange={(next) => onUpdate({ width: next }, false)}
        />
        <SliderField
          label="Opacity"
          value={opacity}
          display={`${Math.round(opacity * 100)}%`}
          range={BEAM_OPACITY_RANGE}
          step={0.05}
          onBegin={onCheckpoint}
          onChange={(next) => onUpdate({ opacity: next }, false)}
        />
        <div className="builderField">
          <span className="builderField__label" id={`arrow-${beam.id}`}>Direction arrow</span>
          <div className="builderChoice" role="group" aria-labelledby={`arrow-${beam.id}`}>
            <button
              type="button"
              className="builderButton"
              aria-pressed={beam.arrows !== false}
              onClick={() => onUpdate({ arrows: undefined })}
            >
              On
            </button>
            <button type="button" className="builderButton" aria-pressed={beam.arrows === false} onClick={() => onUpdate({ arrows: false })}>
              Off
            </button>
          </div>
        </div>
        <p className="builderInspector__hint">Off also leaves the beam as its soft glow, with no bright core.</p>
      </InspectorSection>
    </div>
  );
}

export function BeamDraftInspector({
  draft,
  color,
  components,
  onColorChange,
  onFinish,
  onUndoStep,
  onCancel,
}: {
  draft: string[];
  color: string;
  components: BuilderComponent[];
  onColorChange: (color: string) => void;
  onFinish: () => void;
  onUndoStep: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="builderInspector">
      <div className="builderInspector__head">
        <h2>New beam</h2>
        <span className="builderReadout">
          {draft.length} {draft.length === 1 ? "stop" : "stops"}
        </span>
      </div>
      <BeamSwatches value={color} onChange={onColorChange} />
      {draft.length ? (
        <StopList components={components} path={draft} />
      ) : (
        <p className="builderInspector__hint">Click parts in order.</p>
      )}
      <div className="builderInspector__actions">
        <button type="button" className="builderButton builderButton--primary" onClick={onFinish} disabled={draft.length < 2}>
          Finish
        </button>
        <button type="button" className="builderButton" onClick={onUndoStep} disabled={!draft.length}>
          Undo stop
        </button>
        <button type="button" className="builderButton" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

type ConnectionPatch = Partial<Omit<Connection, "id">>;

/** Picoseconds under a nanosecond, nanoseconds above. */
function formatDelay(picoseconds: number): string {
  return picoseconds < 1000 ? `${picoseconds.toFixed(1)} ps` : `${(picoseconds / 1000).toFixed(2)} ns`;
}

function KindChoice({ value, onChange }: { value: ConnectionKind; onChange: (kind: ConnectionKind) => void }) {
  return (
    <div className="builderChoice" role="group" aria-label="Fibre or cable">
      {CONNECTION_KIND_IDS.map((kind) => (
        <button
          key={kind}
          type="button"
          className="builderButton"
          aria-pressed={value === kind}
          onClick={() => onChange(kind)}
        >
          {CONNECTION_KINDS[kind].label}
        </button>
      ))}
    </div>
  );
}

function endName(components: BuilderComponent[], id: string): string {
  const component = componentById(components, id);
  return component ? componentDisplayName(component) : "—";
}

export function ConnectionInspector({
  connection,
  components,
  onUpdate,
  onDelete,
}: {
  connection: Connection;
  components: BuilderComponent[];
  onUpdate: (patch: ConnectionPatch) => void;
  onDelete: () => void;
}) {
  const spec = CONNECTION_KINDS[connection.kind];
  const delay = connectionDelayPs(connection);

  return (
    <div className="builderInspector">
      <div className="builderInspector__head">
        <h2>{spec.label}</h2>
        <IconButton icon="trash" label={`Delete ${spec.label.toLowerCase()} (Delete)`} onClick={onDelete} />
      </div>
      <label className="builderField">
        <span className="builderField__label">Label</span>
        <span className="builderField__control">
          <input type="text" value={connection.label ?? ""} onChange={(event) => onUpdate({ label: event.target.value })} />
        </span>
      </label>
      <InspectorSection title="Connection">
        <p className="builderInspector__hint">
          From <strong>{endName(components, connection.from)}</strong> to <strong>{endName(components, connection.to)}</strong>
        </p>
        <p className="builderInspector__hint">Drag the tube or its middle handle to move its route around components.</p>
        <button
          type="button"
          className="builderButton"
          disabled={!connection.routeOffsetMm}
          onClick={() => onUpdate({ routeOffsetMm: undefined })}
        >
          Reset route
        </button>
        <KindChoice value={connection.kind} onChange={(kind) => onUpdate(switchConnectionKind(connection, kind))} />
      </InspectorSection>
      <InspectorSection title="Delay">
        <div className="builderFieldRow">
          <NumberField
            label="Length"
            unit="m"
            step={0.1}
            min={0}
            decimals={2}
            placeholder="unknown"
            value={connection.lengthM}
            onChange={(metres) => onUpdate({ lengthM: clamp(metres, CONNECTION_LENGTH_RANGE_M) })}
            onClear={() => onUpdate({ lengthM: undefined })}
          />
          <NumberField
            // remount on a kind switch: the field is a different quantity then
            key={connection.kind}
            label={spec.index.label}
            unit=""
            step={spec.index.step}
            min={spec.index.range[0]}
            max={spec.index.range[1]}
            decimals={Math.round(-Math.log10(spec.index.step))}
            value={connectionIndex(connection)}
            onChange={(next) => onUpdate({ [spec.index.key]: clamp(next, spec.index.range) })}
          />
        </div>
        {delay === undefined ? null : (
          <dl className="builderMetrics">
            <div>
              <dt>Delay</dt>
              <dd>{formatDelay(delay)}</dd>
            </div>
          </dl>
        )}
      </InspectorSection>
      <InspectorSection title="Appearance" collapsed>
        <ColorField label="Colour" value={connection.color} onChange={(color) => onUpdate({ color })} />
      </InspectorSection>
    </div>
  );
}

export function ConnectionDraftInspector({
  kind,
  from,
  components,
  onKindChange,
  onCancel,
}: {
  kind: ConnectionKind;
  /** the part clicked first, once there is one */
  from: string | null;
  components: BuilderComponent[];
  onKindChange: (kind: ConnectionKind) => void;
  onCancel: () => void;
}) {
  return (
    <div className="builderInspector">
      <div className="builderInspector__head">
        <h2>New {CONNECTION_KINDS[kind].label.toLowerCase()}</h2>
      </div>
      <KindChoice value={kind} onChange={onKindChange} />
      <p className="builderInspector__hint">
        {from ? (
          <>
            From <strong>{endName(components, from)}</strong>
          </>
        ) : (
          "Click two parts."
        )}
      </p>
      <div className="builderInspector__actions">
        <button type="button" className="builderButton" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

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

/**
 * The groups a part, a frame or a selection is in, and an Add to group menu:
 * a row per group in the setup, with its colour and name, ticked when it holds
 * the whole selection (a dash when it holds some). Pressing a row puts the
 * selection in or takes it out, and the menu stays open for the next. Esc, Tab
 * or a press outside closes it; the arrows, Home and End move through it.
 * Nothing when the setup has no groups.
 */
export function GroupsMenu({
  groups,
  memberIds,
  onChange,
}: {
  groups: Group[];
  memberIds: string[];
  onChange: (groupId: string, isMember: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLButtonElement>('[role="menuitemcheckbox"]')?.focus();
    const onDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  if (groups.length === 0) return null;

  const held = groups.filter((group) => membership(group, memberIds) !== "none");
  const summary = held.length === 0 ? "In no group" : held.length === 1 ? held[0].name : `${held.length} groups`;

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = [...(listRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemcheckbox"]') ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const focus = (index: number) => items[(index + items.length) % items.length]?.focus();
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focus(at + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        focus(at - 1);
        break;
      case "Home":
        event.preventDefault();
        focus(0);
        break;
      case "End":
        event.preventDefault();
        focus(items.length - 1);
        break;
      case "Escape":
        // the table's own Esc would deselect
        event.preventDefault();
        event.stopPropagation();
        close();
        break;
      case "Tab":
        setOpen(false);
        break;
      default:
        break;
    }
  };

  return (
    <div className="builderGroupsMenu" ref={rootRef}>
      <div className="builderInspector__turn">
        <span className="builderGroupsMenu__summary" title={held.map((group) => group.name).join(", ") || undefined}>
          {held.length ? (
            <span className="builderGroupsMenu__dots" aria-hidden="true">
              {held.slice(0, 5).map((group) => (
                <span key={group.id} className="builderBeamRow__dot" style={{ background: group.color }} />
              ))}
            </span>
          ) : null}
          <span className="builderGroupsMenu__text">{summary}</span>
        </span>
        <button
          ref={triggerRef}
          type="button"
          className="builderButton builderGroupsMenu__trigger"
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          onClick={() => setOpen((current) => !current)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" && !open) {
              event.preventDefault();
              setOpen(true);
            } else if (event.key === "Escape" && open) {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            }
          }}
        >
          Add to group
          <Icon name="chevron" size={14} />
        </button>
      </div>
      {open ? (
        <div
          ref={listRef}
          id={menuId}
          role="menu"
          aria-label="Groups"
          className="builderGroupsMenu__list"
          onKeyDown={onMenuKeyDown}
        >
          {groups.map((group) => {
            const state = membership(group, memberIds);
            return (
              <button
                key={group.id}
                type="button"
                role="menuitemcheckbox"
                tabIndex={-1}
                aria-checked={state === "all" ? true : state === "some" ? "mixed" : false}
                className="builderGroupsMenu__item"
                onClick={() => onChange(group.id, joinsOnToggle(group, memberIds))}
              >
                <span className="builderBeamRow__dot" style={{ background: group.color }} />
                <span className="builderGroupsMenu__name">{group.name}</span>
                <span className="builderGroupsMenu__mark" aria-hidden="true">
                  {state === "all" ? <Icon name="check" size={16} /> : state === "some" ? <Icon name="dash" size={16} /> : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/**
 * A branch of traced light under Beam drawing v2 (#463). Lasers on and off
 * replace pinning, so a branch is selected by clicking its light; a hide,
 * colour or name set here is saved as a Beam along where the branch goes.
 */
export function BranchInspector({
  route,
  components,
  laserColor,
  onOverride,
  onCheckpoint,
  onReset,
}: {
  route: LightRoute;
  components: BuilderComponent[];
  laserColor: string;
  onOverride: (patch: Partial<Omit<Beam, "id">>, record?: boolean) => void;
  onCheckpoint: () => void;
  onReset: () => void;
}) {
  const beam = route.beam;
  const laserName = endName(components, route.laserId);
  const endLabel = route.endId ? endName(components, route.endId) : "open light";
  const hidden = Boolean(beam?.hidden);

  return (
    <div className="builderInspector">
      <div className="builderInspector__head">
        <h2>Branch</h2>
        <IconButton
          icon={hidden ? "eyeOff" : "eye"}
          label={hidden ? "Show this branch" : "Hide this branch"}
          active={hidden}
          onClick={() => onOverride({ hidden: hidden ? undefined : true, inheritHidden: undefined })}
        />
      </div>
      <p className="builderInspector__hint">{laserName} → {endLabel}</p>
      <label className="builderField">
        <span className="builderField__label">Name</span>
        <span className="builderField__control">
          <input
            type="text"
            value={beam?.label ?? ""}
            placeholder={`${laserName} → ${endLabel}`}
            onFocus={onCheckpoint}
            onChange={(event) => onOverride({ label: event.target.value || undefined, inheritLabel: undefined }, false)}
          />
        </span>
      </label>
      <InspectorSection title="Measurements">
        <dl className="builderMetrics">
          <div>
            <dt>Traced length</dt>
            <dd>{Math.round(route.lengthMm)} mm</dd>
          </div>
          <div>
            <dt>Time of flight</dt>
            <dd>{lengthToPicoseconds(route.lengthMm).toFixed(1)} ps</dd>
          </div>
          <div>
            <dt>Power</dt>
            <dd>{formatPowerShare(route.power)} of the laser</dd>
          </div>
        </dl>
      </InspectorSection>
      <InspectorSection title="Colour">
        <BeamSwatches value={beam?.color ?? laserColor} onChange={(color) => onOverride({ color, inheritColor: undefined })} />
      </InspectorSection>
      {beam ? (
        <button type="button" className="builderButton" onClick={onReset}>
          Reset to the laser&apos;s light
        </button>
      ) : null}
    </div>
  );
}

function formatPowerShare(share: number): string {
  const percent = share * 100;
  return `${percent >= 10 ? Math.round(percent) : Number(percent.toPrecision(2))}%`;
}
