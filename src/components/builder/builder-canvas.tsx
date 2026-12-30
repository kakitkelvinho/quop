"use client";

import { Html, Line, OrbitControls } from "@react-three/drei";
import { useThree, type ThreeEvent, useFrame, Canvas } from "@react-three/fiber";
import { EffectComposer, Bloom, N8AO, Vignette } from "@react-three/postprocessing";
import { useRef, useLayoutEffect, useEffect, type ComponentProps, useCallback, useMemo, Fragment } from "react";
import { type Object3D, Raycaster, Vector2, Vector3, NeutralToneMapping, MOUSE, TOUCH } from "three";
import { publishCameraOrientation } from "@/components/builder/camera-orientation";
import { BeamDistances } from "@/components/builder/beam-distances";
import { BLUEPRINT_STYLES, BlueprintPass } from "@/components/builder/blueprint-pass";
import { measureBeam, beamPoints } from "@/components/builder/beam-measurement";
import { TabletopLabels } from "@/components/builder/tabletop-labels";
import { ComponentMesh } from "@/components/builder/component-models";
import type { TraceResult, TraceSegment } from "@/components/builder/trace-scene";
import {
  traceRoutes, branchLegs, legLight, type LightRoute, tracedDistanceLegs, branchSelectionId,
} from "@/components/builder/trace-routes";
import { beamLevel, tubeRings } from "@/components/builder/beam-drawing";
import { leavesFromStub } from "@/components/builder/connection-jacks";
import { type PartGhostAt, PartGhost } from "@/components/builder/part-ghost";
import { PendingPlaceIsland } from "@/components/builder/pending-place-island";
import { type RotationHandleSpec, PartRotationHandle, GroupRotationHandle } from "@/components/builder/rotation-handle";
import { StageHandle } from "@/components/builder/stage-handle";
import { LaserSwitch } from "@/components/builder/laser-switch";
import { ConnectionPath } from "@/components/builder/connection-path";
import { FrameDraft, FrameMesh } from "@/components/builder/frame-mesh";
import HoleGrid from "@/components/builder/hole-grid";
import { FloorArrowMesh } from "@/components/builder/floor-arrow-mesh";
import { type FloorLeg, placeFloorArrows, markerInk } from "@/components/builder/floor-arrows";
import { visibility, isBeamDrawn, isBeamFaded, isFrameDrawn, isConnectionDrawn } from "@/components/builder/groups";
import type { FrameGrip } from "@/components/builder/frame-reshape";
import { type GraphicsQuality, QUALITY_SETTINGS } from "@/components/builder/graphics-quality";
import type { ScenePalette, Lighting } from "@/components/builder/scene-theme";
import {
  type BuilderComponent, type Beam, type Connection, type Frame, type Group, type Vec3, componentById,
  bodyCentre, lightColorOf, referencePoint, componentRadius, BEAM_WIDTH_MM,
} from "@/components/builder/types";
import {
  CameraRig, type CameraView, type Insets, KeepSelectedClear, LabelZoom, OrbitPivot, tablePoint, TwoFingerOrbit,
} from "@/components/builder/canvas-camera";
import {
  BeamHit, BeamPath, beamVectors, FADED_BEAM_FACTOR, GLOW_BLOOM_THRESHOLD, SKETCH_OPACITY, PolarizationMarks, TracedTube, TraceGuides,
} from "@/components/builder/canvas-beams";
import {
  type AoPass, Backdrop, FrameWatcher, Lights, MotionShading, RenderBudget, RingRoom,
} from "@/components/builder/canvas-lighting";
import { TableSurface } from "@/components/builder/canvas-table";
import { PartPress } from "@/components/builder/part-press";
import { nearestPart } from "@/components/builder/part-reach";
import { SlideCamera, SLIDE_CAMERA, type SlideCameraProps } from "@/components/builder/slide-camera";
import { OpeningPicture } from "@/components/builder/opening-picture";
import { GroupOutline } from "@/components/builder/group-outline";

/** the beam-line snap guide lies on the table, just above the grid (0.4 mm) */
const SNAP_GUIDE_Y_MM = 0.8;

/**
 * While something is dragged, each pointer move over the canvas is turned into
 * the table point under it. It listens on the canvas rather than on the table
 * mesh: the part under the pointer stops its hover from propagating, so the
 * table hears no moves until the pointer has left the part it picked up.
 */
