"use client";

// The inspector for a beam, one being drawn, and a branch of traced light.

import { useRef, useEffect, useState } from "react";
import { IconButton } from "@/components/builder/builder-icons";
import { measureBeam } from "@/components/builder/beam-measurement";
import { useKeyHints } from "@/components/builder/use-key-hints";
import { useRowDrag } from "@/components/builder/use-row-drag";
import type { LightRoute } from "@/components/builder/trace-routes";
import {
  type BuilderComponent, componentById, componentDisplayName, moveStopTo, removeStop, BEAM_COLORS, type Beam,
  lengthToPicoseconds, BEAM_WIDTH_MM, BEAM_WIDTH_RANGE_MM, BEAM_OPACITY_RANGE,
} from "@/components/builder/types";
import { InspectorSection, SliderField } from "@/components/builder/inspector-fields";
import { endName } from "@/components/builder/connection-inspector";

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

export function BeamInspector({
  beam,
  components,
  tracedLengthMm,
  onUpdate,
  onCheckpoint,
  onDelete,
  addingStops,
  onToggleAddStops,
}: {
  beam: Beam;
  components: BuilderComponent[];
  tracedLengthMm?: number;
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
        <h2>Beam</h2>
        <IconButton icon="trash" label="Delete beam" onClick={onDelete} />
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
  const keys = useKeyHints();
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
        <p className="builderInspector__hint">{keys ? "Click" : "Tap"} parts in order.</p>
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

/**
 * A branch of traced light (#463). Lasers on and off
 * replace pinning, so a branch is selected by clicking its light; a hide,
 * colour or name set here is saved as a Beam along where the branch goes.
 */
export function BranchInspector({
  route,
  components,
  laserColor,
  onOverride,
  onReset,
}: {
  route: LightRoute;
  components: BuilderComponent[];
  laserColor: string;
  onOverride: (patch: Partial<Omit<Beam, "id">>, record?: boolean) => void;
  onReset: () => void;
}) {
  const beam = route.beam;
  // one visit to the Name field is one undo step, recorded by its first change
  const naming = useRef(false);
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
            onChange={(event) => {
              onOverride({ label: event.target.value || undefined, inheritLabel: undefined }, !naming.current);
              naming.current = true;
            }}
            onBlur={() => {
              naming.current = false;
            }}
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
        </dl>
        {/* as on a real table: brightness says roughly how much light runs here, a meter says how much */}
        <p className="builderInspector__hint">Its brightness shows its power; drop a Monitor on it to read the number.</p>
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
