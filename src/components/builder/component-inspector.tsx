"use client";

// The inspector for one selected component.

import Link from "next/link";
import type { ReactNode } from "react";
import { useKeyHints } from "@/components/builder/use-key-hints";
import { Icon, IconButton } from "@/components/builder/builder-icons";
import { useScenePalette } from "@/components/builder/scene-theme";
import { rotate, toYawPitchRollDeg, fromYawPitchRollDeg } from "@/components/builder/quaternion";
import { gaussianFromLaser } from "@/components/builder/gaussian-beam";
import { type AimStatus, canAim } from "@/components/builder/aim-settling";
import { readMonitor } from "@/components/builder/monitor";
import { MonitorView } from "@/components/builder/monitor-view";
import { polarizationLabel } from "@/components/builder/polarization";
import { type TraceResult, segmentRadiusMm } from "@/components/builder/trace-scene";
import {
  type LensShape, type BuilderComponent, type ComponentType, COMPONENT_SPECS, componentById, type Vec3, componentTag,
  componentDisplayName, laserLightColor, yawOf, withYaw, LASER_POWER_RANGE_MW, clamp, fieldValue,
  INTERNAL_PATH_RANGE_MM, BEAM_WAIST_RANGE_MM, BEAM_WAIST_OFFSET_RANGE_MM, BEAM_WAVELENGTH_RANGE_NM,
  BEAM_M2_RANGE, laserBeam, FOCAL_LENGTH_RANGE_MM, AOM_EFFICIENCY_RANGE, DOUBLING_EFFICIENCY_RANGE, lightColorOf, AOM_ORDER_ANGLE_RANGE_DEG,
  LASER_LENGTH_RANGE_MM, PARTICLE_RADIUS_RANGE_MM, OBJECTIVE_LENGTH_RANGE_MM, BLOCK_SIZE_MM,
  SCOPE_BLOCK_SIZE_MM, SYMBOL_BLOCK_SIZE_MM, DEFAULT_BLOCK_COLOR, BLOCK_SYMBOLS, BLOCK_SYMBOL_LABELS,
  blockSize, BLOCK_SIZE_RANGE_MM, CAVITY_LENGTH_RANGE_MM, STAGE_MOUNTABLE_TYPES, type StageAxis, stageAxes,
  toggleStageAxis, MOUNTED_TYPES, hasStage, DEFAULT_HOUSING_COLORS, DEFAULT_MOUNT_COLOR,
  DEFAULT_SAMPLE_COLOR, SAMPLE_OPACITY_RANGE, DEFAULT_PARTICLE_COLOR, DEFAULT_OBJECTIVE_COLOR,
  DEFAULT_PHOTODIODE_COLOR,
} from "@/components/builder/types";
import {
  ColorField, type ComponentPatch, HeadTurn, HeightField, InspectorSection, NumberField, PitchRollRows,
  SliderField, YawRow,
} from "@/components/builder/inspector-fields";
import {
  DelayFields, LightFields, PeriscopeFields, PeriscopeReflectionNotes, SampleStageFields, StageColorField,
} from "@/components/builder/component-inspector-fields";

const LENS_SHAPES: { value: LensShape; label: string }[] = [
  { value: "plano-convex", label: "Plano-convex" },
  { value: "biconvex", label: "Biconvex" },
];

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

