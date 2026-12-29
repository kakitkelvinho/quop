"use client";

import { Html } from "@react-three/drei";
import { type Group, Mesh, MeshPhysicalMaterial, type Material } from "three";
import { type ReactNode, memo, useMemo, useRef, useLayoutEffect, useCallback } from "react";
import { type ThreeEvent, useThree } from "@react-three/fiber";
import type { ScenePalette } from "@/components/builder/scene-theme";
import { fromYawDeg } from "@/components/builder/quaternion";
import { mirrorSupport } from "@/components/builder/mirror-support";
import { componentStandMatrix } from "@/components/builder/component-stand";
import { TabletopLabel } from "@/components/builder/tabletop-labels";
import { TraceRing } from "@/components/builder/theme-space-parts";
import {
  type BuilderComponent, type ComponentType, laserLightColor, laserLengthMm, fieldValue,
  DEFAULT_SAMPLE_COLOR, DEFAULT_PARTICLE_COLOR, blockSize, yawOf, delayRailMm, delayArmMm, periscopeRiseMm,
  periscopeTurnDeg, stageAxes, componentTop, componentRadius, componentReferenceX, componentDisplayName,
} from "@/components/builder/types";
import { PLATE_ROSE, Stand, StandTransform, type ModelProps, MountedOnStage, PostsVisible, SpaceRendering } from "@/components/builder/model-kit";
import { LaserSource } from "@/components/builder/model-lasers";
import { Aom, DichroicMirror, Eom, FiberCollimator, NonlinearCrystal, Filter, Iris, Lens, Objective, Waveplate } from "@/components/builder/model-optics";
import {
  BeamSplitter, DelayLine, DMirror, FaradayIsolator, FaradayRotator, MirrorMount, Periscope,
} from "@/components/builder/model-steering";
import { Cavity, innerLight, Particle, PaulTrap, Sample } from "@/components/builder/model-samples";
import {
  BeamBlock, CameraBody, GenericBlock, MonitorCard, Photodiode, SinglePhotonDetector, Spectrometer,
  TimeTagger,
} from "@/components/builder/model-detectors";
import { standaloneStageHeight, TranslationStage } from "@/components/builder/model-stages";

function SelectionRing({ radius, color }: { radius: number; color: string }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.6, 0]}>
      <ringGeometry args={[radius, radius + 3, 48]} />
      <meshBasicMaterial
        color={color}
        transparent
        opacity={0.9}
        depthWrite={false}
      />
    </mesh>
  );
}

function HoverRing({ radius, color }: { radius: number; color: string }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.4, 0]}>
      <ringGeometry args={[radius, radius + 1.6, 48]} />
      <meshBasicMaterial
        color={color}
        transparent
        opacity={0.45}
        depthWrite={false}
      />
    </mesh>
  );
}

/** Small index chip shown on a component while a beam is being drawn. */
function BeamOrderBadge({ order, height }: { order: number; height: number }) {
  // Two things this Html must not do: scale with distance (distanceFactor is a
  // perspective idea — under an orthographic camera it inflates the element to
  // thousands of pixels), and swallow pointer events (drei's wrapper div sits
  // over the canvas and would eat every click meant for a part; the
  // builderHtmlLayer class disables that).
  return (
    <Html
      position={[0, height + 26, 0]}
      center
      zIndexRange={[0, 0]}
      className="builderHtmlLayer"
    >
      <span className="builderOrderBadge">{order}</span>
    </Html>
  );
}

/** how much of a faded part's opacity is left */
const FADED_OPACITY = 0.18;