function SurfaceDrag({
  dragging,
  onSurfaceDrag,
}: {
  dragging: boolean;
  onSurfaceDrag: BuilderCanvasProps["onSurfaceDrag"];
}) {
  const gl = useThree((state) => state.gl);
  const get = useThree((state) => state.get);
  const latest = useRef(onSurfaceDrag);
  useLayoutEffect(() => {
    latest.current = onSurfaceDrag;
  }, [onSurfaceDrag]);

  useEffect(() => {
    if (!dragging) return;
    const element = gl.domElement;
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const onMove = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, get().camera);
      const point = tablePoint(raycaster.ray);
      if (point) latest.current(point[0], point[1], event);
    };
    element.addEventListener("pointermove", onMove);
    return () => element.removeEventListener("pointermove", onMove);
  }, [dragging, get, gl]);

  return null;
}

export type BuilderCanvasProps = {
  components: BuilderComponent[];
  beams: Beam[];
  trace: TraceResult;
  connections: Connection[];
  frames: Frame[];
  /** a member of hidden groups only is left out of the drawing, and can't be picked */
  groups: Group[];
  /** the group whose row is hovered in the Groups box: its members are ringed in its colour */
  outlinedGroup: Group | null;
  palette: ScenePalette;
  lighting: Lighting;
  quality: GraphicsQuality;
  /** called when orbiting or dragging keeps running slow (see watchFrame); left out, nothing is watched */
  onSlowView?: () => void;
  /** the selected parts; the last is the one the orbit falls back to */
  selection: string[];
  selectedBeamId: string | null;
  hoveredRouteId: string | null;
  /** the one hidden beam drawn as a faint ghost, if any; every other hidden beam is not drawn */
  ghostBeamId: string | null;
  selectedConnectionId: string | null;
  selectedFrameId: string | null;
  /** the one hidden frame drawn as a faint ghost, if any; every other hidden frame is not drawn */
  ghostFrameId: string | null;
  /** the edges of frames take presses: off while placing a part or drawing a beam, connection or frame */
  framesInteractive: boolean;
  /** beams take clicks, as frames' edges do */
  beamsInteractive: boolean;
  /** a click on beams: every beam under the pointer, nearest first */
  onBeamClick: (ids: string[], event: PointerEvent) => void;
  /** the frame being drawn and what the pointer would do, laid over everything; null when none is */
  frameDraft: ComponentProps<typeof FrameDraft> | null;
  hoveredId: string | null;
  beamDraft: string[];
  showLabels: boolean;
  /** label the legs of every shown beam, not only the selected one's */
  showDistances: boolean;
  showGrid: boolean;
  /** draw posts; off, the parts float at their heights over their shadows */
  showPosts: boolean;
  /** Monitors are drawn, and so in a PNG */
  showMonitors: boolean;
  /** Beam drawing v2 (#463): traced light sized by its beam and faded by its power */
  beamsV2: boolean;
  /** the default view: glowing light, no floor arrows or polarization marks */
  targetLook?: boolean;
  /** routes to sketch faintly, as a hovered laser's or Light panel row's; those already drawn as light are skipped */
  sketchRoutes: LightRoute[];
  /** how many times its real radius v2 draws traced light */
  beamSize: number;
  /** Slides: a perspective camera that stands where the slide says, in place of the Tabletop's flat one. Fixed for as long as the canvas lives */
  slideCamera?: Omit<SlideCameraProps, "components" | "frames" | "drawing">;
  view: CameraView;
  fitToken: number;
  /** on a touch screen: what the view is fitted into, and what the controls cover now */
  touchInsets: { fit: Insets; cover: Insets } | null;
  /** Place and Cancel float beside a part that waits for them; a phone has them in its bar */
  placeIsland: boolean;
  dragging: boolean;
  /** the beam line a dragged part is locked onto, drawn faintly while it is */
  snapGuide: [Vec3, Vec3] | null;
  onSurfaceClick: (x: number, z: number, event: PointerEvent) => void;
  /** a finger near the selected part takes it for a drag, as if it had landed on it; true when it does */
  onPressNearSelected: (event: ThreeEvent<PointerEvent>) => boolean;
  /** a press on a part's name */
  onPartPress: (id: string) => void;
  /** the table point under the pointer, mm, on each move while dragging */
  onSurfaceDrag: (x: number, z: number, event: PointerEvent) => void;
  onComponentPointerDown: (id: string, event: ThreeEvent<PointerEvent>) => void;
  onComponentHover: (id: string | null) => void;
  /** the selection's rotation handle, if it gets one */
  rotationHandle: RotationHandleSpec | null;
  onRotationHandlePointerDown: (event: ThreeEvent<PointerEvent>) => void;
  /** the part just picked on a touch screen, which floats Place and Cancel above it (#485) */
  /** the part being placed, where a click would put it; null while the pointer is off the table */
  placeGhost: PartGhostAt | null;
  pendingPlaceId: string | null;
  onPlacePending: () => void;
  onCancelPending: () => void;
  /** absent for a part that reflects nothing */
  onFlipPending?: () => void;
  /** a lone selected delay line, whose carriage gets a handle to slide it, and whether it is sliding now */
  stageHandle: { component: BuilderComponent; sliding: boolean } | null;
  onStageHandlePointerDown: (event: ThreeEvent<PointerEvent>) => void;
  /** a click on a laser's housing switch */
  onToggleLaser: (laserId: string) => void;
  onConnectionPointerDown: (id: string, event: ThreeEvent<PointerEvent>) => void;
  onFramePointerDown: (id: string, event: ThreeEvent<PointerEvent>, grip: FrameGrip) => void;
  onCanvasReady: (handle: CanvasApi) => void;
};

