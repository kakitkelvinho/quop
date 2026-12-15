"use client";

// The kind-specific rows of a component's inspector: periscope, delay line, light, stage and sample stage.

import { useRef, useEffect } from "react";
import { useScenePalette } from "@/components/builder/scene-theme";
import {
  type BuilderComponent, periscopeRiseMm, PERISCOPE_RISE_RANGE_MM, clamp, PERISCOPE_TURN_RANGE_DEG,
  periscopeTurnDeg, componentById, periscopeHeightGapMm, referencePoint, delaySetting,
  DELAY_MIN_PATH_RANGE_MM, DELAY_TRAVEL_RANGE_MM, fieldValue,
} from "@/components/builder/types";
import { ColorField, type ComponentPatch, NumberField, Slider } from "@/components/builder/inspector-fields";

/** A periscope's Rise and Turn. Turn is set by the aim while there is one. */
export function PeriscopeFields({ component, onUpdate, onCheckpoint }: {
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
export function PeriscopeReflectionNotes({ component, components, onUpdate }: {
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

/**
 * A delay line's minimum delay, its travel, and how far its stage has
 * travelled, typed or on a slider, with the path a beam through it gains:
 * the minimum delay and twice the position.
 */
export function DelayFields({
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
export function LightFields({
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
export function StageColorField({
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
export function SampleStageFields({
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