/** The parts whose optical axis is set by rolling them, and what that axis is called. */
const ROLL_AXIS_LABELS: Partial<Record<ComponentType, string>> = {
  waveplate: "Fast axis",
  "quarter-waveplate": "Fast axis",
  polarizer: "Transmission axis",
  "nonlinear-crystal": "Doubling axis",
};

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
  const keys = useKeyHints();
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
        {canAim(component) && onFlipAim ? (
          <button type="button" className="builderButton builderInspector__flip" title={component.type === "periscope" ? "Turn the top mirror a step (F)" : "Reflect to the other side (F)"} onClick={onFlipAim}>
            <Icon name="flip" />
            {component.type === "periscope" ? "Turn" : "Flip"}
            {keys ? <kbd>F</kbd> : null}
          </button>
        ) : null}
        <HeadTurn
          onRotate={onRotate}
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
            laserColor={(id) => lightColorOf(components, id)}
            laserPowerMw={(id) => componentById(components, id)?.powerMw}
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
              {pickingAim ? (keys ? "Picking… (Esc to cancel)" : "Cancel picking") : "Pick on table"}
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
          <div className="builderField">
            <span className="builderField__label" id={`laser-on-${component.id}`}>Laser</span>
            <div className="builderChoice" role="group" aria-labelledby={`laser-on-${component.id}`}>
              <button type="button" className="builderButton" aria-pressed={component.on !== false} onClick={() => onUpdate({ on: undefined })}>
                On
              </button>
              <button type="button" className="builderButton" aria-pressed={component.on === false} onClick={() => onUpdate({ on: false })}>
                Off
              </button>
            </div>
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
      {["waveplate", "quarter-waveplate", "nonlinear-crystal", "dichroic-mirror", "polarizer", "beam-splitter", "faraday-rotator", "lens"].includes(component.type) ? (
        <InspectorSection title="Optics">
          {component.type === "dichroic-mirror" ? (
            <>
              <NumberField
                label="Cutoff"
                unit="nm"
                step={10}
                min={BEAM_WAVELENGTH_RANGE_NM[0]}
                max={BEAM_WAVELENGTH_RANGE_NM[1]}
                value={fieldValue(component, "dichroicCutoffNm")}
                onChange={(next) => onUpdate({ dichroicCutoffNm: clamp(next, BEAM_WAVELENGTH_RANGE_NM) })}
              />
              <label className="builderField">
                <span className="builderField__label">Optical rule</span>
                <span className="builderField__control">
                  <select
                    value={fieldValue(component, "dichroicPasses")}
                    onChange={(event) => onUpdate({ dichroicPasses: event.target.value as "longer" | "shorter" })}
                  >
                    <option value="longer">Longer passes, shorter reflects</option>
                    <option value="shorter">Shorter passes, longer reflects</option>
                  </select>
                </span>
              </label>
            </>
          ) : null}
          {component.type === "nonlinear-crystal" ? (
            <>
              <SliderField
                label="Doubling efficiency"
                value={fieldValue(component, "doublingEfficiency")}
                display={`${Math.round(fieldValue(component, "doublingEfficiency") * 100)}%`}
                range={DOUBLING_EFFICIENCY_RANGE}
                step={0.01}
                onBegin={onCheckpoint}
                onChange={(next) => onUpdate({ doublingEfficiency: next }, false)}
              />
              <ColorField label="Doubled light" value={fieldValue(component, "doubledColor")} onChange={(next) => onUpdate({ doubledColor: next })} />
            </>
          ) : null}
          {ROLL_AXIS_LABELS[component.type] ? (
            <SliderField
              label={ROLL_AXIS_LABELS[component.type]!}
              value={toYawPitchRollDeg(component.orientation).rollDeg}
              display={`${toYawPitchRollDeg(component.orientation).rollDeg.toFixed(1)}°`}
              range={component.type === "polarizer" ? [-180, 180] : [-90, 90]}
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
      {component.type === "d-mirror" ? (
        <InspectorSection title="Straight edge">
          <div className="builderChoice" role="group" aria-label="Straight edge, seen facing the glass">
            {([1, -1] as const).map((side) => (
              <button
                key={side}
                type="button"
                className="builderButton"
                aria-pressed={fieldValue(component, "edgeSide") === side}
                onClick={() => onUpdate({ edgeSide: side })}
              >
                {side === 1 ? "Left" : "Right"}
              </button>
            ))}
          </div>
          <p className="builderInspector__hint">Seen facing the glass. Light passes freely on this side.</p>
        </InspectorSection>
      ) : null}
      {component.type === "mirror-mount" || component.type === "d-mirror" || component.type === "dichroic-mirror" ? (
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
          omitRoll={component.type in ROLL_AXIS_LABELS}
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