export type ComponentMeshProps = {
  component: BuilderComponent;
  palette: ScenePalette;
  selected: boolean;
  hovered: boolean;
  showLabel: boolean;
  /** draw posts, risers and post adapters (the view's posts toggle) */
  showPosts: boolean;
  /** 1-based position in the beam currently being drawn, if any */
  beamOrder?: number;
  /** a connection leaves from this part's stub, so the stub is not drawn */
  stubTaken?: boolean;
  /** the standalone stage carrying this optic, if any */
  mountedStage?: BuilderComponent;
  /** drawn faint, as a member of a faded group */
  faded?: boolean;
  /**
   * Handed the part's id, so one stable handler serves every part and a
   * part re-renders only when its own props change.
   */
  onPointerDown: (id: string, event: ThreeEvent<PointerEvent>) => void;
  onPointerOver: (id: string, event: ThreeEvent<PointerEvent>) => void;
  onPointerOut: (id: string, event: ThreeEvent<PointerEvent>) => void;
};

/**
 * What decides which meshes a part's model mounts: everything about it but
 * where it stands on the table. Most rotations reuse the meshes; a Mirror's
 * tilt changes its support bracket, so its orientation belongs in the signature.
 */
function modelSignature(
  component: BuilderComponent,
  showPosts: boolean,
  stubTaken: boolean,
  mountedHeight: number | null,
): string {
  const placed = { ...component, position: component.position[1], orientation: component.symbol || component.type === "mirror-mount" ? component.orientation : undefined };
  return JSON.stringify([placed, showPosts, stubTaken, mountedHeight]);
}

/** What a model is drawn from beyond the component itself. */
type ModelContext = {
  modelProps: ModelProps;
  /** a connection leaves from the part's stub, so the stub is not drawn */
  stubTaken: boolean;
};

/**
 * Each kind's 3D model. A Record, so a kind added to ComponentType without
 * a model here fails to compile rather than drawing nothing.
 */
const COMPONENT_MODELS: Record<
  ComponentType,
  (component: BuilderComponent, context: ModelContext) => ReactNode