export type CanvasApi = {
  canvas: HTMLCanvasElement;
  /** where a point in the scene, mm, is on screen now, in client pixels */
  project: (point: Vec3) => [number, number];
  /** the table point under a point on screen, in client pixels, as [x, z] mm */
  tableAt: (clientX: number, clientY: number) => [number, number] | null;
  /** the part a press at a point on screen, in client pixels, is for: under it, named by the label there, or within reach */
  partNear: (clientX: number, clientY: number, reach: number) => string | null;
};

/** Hands the camera's turn to the HUD's axis gizmo after every frame drawn. */
function CameraOrientationPublisher() {
  useFrame(({ camera }) => {
    publishCameraOrientation([camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w]);
  });
  return null;
}

/** The part whose name label is at a point: a finger's press goes through the label, so the page can't say. */
function partNamedAt(host: HTMLElement | null, clientX: number, clientY: number): string | null {
  for (const label of host?.querySelectorAll<HTMLElement>("[data-part-id]") ?? []) {
    const { left, right, top, bottom } = label.getBoundingClientRect();
    if (clientX >= left && clientX <= right && clientY >= top && clientY <= bottom) return label.dataset.partId ?? null;
  }
  return null;
}

function CanvasHandle({ onReady }: { onReady: (handle: CanvasApi) => void }) {
  const gl = useThree((state) => state.gl);
  const get = useThree((state) => state.get);
  useEffect(() => {
    const scratch = new Vector3();
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    onReady({
      canvas: gl.domElement,
      project: (point) => {
        const rect = gl.domElement.getBoundingClientRect();
        scratch.set(...point).project(get().camera);
        return [
          rect.left + ((scratch.x + 1) / 2) * rect.width,
          rect.top + ((1 - scratch.y) / 2) * rect.height,
        ];
      },
      tableAt: (clientX, clientY) => {
        const rect = gl.domElement.getBoundingClientRect();
        pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(pointer, get().camera);
        return tablePoint(raycaster.ray);
      },
      partNear: (clientX, clientY, reach) => {
        const { camera, scene } = get();
        const rect = gl.domElement.getBoundingClientRect();
        const parts: Object3D[] = [];
        scene.traverse((object) => {
          if (typeof object.userData.partId === "string") parts.push(object);
        });
        const partAt = (x: number, y: number) => {
          pointer.set(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
          raycaster.setFromCamera(pointer, camera);
          let hit: Object3D | null = raycaster.intersectObjects(parts, true)[0]?.object ?? null;
          while (hit && typeof hit.userData.partId !== "string") hit = hit.parent;
          return hit ? (hit.userData.partId as string) : null;
        };
        return partAt(clientX, clientY) ?? partNamedAt(gl.domElement.parentElement, clientX, clientY) ?? nearestPart(partAt, clientX, clientY, reach);
      },
    });
  }, [get, gl, onReady]);
  return null;
}

export default function BuilderCanvas({
  components,
  beams,
  trace,
  connections,
  frames,
  groups,
  outlinedGroup,
  palette,
  lighting,
  quality,
  onSlowView,
  selection,
  selectedBeamId,
  hoveredRouteId,
  ghostBeamId,
  selectedConnectionId,
  selectedFrameId,
  ghostFrameId,
  framesInteractive,
  beamsInteractive,
  onBeamClick,
  frameDraft,
  hoveredId,
  beamDraft,
  showLabels,
  showDistances,
  showGrid,
  showPosts,
  showMonitors,
  beamsV2,
  targetLook = false,
  sketchRoutes,
  beamSize,
  slideCamera,
  view,
  fitToken,
  touchInsets,
  placeIsland,
  dragging,
  snapGuide,
  onSurfaceClick,
  onPressNearSelected,
  onPartPress,
  onSurfaceDrag,
  onComponentPointerDown,
  onComponentHover,
  rotationHandle,
  onRotationHandlePointerDown,
  placeGhost,
  pendingPlaceId,
  onPlacePending,
  onCancelPending,
  onFlipPending,
  stageHandle,
  onStageHandlePointerDown,
  onToggleLaser,
  onConnectionPointerDown,
  onFramePointerDown,
  onCanvasReady,
}: BuilderCanvasProps) {
  // the orbit pivot: set when an orbit drag starts, cleared by a snap-back
  const pivotRef = useRef<Vector3 | null>(null);
  // The handlers above change with every scene; reading them through a ref
  // keeps the ones handed to each part, frame and connection fixed, so a drag
  // re-renders only what it moves.
  const handlers = useRef({
    onComponentPointerDown,
    onComponentHover,
    onConnectionPointerDown,
    onFramePointerDown,
  });
  useLayoutEffect(() => {
    handlers.current = {
      onComponentPointerDown,
      onComponentHover,
      onConnectionPointerDown,
      onFramePointerDown,
    };
  }, [onComponentPointerDown, onComponentHover, onConnectionPointerDown, onFramePointerDown]);
  const handlePartDown = useCallback((id: string, event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    handlers.current.onComponentPointerDown(id, event);
  }, []);
  const handlePartOver = useCallback((id: string, event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    handlers.current.onComponentHover(id);
  }, []);
  const handlePartOut = useCallback(() => handlers.current.onComponentHover(null), []);
  const handleFrameDown = useCallback(
    (id: string, event: ThreeEvent<PointerEvent>, grip: FrameGrip) => {
      event.stopPropagation();
      handlers.current.onFramePointerDown(id, event, grip);
    },
    [],
  );
  const handleConnectionDown = useCallback(
    (id: string, event: ThreeEvent<PointerEvent>) =>
      handlers.current.onConnectionPointerDown(id, event),
    [],
  );
  const selected = useMemo(() => new Set(selection), [selection]);
  const primary = selection.at(-1);
  const primaryPart = primary ? componentById(components, primary) : undefined;
  const selectedPosition = useMemo(() => (primaryPart ? bodyCentre(primaryPart) : null), [primaryPart]);
  const draftOrder = useMemo(() => {
    const map = new Map<string, number>();
    beamDraft.forEach((id, index) => map.set(id, index + 1));
    return map;
  }, [beamDraft]);
  // the parts whose stub a connection leaves from, which then isn't drawn
  const stubEnds = useMemo(() => {
    const types = new Map(components.map((component) => [component.id, component.type]));
    const ends = new Set<string>();
    for (const { from, to, kind } of connections) {
      for (const id of [from, to]) {
        const type = types.get(id);
        if (type && leavesFromStub(type, kind)) ends.add(id);
      }
    }
    return ends;
  }, [components, connections]);
  // what hidden groups and frames leave in the drawing; hidden parts still
  // count in path lengths and angle mirrors, so only drawing reads this
  const shown = useMemo(() => visibility({ components, frames, groups }), [components, frames, groups]);
  const isTracedBeamDrawn = useCallback((beam: Beam) => isBeamDrawn(beam, shown), [shown]);
  const routes = useMemo(() => traceRoutes(trace, beams), [trace, beams]);
  // blueprint ink draws lines, not light, so it keeps the flat drawing
  const v2Drawing = beamsV2 && palette.theme !== "blueprint";
  // a lit laser draws all its light under v2; a hidden branch only as the ghost of its selection
  const v2Legs = useMemo(() => v2Drawing
    ? branchLegs(routes, (route) => !route.beam || isBeamDrawn(route.beam, shown) || route.beam.id === ghostBeamId)
    : [], [v2Drawing, routes, shown, ghostBeamId]);
  const legColor = useCallback((route: LightRoute, segment: TraceSegment) => {
    const light = legLight(route, segment);
    return "beam" in light ? light.beam.color : lightColorOf(components, light.lightFromId);
  }, [components]);
  const laserPowerMw = useMemo(() => new Map(components
    .filter((part) => part.type === "laser-source" && part.powerMw !== undefined)
    .map((laser) => [laser.id, laser.powerMw as number])), [components]);
  // a dark Beam (its laser is off) is drawn neither as light nor by hand
  const matchedDrawnBeamIds = useMemo(() => new Set([...routes.flatMap((route) => route.beam ? [route.beam.id] : []), ...trace.darkBeamIds ?? []]), [routes, trace]);
  // one list for every drawn Beam, so light running back along another Beam's line steps aside from its arrow too
  const floorArrows = useMemo(() => {
    // the target look shows no direction on the table; a Monitor says which way light crosses it
    if (targetLook) return placeFloorArrows([]);
    const legs: (FloorLeg & { key: string; fade: number; color?: string })[] = [];
    const add = (key: string, points: Vec3[], fade: number, color?: string) => {
      for (let index = 1; index < points.length; index += 1) {
        legs.push({ key: `${key}-${index}`, fromMm: points[index - 1], toMm: points[index], fade, color });
      }
    };
    for (const beam of beams) {
      if (beam.arrows === false || matchedDrawnBeamIds.has(beam.id) || !isBeamDrawn(beam, shown)) continue;
      add(`beam:${beam.id}`, measureBeam(components, beam).points, isBeamFaded(beam, shown) ? FADED_BEAM_FACTOR : 1, beam.color);
    }
    if (v2Drawing) {
      for (const { key, segment, route } of v2Legs) {
        if (route.beam?.arrows === false) continue;
        const fade = route.beam && isBeamFaded(route.beam, shown) ? FADED_BEAM_FACTOR : 1;
        add(`route:${key}`, [segment.fromMm, segment.toMm], fade, legColor(route, segment));
      }
    } else {
      for (const route of routes) {
        const beam = route.beam;
        const reveal = !beam && (hoveredRouteId === route.id || hoveredRouteId === "*");
        if (beam ? beam.arrows === false || !isBeamDrawn(beam, shown) : !reveal) continue;
        const fade = beam && isBeamFaded(beam, shown) ? FADED_BEAM_FACTOR : 1;
        route.segments.forEach((segment, index) => add(`route:${route.id}-${index}`, [segment.fromMm, segment.toMm], fade, legColor(route, segment)));
      }
    }
    if (beamDraft.length >= 2) add("draft", beamPoints(components, beamDraft), 1);
    return placeFloorArrows(legs);
  }, [beams, matchedDrawnBeamIds, shown, components, routes, hoveredRouteId, beamDraft, v2Drawing, v2Legs, legColor, targetLook]);
  // a sketched route already drawn as light needs no sketch: a lit laser's shown branches
  const sketchLegs = useMemo(() => {
    const lit = new Set(routes.map((route) => route.id));
    return branchLegs(sketchRoutes, (route) => !lit.has(route.id) || Boolean(route.beam && !isBeamDrawn(route.beam, shown)));
  }, [sketchRoutes, routes, shown]);
  const traceDistances = useMemo(() => showDistances
    ? tracedDistanceLegs(routes, components)
    : [], [showDistances, routes, components]);
  const shownComponents = useMemo(
    () => components.filter((component) => shown.components.has(component.id) && (showMonitors || component.type !== "monitor")),
    [components, shown, showMonitors],
  );
  const shownFrames = useMemo(() => frames.filter((frame) => isFrameDrawn(frame, shown)), [frames, shown]);
  // a new object whenever the slides' thumbnails no longer show what the canvas draws
  const drawing = useMemo(
    () => ({ components, beams, trace, connections, frames, groups, palette, lighting, quality }),
    [components, beams, trace, connections, frames, groups, palette, lighting, quality],
  );
  const blueprint = palette.theme === "blueprint";
  const blueprintInk = blueprint ? BLUEPRINT_STYLES[palette.mode].ink : undefined;
  const settings = blueprint ? QUALITY_SETTINGS.light : QUALITY_SETTINGS[quality];
  const composerPasses = blueprint && palette.mode === "dark"
    ? "bloom"
    : targetLook && palette.mode === "dark" ? "glow" : settings.effects ? "occlusion" : "none";
  const aoRef = useRef<AoPass>(null);
  const aoPass = useCallback(() => aoRef.current, []);
  return (
    <Canvas
      orthographic={!slideCamera}
      // PCF: three r18x dropped PCFSoftShadowMap (R3F's "soft"); PCF is now the soft one.
      shadows={blueprint ? false : "percentage"}
      frameloop="demand"
      // deep enough for a layout reaching the guard, in any view
      camera={slideCamera ? SLIDE_CAMERA : { position: [1400, 1150, 1400], near: -16000, far: 20000, zoom: 1 }}
      gl={{
        alpha: false,
        // the composer's MSAA smooths the edges; the context's own would pay for it twice
        antialias: false,
        preserveDrawingBuffer: true,
        toneMapping: NeutralToneMapping,
      }}
      dpr={settings.dpr}
    >
      <CanvasHandle onReady={onCanvasReady} />
      <PartPress.Provider value={onPartPress}>
      <CameraOrientationPublisher />
      {/* before the labels, so a zoom sizes them before they are placed */}
      <LabelZoom />
      <TabletopLabels callouts={targetLook}>
      {/* the edge colour, for the instant before the backdrop plane is placed */}
      <color attach="background" args={[palette.backdrop[2]]} />
      {blueprint ? <BlueprintPass style={BLUEPRINT_STYLES[palette.mode]} /> : null}
      {blueprint ? null : <Lights
        palette={palette}
        lighting={lighting}
        components={shownComponents}
        dragging={dragging}
        shadowMapSize={settings.shadowMapSize}
      />}
      {blueprint ? null : <RenderBudget />}
      {!blueprint && onSlowView ? <FrameWatcher dragging={dragging} onSlow={onSlowView} /> : null}
      {blueprint ? null : <MotionShading ao={aoPass} occlusion={palette.occlusion} dragging={dragging} />}
      {blueprint ? null : <RingRoom dark={palette.mode === "dark"} />}
      {blueprint ? null : <Backdrop stops={palette.backdrop} />}

      <TableSurface palette={palette} lighting={lighting} onSurfaceClick={onSurfaceClick} onPressNearSelected={onPressNearSelected} />
      <SurfaceDrag dragging={dragging} onSurfaceDrag={onSurfaceDrag} />

      {/* with no table drawn, the hole grid is the one sign of the breadboard:
          it shows while the toolbar's grid toggle is on, follows the view, and
          fades out away from it */}
      {showGrid ? <HoleGrid palette={palette} /> : null}

      {frames.map((frame) => {
        const drawn = isFrameDrawn(frame, shown);
        const ghost = !drawn && frame.id === ghostFrameId;
        if (!drawn && !ghost) return null;
        return (
          <FrameMesh
            key={frame.id}
            frame={frame}
            selected={frame.id === selectedFrameId}
            // a faded group's frame borrows the hidden frame's ghost look
            ghost={ghost || shown.faded.has(frame.id)}
            showLabel={showLabels}
            interactive={framesInteractive}
            onPointerDown={handleFrameDown}
          />
        );
      })}

      {shownComponents.map((component) => {
        return (
        <ComponentMesh
          key={component.id}
          component={component}
          palette={palette}
          selected={selected.has(component.id)}
          hovered={component.id === hoveredId}
          showLabel={showLabels}
          showPosts={showPosts}
          beamOrder={draftOrder.get(component.id)}
          stubTaken={stubEnds.has(component.id)}
          mountedStage={component.mountStage ? componentById(components, component.mountStage) : undefined}
          faded={shown.faded.has(component.id)}
          onPointerDown={handlePartDown}
          onPointerOver={handlePartOver}
          onPointerOut={handlePartOut}
        />
        );
      })}

      {placeGhost ? <PartGhost at={placeGhost} palette={palette} /> : null}

      {rotationHandle?.kind === "part" ? (
        <PartRotationHandle
          component={rotationHandle.component}
          color={palette.trace ?? palette.accent}
          dark={palette.mode === "dark"}
          rotating={rotationHandle.rotating}
          onPointerDown={onRotationHandlePointerDown}
        />
      ) : rotationHandle?.kind === "group" ? (
        <GroupRotationHandle
          centre={rotationHandle.centre}
          radius={rotationHandle.radius}
          turned={rotationHandle.turned}
          color={palette.trace ?? palette.accent}
          dark={palette.mode === "dark"}
          rotating={rotationHandle.rotating}
          onPointerDown={onRotationHandlePointerDown}
        />
      ) : null}
      {pendingPlaceId !== null && !dragging && placeIsland ? (
        <PendingPlaceIsland
          component={componentById(components, pendingPlaceId)}
          onPlace={onPlacePending}
          onCancel={onCancelPending}
          onFlip={onFlipPending}
        />
      ) : null}
      {beamsInteractive && !blueprint ? shownComponents.filter((part) => part.type === "laser-source").map((laser) => (
        <LaserSwitch key={`switch-${laser.id}`} component={laser} accent={palette.trace ?? palette.accent} bezel={palette.anodise} onToggle={onToggleLaser} />
      )) : null}
      {stageHandle ? (
        <StageHandle
          component={stageHandle.component}
          color={palette.trace ?? palette.accent}
          dark={palette.mode === "dark"}
          sliding={stageHandle.sliding}
          onPointerDown={onStageHandlePointerDown}
        />
      ) : null}

      {beams.map((beam) => {
        const matched = matchedDrawnBeamIds.has(beam.id);
        const drawn = !matched && isBeamDrawn(beam, shown);
        const ghost = !matched && !drawn && beam.id === ghostBeamId;
        if (!drawn && !ghost) return null;
        const points = measureBeam(components, beam).points.map((point) => new Vector3(...point));
        if (points.length < 2) return null;
        const selected = beam.id === selectedBeamId;
        return (
          <Fragment key={beam.id}>
            <BeamPath
              points={points}
              blueprintInk={blueprintInk}
              color={beam.color}
              width={beam.width}
              // a beam through faded parts only fades with them
              opacity={drawn && isBeamFaded(beam, shown) ? (beam.opacity ?? 1) * FADED_BEAM_FACTOR : beam.opacity}
              selected={selected}
              core={beam.arrows !== false}
              ghost={ghost}
            />
            {beamsInteractive ? (
              <BeamHit beamId={beam.id} points={points} width={beam.width ?? BEAM_WIDTH_MM} onClick={onBeamClick} onPressNearSelected={onPressNearSelected} />
            ) : null}
          </Fragment>
        );
      })}

      {v2Drawing ? null : <TraceGuides trace={trace} beams={beams} components={components} blueprintInk={blueprintInk} />}
      {targetLook ? null : <PolarizationMarks trace={trace} beams={beams} components={components} isDrawn={isTracedBeamDrawn} blueprintInk={blueprintInk} />}
      {v2Drawing ? sketchLegs.map(({ key, segment, route }) => <BeamPath
        key={`sketch-${key}`}
        points={[new Vector3(...segment.fromMm), new Vector3(...segment.toMm)]}
        blueprintInk={blueprintInk}
        color={legColor(route, segment)}
        opacity={SKETCH_OPACITY}
        core={false}
        selected
      />) : null}
      {v2Drawing ? v2Legs.map(({ key, segment, route }) => {
        const beam = route.beam;
        const ghost = Boolean(beam?.hidden && beam.id === ghostBeamId);
        const fade = beam && isBeamFaded(beam, shown) ? FADED_BEAM_FACTOR : 1;
        const selectionId = branchSelectionId(route);
        const laserMw = laserPowerMw.get(route.laserId);
        const level = beamLevel(laserMw === undefined ? undefined : laserMw * segment.power, segment.power);
        return (
          <Fragment key={key}>
            <TracedTube
              fromMm={segment.fromMm}
              toMm={segment.toMm}
              rings={tubeRings(segment.gaussian, Math.hypot(...segment.toMm.map((value, axis) => value - segment.fromMm[axis])), beamSize)}
              color={legColor(route, segment)}
              opacity={level.opacity * fade}
              haloStrength={level.halo}
              glowStrength={level.glow}
              selected={selectionId === selectedBeamId}
              core={beam ? beam.arrows !== false : true}
              ghost={ghost}
              labelsAvoid
              glow={targetLook ? palette.mode : undefined}
            />
            {beamsInteractive ? (
              <BeamHit beamId={selectionId} points={[new Vector3(...segment.fromMm), new Vector3(...segment.toMm)]} width={BEAM_WIDTH_MM} onClick={onBeamClick} onPressNearSelected={onPressNearSelected} />
            ) : null}
          </Fragment>
        );
      }) : routes.flatMap((route) => {
        const beam = route.beam;
        const ghost = Boolean(beam?.hidden && beam.id === ghostBeamId);
        const reveal = !beam && (hoveredRouteId === route.id || hoveredRouteId === "*");
        if ((beam && !isBeamDrawn(beam, shown) && !ghost) || (!beam && !reveal)) return [];
        return route.segments.map((segment, index) => <BeamPath
          key={`${route.id}-${index}`}
          points={[new Vector3(...segment.fromMm), new Vector3(...segment.toMm)]}
          blueprintInk={blueprintInk}
          color={legColor(route, segment)}
          width={beam?.width}
          opacity={beam && isBeamFaded(beam, shown) ? (beam.opacity ?? 1) * FADED_BEAM_FACTOR : beam?.opacity}
          core={beam ? beam.arrows !== false : false}
          selected={beam?.id === selectedBeamId || reveal}
          ghost={ghost}
          labelsAvoid={!reveal}
        />);
      })}

      {floorArrows.map(({ leg, arrow }) => (
        <FloorArrowMesh key={leg.key} arrow={arrow} ink={!blueprintInk && leg.color ? markerInk(leg.color, palette.marker) : palette.marker} fade={leg.fade} />
      ))}

      {traceDistances.map((leg, index) => <BeamDistances
        key={`${leg.fromId}-${leg.toId}-${index}`}
        points={[new Vector3(...leg.fromMm), new Vector3(...leg.toMm)]}
        lengths={[leg.lengthMm]}
        color={blueprintInk ?? palette.accent}
        width={BEAM_WIDTH_MM}
      />)}

      {beamDraft.length >= 2 ? (
        <BeamPath
          points={beamVectors(components, beamDraft)}
          blueprintInk={blueprintInk}
          color={palette.accent}
          labelsAvoid={false}
        />
      ) : null}

      {frameDraft ? <FrameDraft {...frameDraft} /> : null}

      {outlinedGroup ? <GroupOutline group={outlinedGroup} components={components} frames={frames} /> : null}

      {snapGuide ? (
        // Laid on the table under the beam, not along it, where the beam's own
        // tube would hide it, and drawn over the posts so it reads from above.
        <Line
          points={snapGuide.map(([x, , z]): Vec3 => [x, SNAP_GUIDE_Y_MM, z])}
          color={palette.accent}
          lineWidth={1.5}
          transparent
          opacity={0.85}
          dashed
          dashSize={10}
          gapSize={6}
          depthTest={false}
          renderOrder={3}
        />
      ) : null}

      {connections.filter((connection) => isConnectionDrawn(connection, shown)).map((connection) => (
        <ConnectionPath
          key={connection.id}
          connection={connection}
          from={componentById(components, connection.from)}
          to={componentById(components, connection.to)}
          selected={connection.id === selectedConnectionId}
          showLabel={showLabels}
          onPointerDown={handleConnectionDown}
        />
      ))}

      <OrbitControls
        makeDefault
        enabled={slideCamera?.steerable ?? true}
        // A drag stills the controls without disabling them: disabled, they ignore a finger that
        // presses a part, so when a second finger turns the drag into a view gesture they track
        // that finger alone, as a one-finger pan, and the view slides under a twist.
        enableRotate={!dragging}
        // a turntable: it orbits all the way round, but never under the table
        maxPolarAngle={Math.PI / 2 - 0.05}
        enableZoom={!dragging}
        // the wheel zooms toward the point under the cursor
        zoomToCursor
        enablePan={!dragging}
        zoomSpeed={0.9}
        minZoom={0.2}
        maxZoom={14}
        // the same limits for the slides' camera, which moves instead of zooming
        minDistance={slideCamera ? 60 : 0}
        maxDistance={slideCamera ? 20000 : Infinity}
        // left pans; Shift + left orbits (the controls' own modifier swap),
        // which is the one orbit a Magic Mouse can make. Middle and right orbit.
        mouseButtons={{
          LEFT: MOUSE.PAN,
          MIDDLE: MOUSE.ROTATE,
          RIGHT: MOUSE.ROTATE,
        }}
        touches={{ ONE: TOUCH.PAN, TWO: TOUCH.DOLLY_PAN }}
      />
      <OrbitPivot pivotRef={pivotRef} selected={selectedPosition} />
      <TwoFingerOrbit pivotRef={pivotRef} />
      {slideCamera ? <SlideCamera {...slideCamera} components={shownComponents} frames={shownFrames} drawing={drawing} /> : <>
      <CameraRig
        view={view}
        fitToken={fitToken}
        components={shownComponents}
        frames={shownFrames}
        pivotRef={pivotRef}
        touchInsets={touchInsets?.fit}
      />
      <OpeningPicture components={shownComponents} frames={shownFrames} touchInsets={touchInsets?.fit} />
      </>}
      {touchInsets ? (
        <KeepSelectedClear position={selectedPosition} radiusMm={primaryPart ? componentRadius(primaryPart) : 0} cover={touchInsets.cover} dragging={dragging} />
      ) : null}

      {/* the miniature finish: contact occlusion grounds every part, the
          vignette pulls the eye to the middle of the layout. Light quality
          keeps only the composer's anti-aliasing. */}
      {/* keyed by its passes: switching N8AO for Bloom in place left the
          composer's buffers in the old depth format, every blit to the screen
          failed, and the canvas froze on the last frame until a reload */}
      <EffectComposer key={composerPasses} multisampling={4}>
        {composerPasses === "bloom" ? (
          // Blueprint's night: neon lines on black glow like a vector display.
          // Only the ink is bright enough to bloom; the black paper never does.
          <Bloom mipmapBlur luminanceThreshold={0.25} luminanceSmoothing={0.2} intensity={1.4} radius={0.55} />
        ) : composerPasses === "glow" ? (
          <>
            {settings.effects ? <N8AO ref={aoRef} aoRadius={30} distanceFalloff={1} intensity={palette.occlusion} color="#000000" halfRes /> : <></>}
            <Bloom mipmapBlur luminanceThreshold={GLOW_BLOOM_THRESHOLD} luminanceSmoothing={0.1} intensity={0.6} radius={0.5} />
            <Vignette offset={0.35} darkness={palette.vignette} />
          </>
        ) : composerPasses === "occlusion" ? (
          <>
            <N8AO
              ref={aoRef}
              aoRadius={30}
              distanceFalloff={1}
              intensity={palette.occlusion}
              color="#000000"
              halfRes
            />
            <Vignette offset={0.35} darkness={palette.vignette} />
          </>
        ) : (
          <></>
        )}
      </EffectComposer>
      </TabletopLabels>
      </PartPress.Provider>
    </Canvas>
  );
}