> = {
  "laser-source": (component, { modelProps }) => <LaserSource {...modelProps} light={laserLightColor(component)} length={laserLengthMm(component)} on={component.on !== false} />,
  "fiber-collimator": (_, { modelProps, stubTaken }) => (
    <FiberCollimator {...modelProps} stub={!stubTaken} />
  ),
  "mirror-mount": (component, { modelProps }) => <MirrorMount {...modelProps} orientation={component.orientation} />,
  "d-mirror": (component, { modelProps }) => <DMirror {...modelProps} edgeSide={fieldValue(component, "edgeSide")} />,
  "dichroic-mirror": (_, { modelProps }) => <DichroicMirror {...modelProps} />,
  "beam-splitter": (_, { modelProps }) => <BeamSplitter {...modelProps} />,
  lens: (component, { modelProps }) => (
    <Lens
      {...modelProps}
      shape={fieldValue(component, "lensShape")}
      focalLength={fieldValue(component, "focalLength")}
    />
  ),
  waveplate: (_, { modelProps }) => <Waveplate {...modelProps} />,
  "quarter-waveplate": (_, { modelProps }) => <Waveplate {...modelProps} tint={PLATE_ROSE} />,
  polarizer: (_, { modelProps }) => <Waveplate {...modelProps} />,
  filter: (_, { modelProps }) => <Filter {...modelProps} />,
  iris: (_, { modelProps }) => <Iris {...modelProps} />,
  sample: (component, { modelProps: { palette, axis } }) => (
    <Sample
      palette={palette}
      axis={axis}
      stage={component.sampleStage ?? "below"}
      left={component.sampleStageLeft === true}
      stageColor={component.stageColor ?? palette.stage}
      color={component.color ?? DEFAULT_SAMPLE_COLOR}
      opacity={fieldValue(component, "opacity")}
    />
  ),
  "paul-trap": (_, { modelProps }) => <PaulTrap {...modelProps} />,
  cavity: (component, { modelProps }) => (
    <Cavity
      {...modelProps}
      length={fieldValue(component, "cavityLength")}
      light={innerLight(component)}
    />
  ),
  particle: (component, { modelProps: { axis } }) => (
    <Particle
      axis={axis}
      color={component.color ?? DEFAULT_PARTICLE_COLOR}
      radius={fieldValue(component, "particleRadius")}
    />
  ),
  photodiode: (_, { modelProps, stubTaken }) => <Photodiode {...modelProps} stub={!stubTaken} />,
  "beam-block": (_, { modelProps }) => <BeamBlock {...modelProps} />,
  monitor: (_, { modelProps }) => <MonitorCard {...modelProps} />,
  objective: (component, { modelProps }) => (
    <Objective
      {...modelProps}
      length={fieldValue(component, "objectiveLength")}
      stageColor={component.stageColor ?? modelProps.palette.stage}
    />
  ),
  block: (component, { modelProps }) => (
    <GenericBlock {...modelProps} size={blockSize(component)} symbol={component.symbol} yaw={yawOf(component)} />
  ),
  aom: (_, { modelProps }) => <Aom {...modelProps} />,
  "nonlinear-crystal": (_, { modelProps }) => <NonlinearCrystal {...modelProps} />,
  eom: (_, { modelProps }) => <Eom {...modelProps} />,
  "faraday-isolator": (_, { modelProps }) => <FaradayIsolator {...modelProps} />,
  "faraday-rotator": (_, { modelProps }) => <FaradayRotator {...modelProps} />,
  "delay-line": (component, { modelProps }) => (
    <DelayLine
      {...modelProps}
      rail={delayRailMm(component)}
      arm={delayArmMm(component)}
      light={innerLight(component)}
    />
  ),
  periscope: (component, { modelProps }) => (
    <Periscope {...modelProps} riseMm={periscopeRiseMm(component)} turnDeg={periscopeTurnDeg(component)} />
  ),
  "translation-stage": (component, { modelProps: { palette } }) => (
    <Stand><TranslationStage palette={palette} axes={stageAxes(component)} color={component.stageColor ?? palette.stage} standalone /></Stand>
  ),
  camera: (_, { modelProps }) => <CameraBody {...modelProps} />,
  spectrometer: (_, { modelProps }) => <Spectrometer {...modelProps} />,
  "single-photon-detector": (_, { modelProps }) => <SinglePhotonDetector {...modelProps} />,
  "time-tagger": (_, { modelProps }) => <TimeTagger {...modelProps} />,
};

export const ComponentMesh = memo(function ComponentMesh({
  component,
  palette,
  selected,
  hovered,
  showLabel,
  showPosts,
  beamOrder,
  stubTaken = false,
  mountedStage,
  faded = false,
  onPointerDown,
  onPointerOver,
  onPointerOut,
}: ComponentMeshProps) {
  const top = componentTop(component);
  const radius = componentRadius(component);
  const [x, axis, z] = component.position;
  const mountedHeight = mountedStage?.type === "translation-stage" ? standaloneStageHeight(mountedStage) : null;
  const referenceXMm = componentReferenceX(component);
  const standTransform = useMemo(
    () => componentStandMatrix(component.orientation, axis, referenceXMm),
    [component.orientation, axis, referenceXMm],
  );
  const headTransform = useMemo(() => standTransform.clone().invert(), [standTransform]);
  const mirrorFoot = component.type === "mirror-mount" ? mirrorSupport(component.orientation, axis).topMm : undefined;
  const modelProps = useMemo<ModelProps>(
    () => ({ palette, color: component.color, axis }),
    [palette, component.color, axis],
  );

  // Every solid part casts and catches the key light's shadow; glass and the
  // flat selection rings don't (a transmissive optic throwing a solid shadow
  // is exactly the fake look the glass is there to avoid).
  const group = useRef<Group>(null);
  const signature = modelSignature(component, showPosts, stubTaken, mountedHeight);
  useLayoutEffect(() => {
    group.current?.traverse((object) => {
      if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
      const solid =
        !(object.material instanceof MeshPhysicalMaterial) &&
        !object.material.transparent;
      object.castShadow = solid;
      object.receiveShadow = solid;
    });
  }, [signature]);

  // a faded part wears see-through copies of its materials and casts
  // no shadow; the originals come back when it is shown again. Rerun whenever
  // the meshes or their materials may have changed.
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    const root = group.current;
    if (!faded || !root) return;
    const swapped: { mesh: Mesh; material: Material; castShadow: boolean }[] = [];
    root.traverse((object) => {
      if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
      const material = object.material as Material;
      const faint = material.clone();
      faint.transparent = true;
      faint.opacity = material.opacity * FADED_OPACITY;
      faint.depthWrite = false;
      swapped.push({ mesh: object, material, castShadow: object.castShadow });
      object.material = faint;
      object.castShadow = false;
    });
    invalidate();
    return () => {
      for (const { mesh, material, castShadow } of swapped) {
        (mesh.material as Material).dispose();
        mesh.material = material;
        mesh.castShadow = castShadow;
      }
      invalidate();
    };
  }, [faded, signature, modelProps, selected, hovered, invalidate]);

  const { id } = component;
  const partTag = useMemo(() => ({ partId: id }), [id]);
  const handlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => onPointerDown(id, event),
    [id, onPointerDown],
  );
  const handlePointerOver = useCallback(
    (event: ThreeEvent<PointerEvent>) => onPointerOver(id, event),
    [id, onPointerOver],
  );
  const handlePointerOut = useCallback(
    (event: ThreeEvent<PointerEvent>) => onPointerOut(id, event),
    [id, onPointerOut],
  );

  return (
    <SpaceRendering.Provider value={palette.theme === "space"}>
    <PostsVisible.Provider value={showPosts}>
    <StandTransform.Provider value={standTransform}>
    <group
      ref={group}
      userData={partTag}
      // The table frame keeps labels and selection rings level.
      position={[x, axis, z]}
      quaternion={fromYawDeg(yawOf(component))}
      onPointerDown={handlePointerDown}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
    >
      {/* Model coordinates put the optical centre at (referenceXMm, axis, 0). */}
      <group position={[0, -axis, 0]}>
      <group position={[-referenceXMm, 0, 0]}>
        <MountedOnStage.Provider value={mountedHeight}>
          <group name="component-head" matrix={headTransform} matrixAutoUpdate={false}>
          {COMPONENT_MODELS[component.type](component, { modelProps, stubTaken })}
          </group>
        </MountedOnStage.Provider>

        <group position={mirrorFoot ? [mirrorFoot[0], 0, mirrorFoot[2]] : [0, 0, 0]}>
        {hovered && !selected ? (
          palette.trace ? (
            <TraceRing radiusMm={radius} coreMm={0.6} color={palette.trace} opacity={0.45} bloom={false} liftMm={0.4} />
          ) : (
            <HoverRing radius={radius} color={palette.hover} />
          )
        ) : null}
        {selected ? (
          palette.trace ? (
            <TraceRing radiusMm={radius} coreMm={1} color={palette.trace} opacity={0.95} bloom liftMm={0.6} />
          ) : (
            <SelectionRing radius={radius} color={palette.accent} />
          )
        ) : null}
        </group>
        {beamOrder ? (
          <BeamOrderBadge order={beamOrder} height={axis + top} />
        ) : null}

        {showLabel && !component.host ? (
          <TabletopLabel
            id={component.id}
            theme={palette.theme}
            geometryToken={JSON.stringify([signature, component.orientation])}
            selected={selected}
            hovered={hovered}
            faded={faded}
          >
            {componentDisplayName(component)}
          </TabletopLabel>
        ) : null}
      </group>
      </group>
    </group>
    </StandTransform.Provider>
    </PostsVisible.Provider>
    </SpaceRendering.Provider>
  );
});
