"use client";

import {
  Environment,
  Html,
  Lightformer,
  Line,
  OrbitControls,
} from "@react-three/drei";
import {
  Canvas,
  useFrame,
  useThree,
  type ThreeEvent,
} from "@react-three/fiber";
import { Bloom, EffectComposer, N8AO, Vignette } from "@react-three/postprocessing";
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ComponentProps,
  type RefObject,
} from "react";
import {
  BackSide,
  Box3,
  CanvasTexture,
  Color,
  DirectionalLight,
  MOUSE,
  Matrix4,
  Mesh,
  NeutralToneMapping,
  type Object3D,
  OrthographicCamera,
  Plane,
  Quaternion,
  type Ray,
  Raycaster,
  SRGBColorSpace,
  ShaderMaterial,
  AdditiveBlending,
  NormalBlending,
  TOUCH,
  DoubleSide,
  LatheGeometry,
  Vector2,
  Vector3,
} from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { publishCameraOrientation } from "@/components/builder/camera-orientation";
import { startTwist, stepTwist, touchAngleRad, type ScreenPoint, type Twist } from "@/components/builder/twist-gesture";

import { BeamDistances } from "@/components/builder/beam-distances";
import { BLUEPRINT_STYLES, BlueprintPass } from "@/components/builder/blueprint-pass";
import { beamPoints, measureBeam } from "@/components/builder/beam-measurement";
import { beamsHit } from "@/components/builder/beam-pick";
import { TabletopLabels, useLabelObstaclePath } from "@/components/builder/tabletop-labels";
import { ComponentMesh } from "@/components/builder/component-models";
import type { TraceResult } from "@/components/builder/trace-scene";
import { branchLegs, branchSelectionId, traceRoutes, tracedDistanceLegs, type LightRoute } from "@/components/builder/trace-routes";
import { traceGuideGeometry } from "@/components/builder/trace-guide";
import { HALO_MARGIN_MM, SELECTED_HALO_MARGIN_MM, powerOpacity, powerShares, tubeRings, type TubeRing } from "@/components/builder/beam-drawing";
import { polarizationMarkGeometry } from "@/components/builder/polarization-marks";
import { beamForTracePath } from "@/components/builder/beam-branches";
import { leavesFromStub } from "@/components/builder/connection-jacks";
import { PartGhost, type PartGhostAt } from "@/components/builder/part-ghost";
import { PendingPlaceIsland } from "@/components/builder/pending-place-island";
import {
  GroupRotationHandle,
  PartRotationHandle,
  type RotationHandleSpec,
} from "@/components/builder/rotation-handle";
import { StageHandle } from "@/components/builder/stage-handle";
import { motionShade } from "@/components/builder/motion-shading";
import { ConnectionPath } from "@/components/builder/connection-path";
import { FrameDraft, FrameMesh } from "@/components/builder/frame-mesh";
import HoleGrid from "@/components/builder/hole-grid";
import { FloorArrowMesh } from "@/components/builder/floor-arrow-mesh";
import { markerInk, placeFloorArrows, type FloorLeg } from "@/components/builder/floor-arrows";
import { isBeamDrawn, isBeamFaded, isConnectionDrawn, isFrameDrawn, visibility } from "@/components/builder/groups";
import type { FrameGrip } from "@/components/builder/frame-reshape";
import {
  FRESH_WATCH,
  QUALITY_SETTINGS,
  endRun,
  watchFrame,
  type GraphicsQuality,
} from "@/components/builder/graphics-quality";
import type { Lighting, ScenePalette } from "@/components/builder/scene-theme";
import {
  BEAM_HEIGHT_MM,
  BEAM_WIDTH_MM,
  COMPONENT_SPECS,
  LASER_LIGHT_COLORS,
  TABLE_GUARD_MM,
  bodyCentre,
  componentById,
  laserLightColor,
  componentRadius,
  referencePoint,
  type Beam,
  type Frame,
  type Group,
  type BuilderComponent,
  type Connection,
  type Vec3,
} from "@/components/builder/types";

export type CameraView = "iso" | "top";

function TraceGuides({ trace, beams, components, blueprintInk }: { trace: TraceResult; beams: Beam[]; components: BuilderComponent[]; blueprintInk?: string }) {
  const guide = useMemo(() => {
    const data = traceGuideGeometry(trace, beams);
    const laserColors = new Map(components.filter((component) => component.type === "laser-source").map((component) => [component.id, new Color(laserLightColor(component))]));
    const points: [number, number, number][] = [];
    const colors: [number, number, number, number][] = [];
    for (let at = 0; at < data.opacity.length; at++) {
      const color = laserColors.get(data.laserIds[at]) ?? new Color(LASER_LIGHT_COLORS[0]);
      points.push([data.positions[at * 3], data.positions[at * 3 + 1], data.positions[at * 3 + 2]]);
      colors.push([color.r, color.g, color.b, data.opacity[at]]);
    }
    return { points, colors };
  }, [trace, beams, components]);
  if (guide.points.length === 0) return null;
  if (blueprintInk) return <Line segments points={guide.points} color={blueprintInk} lineWidth={1} dashed dashSize={6} gapSize={4} depthTest depthWrite={false} />;
  return <Line segments points={guide.points} vertexColors={guide.colors} lineWidth={2.5} depthTest depthWrite={false} />;
}

/**
 * The polarization marks on the guides, in the laser's colour. A hidden
 * Beam's segments carry none.
 */
function PolarizationMarks({ trace, beams, components, isDrawn, blueprintInk }: { trace: TraceResult; beams: Beam[]; components: BuilderComponent[]; isDrawn: (beam: Beam) => boolean; blueprintInk?: string }) {
  const marks = useMemo(() => {
    const data = polarizationMarkGeometry(trace, (segment) => {
      const beam = beamForTracePath(beams, segment.path, segment.toId === null);
      return Boolean(beam && !isDrawn(beam));
    });
    const laserColors = new Map(components.filter((component) => component.type === "laser-source").map((component) => [component.id, new Color(laserLightColor(component))]));
    const points: [number, number, number][] = [];
    const colors: [number, number, number][] = [];
    for (let at = 0; at < data.laserIds.length; at++) {
      const color = laserColors.get(data.laserIds[at]) ?? new Color(LASER_LIGHT_COLORS[0]);
      points.push([data.positions[at * 3], data.positions[at * 3 + 1], data.positions[at * 3 + 2]]);
      colors.push([color.r, color.g, color.b]);
    }
    return { points, colors };
  }, [trace, beams, components, isDrawn]);
  if (marks.points.length === 0) return null;
  if (blueprintInk) return <Line segments points={marks.points} color={blueprintInk} lineWidth={1.2} depthTest depthWrite={false} />;
  return <Line segments points={marks.points} vertexColors={marks.colors} lineWidth={1.8} depthTest depthWrite={false} />;
}

/** the beam-line snap guide lies on the table, just above the grid (0.4 mm) */
const SNAP_GUIDE_Y_MM = 0.8;
/** a press that travels further than this, in screen pixels, is a drag, not a click */
export const CLICK_SLOP_PX = 4;
const TABLE_THICKNESS_MM = 14;
/**
 * The surface reaches far past the guard: its edge must stay off-screen even
 * when a part at the guard is seen at the widest zoom.
 */
const TABLE_SPAN_MM = 2 * (TABLE_GUARD_MM + 10000);

// ---------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------

type ControlsLike = { target: Vector3; update: () => void };

/**
 * The box the components fill: their footprints on the table, from the table
 * up to the top of the tallest part, and the corners of any shown frames
 * passed in. An empty table frames the 800 × 600 mm breadboard the builder
 * used to be bounded by, so a fresh scene looks the same as it always has.
 */
function layoutBox(components: BuilderComponent[], frames: Frame[] = []): Box3 {
  const shown = frames.filter((frame) => !frame.hidden);
  if (components.length === 0 && shown.length === 0) {
    return new Box3(
      new Vector3(-420, 0, -320),
      new Vector3(420, BEAM_HEIGHT_MM + 30, 320),
    );
  }
  const box = new Box3();
  for (const component of components) {
    const [x, y, z] = bodyCentre(component);
    const radius = componentRadius(component);
    box.expandByPoint(new Vector3(x - radius, 0, z - radius));
    box.expandByPoint(
      new Vector3(x + radius, y + COMPONENT_SPECS[component.type].top, z + radius),
    );
  }
  for (const frame of shown) {
    for (const [x, z] of frame.corners) box.expandByPoint(new Vector3(x, 0, z));
  }
  return box;
}

/**
 * Frames the layout. Rather than guessing a zoom constant, the rig projects
 * the layout's box into camera space, solves for the zoom that fits it and
 * centres it on screen — so the components fill the canvas at any viewport
 * size, in both the isometric and the top-down view, however tall they
 * stand. It fits on mount, on Fit, on a change of view or panel size, and
 * when a scene is loaded; never as components move.
 */
/** Screen margins the fit keeps clear for the floating HUD (see builder-hud.tsx). */
const FIT_INSET_X_PX = 24;
const FIT_INSET_Y_PX = 64;
const FIT_STATUS_BAR_PX = 40;
/** the name tags stand above the parts in screen pixels, not millimetres */
const FIT_LABEL_PX = 28;

/** The least and most labels are scaled by the zoom: zoomed out they keep their set size, so they stay readable; zoomed in they grow up to 9×. */
const LABEL_ZOOM_MIN = 1;
const LABEL_ZOOM_MAX = 9;

/**
 * Labels grow with the zoom, as a label stuck on the table would: at the
 * fitted view they are their set size, twice the zoom twice the size, up to
 * LABEL_ZOOM_MAX; zoomed out past the fit they keep their set size. It sets --zoom-scale on the
 * element drei's Html labels sit in (Html's own target: `events.connected`,
 * else the canvas's parent), which the CSS multiplies in.
 */
function LabelZoom() {
  const gl = useThree((state) => state.gl);
  // where drei's Html puts the labels: the canvas's outer container, not its parent
  const connected = useThree((state) => state.events.connected) as HTMLElement | undefined;
  const last = useRef(0);
  useFrame(({ camera }) => {
    const host = connected ?? gl.domElement.parentElement;
    const fit = camera.userData.fitZoom;
    if (!host || !(camera instanceof OrthographicCamera) || typeof fit !== "number") return;
    const scale = Math.min(LABEL_ZOOM_MAX, Math.max(LABEL_ZOOM_MIN, camera.zoom / fit));
    if (Math.abs(scale - last.current) < 0.005) return;
    last.current = scale;
    host.style.setProperty("--zoom-scale", scale.toFixed(3));
  });
  return null;
}

function CameraRig({
  view,
  fitToken,
  components,
  frames,
  pivotRef,
}: {
  view: CameraView;
  fitToken: number;
  components: BuilderComponent[];
  frames: Frame[];
  pivotRef: RefObject<Vector3 | null>;
}) {
  // `get()` reaches the live camera imperatively; the size selector is here so
  // the fit re-runs when the panel is resized.
  const get = useThree((state) => state.get);
  const size = useThree((state) => state.size);
  // read at fit time, not a dependency: a drag must not reframe the view
  const latest = useRef({ components, frames });
  useLayoutEffect(() => {
    latest.current = { components, frames };
  }, [components, frames]);

  useEffect(() => {
    const store = get();
    const cam = store.camera as OrthographicCamera;
    const controls = store.controls as ControlsLike | null;
    const distance = 1400;
    const box = layoutBox(latest.current.components, latest.current.frames);
    const centre = box.getCenter(new Vector3()).setY(0);

    if (view === "top") {
      cam.position.set(centre.x, distance, centre.z + 0.001);
    } else {
      cam.position.set(centre.x + distance, distance * 0.82, centre.z + distance);
    }
    cam.up.set(0, 1, 0);
    cam.lookAt(centre);
    cam.updateMatrixWorld();

    const inverse = new Matrix4().copy(cam.matrixWorld).invert();
    const margin = 20;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const x of [box.min.x - margin, box.max.x + margin]) {
      for (const z of [box.min.z - margin, box.max.z + margin]) {
        for (const y of [box.min.y, box.max.y]) {
          const point = new Vector3(x, y, z).applyMatrix4(inverse);
          minX = Math.min(minX, point.x);
          maxX = Math.max(maxX, point.x);
          minY = Math.min(minY, point.y);
          maxY = Math.max(maxY, point.y);
        }
      }
    }

    const spanX = Math.max(maxX - minX, 1);
    const spanY = Math.max(maxY - minY, 1);
    // The HUD islands float over the canvas edges; fit into what they leave.
    const usableWidth = Math.max(size.width - 2 * FIT_INSET_X_PX, 1);
    const usableHeight = Math.max(size.height - 2 * FIT_INSET_Y_PX - FIT_LABEL_PX - FIT_STATUS_BAR_PX, 1);
    cam.zoom = Math.min(usableWidth / spanX, usableHeight / spanY) * 0.96;
    cam.userData.fitZoom = cam.zoom;
    cam.updateProjectionMatrix();

    // Slide the view so the box sits mid-screen (a little low, leaving the
    // tags room above), then back along the line of sight so the orbit
    // target stays on the table.
    const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    const up = new Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    const forward = cam.getWorldDirection(new Vector3());
    const target = centre
      .clone()
      .addScaledVector(right, (minX + maxX) / 2)
      .addScaledVector(up, (minY + maxY) / 2 + (FIT_LABEL_PX - FIT_STATUS_BAR_PX) / 2 / cam.zoom);
    target.addScaledVector(forward, -target.y / forward.y);
    cam.position.add(target).sub(centre);
    cam.lookAt(target);
    cam.updateMatrixWorld();

    // a snap-back is not an orbit: let go of the last drag's pivot first
    pivotRef.current = null;
    if (controls) {
      controls.target.copy(target);
      controls.update();
    }
  }, [get, pivotRef, size.width, size.height, view, fitToken]);

  return null;
}

/**
 * Which presses the controls turn into an orbit (see OrbitControls'
 * `onMouseDown`): middle or right, or Shift / Ctrl / ⌘ with the left button,
 * which is otherwise a pan. A modifier on middle or right pans instead. While
 * selecting, a Ctrl / ⌘ left press never gets here: box select takes it first
 * (use-box-select.ts), so Shift is the left-button orbit. Placing a part or
 * drawing a beam, it still orbits.
 */
function isOrbitPress(event: PointerEvent): boolean {
  if (event.pointerType === "touch") return false;
  const modified = event.shiftKey || event.ctrlKey || event.metaKey;
  if (event.button === 1 || event.button === 2) return !modified;
  return event.button === 0 && modified;
}

function isShown(object: Object3D | null): boolean {
  for (let node = object; node; node = node.parent) {
    if (!node.visible) return false;
  }
  return true;
}

const TABLE_PLANE = new Plane(new Vector3(0, 1, 0), 0);

/**
 * Where a pointer ray meets the table top (y = 0), mm, as [x, z]; null when
 * it never does. A drag follows this plane, so its grab offset is measured
 * here too, not at the point the press hit, which on a part sits up at its
 * height and, seen at a slant, lies over a different spot on the table.
 */
export function tablePoint(ray: Ray): [number, number] | null {
  const hit = ray.intersectPlane(TABLE_PLANE, new Vector3());
  return hit ? [hit.x, hit.z] : null;
}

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

/**
 * CAD-style orbit: a drag turns the view about the point under the cursor
 * when it starts (a part, or else the table), not about the controls' target
 * in the middle of the screen. OrbitControls can only turn about its target,
 * and moving the target to the pivot would jump the view, so instead each
 * step's rotation is re-centred: after the controls turn the camera about the
 * target, camera and target shift together by `(q − I)(target − pivot)`,
 * which is the same turn taken about the pivot. The pivot holds for the whole
 * drag and its damped tail; a pan or a zoom has no rotation, so no shift.
 */
function OrbitPivot({
  pivotRef,
  selected,
}: {
  pivotRef: RefObject<Vector3 | null>;
  selected: Vec3 | null;
}) {
  const controls = useThree((state) => state.controls) as OrbitControlsImpl | null;
  const get = useThree((state) => state.get);
  // read at press time, not a dependency: re-binding mid-drag would drop it
  const latestSelected = useRef(selected);
  useLayoutEffect(() => {
    latestSelected.current = selected;
  }, [selected]);

  useEffect(() => {
    const element = controls?.domElement;
    if (!controls || !element) return;
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const lastQuaternion = get().camera.quaternion.clone();
    const step = new Quaternion();
    const shift = new Vector3();

    const pickPivot = (event: PointerEvent): Vector3 => {
      const { camera, scene } = get();
      const rect = element.getBoundingClientRect();
      pointer.set(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, camera);
      const hit = raycaster
        .intersectObjects(scene.children, true)
        .find((entry) => isShown(entry.object));
      if (hit) return hit.point.clone();
      const onTable = raycaster.ray.intersectPlane(TABLE_PLANE, new Vector3());
      if (onTable) return onTable;
      const part = latestSelected.current;
      return part ? new Vector3(...part) : controls.target.clone();
    };

    const onPointerDown = (event: PointerEvent) => {
      if (isOrbitPress(event)) pivotRef.current = pickPivot(event);
    };

    const onChange = () => {
      const camera = get().camera;
      const centre = pivotRef.current;
      step.copy(lastQuaternion).invert().premultiply(camera.quaternion);
      if (centre && 1 - Math.abs(step.w) > 1e-10) {
        shift
          .copy(controls.target)
          .sub(centre)
          .applyQuaternion(step)
          .add(centre)
          .sub(controls.target);
        controls.target.add(shift);
        camera.position.add(shift);
        camera.updateMatrixWorld();
      }
      lastQuaternion.copy(camera.quaternion);
    };

    // capture, so the pivot is set before the controls see the press
    element.addEventListener("pointerdown", onPointerDown, true);
    controls.addEventListener("change", onChange);
    return () => {
      element.removeEventListener("pointerdown", onPointerDown, true);
      controls.removeEventListener("change", onChange);
    };
  }, [controls, get, pivotRef]);

  return null;
}

/**
 * Two fingers twisting turn the view about the table point between them, as
 * on a map. OrbitControls' touch modes can't twist, so this listens beside
 * them: its pinch and two-finger pan keep working, as a twist moves neither
 * the fingers' midpoint nor their spread. The turn is about the vertical
 * only, so the tilt (and the floor limit on it) is untouched.
 */
function TwistOrbit({ pivotRef }: { pivotRef: RefObject<Vector3 | null> }) {
  const controls = useThree((state) => state.controls) as OrbitControlsImpl | null;
  const get = useThree((state) => state.get);

  useEffect(() => {
    const element = controls?.domElement;
    if (!controls || !element) return;
    const touches = new Map<number, ScreenPoint>();
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const up = new Vector3(0, 1, 0);
    let twist: Twist | null = null;
    let pivot: Vector3 | null = null;

    const pair = (): [ScreenPoint, ScreenPoint] | null => {
      if (touches.size !== 2) return null;
      const [a, b] = touches.values();
      return [a, b];
    };

    const tablePointBetween = (a: ScreenPoint, b: ScreenPoint): Vector3 => {
      const rect = element.getBoundingClientRect();
      pointer.set(
        (((a.x + b.x) / 2 - rect.left) / rect.width) * 2 - 1,
        -(((a.y + b.y) / 2 - rect.top) / rect.height) * 2 + 1,
      );
      raycaster.setFromCamera(pointer, get().camera);
      return raycaster.ray.intersectPlane(TABLE_PLANE, new Vector3()) ?? controls.target.clone();
    };

    const restart = () => {
      const fingers = pair();
      twist = fingers ? startTwist(touchAngleRad(...fingers)) : null;
      pivot = fingers ? tablePointBetween(...fingers) : null;
    };

    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      restart();
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || !touches.has(event.pointerId)) return;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const fingers = pair();
      if (!twist || !pivot || !fingers || !controls.enabled) return;
      const next = stepTwist(twist, touchAngleRad(...fingers));
      twist = next.twist;
      if (next.turnRad === 0) return;
      // fingers twisting clockwise on screen carry the table clockwise under
      // them, which from above the table is the camera turning about +y
      const camera = get().camera;
      camera.position.sub(pivot).applyAxisAngle(up, next.turnRad).add(pivot);
      controls.target.sub(pivot).applyAxisAngle(up, next.turnRad).add(pivot);
      // this turn is already about its own pivot: OrbitPivot mustn't move it again
      pivotRef.current = null;
      controls.update();
    };

    const onUp = (event: PointerEvent) => {
      if (!touches.delete(event.pointerId)) return;
      restart();
    };

    // capture, so a finger is counted even when a part's handler stops the event
    element.addEventListener("pointerdown", onDown, true);
    element.addEventListener("pointermove", onMove, true);
    element.addEventListener("pointerup", onUp, true);
    element.addEventListener("pointercancel", onUp, true);
    return () => {
      element.removeEventListener("pointerdown", onDown, true);
      element.removeEventListener("pointermove", onMove, true);
      element.removeEventListener("pointerup", onUp, true);
      element.removeEventListener("pointercancel", onUp, true);
    };
  }, [controls, get, pivotRef]);

  return null;
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

type TableProps = {
  palette: ScenePalette;
  lighting: Lighting;
  onSurfaceClick: (x: number, z: number) => void;
};

function TableSurface({ palette, lighting, onSurfaceClick }: TableProps) {
  const downAt = useRef<{ x: number; y: number } | null>(null);

  const handlePointerDown = useCallback((event: ThreeEvent<PointerEvent>) => {
    downAt.current = {
      x: event.nativeEvent.clientX,
      y: event.nativeEvent.clientY,
    };
  }, []);

  // A click is a press that didn't travel — so left-drag can pan the table
  // without also dropping a component wherever the drag ended.
  const handlePointerUp = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      const start = downAt.current;
      downAt.current = null;
      if (!start) return;
      const travelled = Math.hypot(
        event.nativeEvent.clientX - start.x,
        event.nativeEvent.clientY - start.y,
      );
      if (travelled > CLICK_SLOP_PX) return;
      onSurfaceClick(event.point.x, event.point.z);
    },
    [onSurfaceClick],
  );

  // The table is never drawn — parts stand on the studio sweep — but it is
  // still the click target, and it catches the key light's shadow so
  // parts stay grounded. It spans the whole guard, so there is no edge to
  // find. One solid slab rather than a plane: a plane at y = 0 z-fights the
  // grid on some GPUs. The top face sits exactly at y = 0, on TABLE_PLANE,
  // which a drag follows.
  return (
    <mesh
      receiveShadow
      position={[0, -TABLE_THICKNESS_MM / 2, 0]}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
    >
      <boxGeometry
        args={[TABLE_SPAN_MM, TABLE_THICKNESS_MM, TABLE_SPAN_MM]}
      />
      <shadowMaterial
        color={palette.shadow}
        // a brighter key light casts a darker shadow
        opacity={Math.min(1, palette.shadowOpacity * lighting.brightness)}
      />
    </mesh>
  );
}

// ---------------------------------------------------------------------------
// Lighting
// ---------------------------------------------------------------------------

const KEY_LIGHT_OFFSET = new Vector3(420, 1000, 520);
/** the shadow camera's smallest half-width, mm: a small layout keeps crisp shadows */
const MIN_SHADOW_REACH_MM = 650;
/** past the footprints: a 300 mm part's shadow falls about 200 mm from its base */
const SHADOW_MARGIN_MM = 250;

/**
 * Times the frames drawn while the view is being moved (the orbit controls
 * between their start and end, or a part being dragged) and calls `onSlow`
 * when those runs keep coming out slow (see endRun). It only watches: what to
 * give up is the scene's call.
 */
function FrameWatcher({ dragging, onSlow }: { dragging: boolean; onSlow: () => void }) {
  const controls = useThree((state) => state.controls) as unknown as EventDispatcherLike | null;
  const watch = useRef(FRESH_WATCH);
  const orbiting = useRef(false);
  const moving = useRef(false);
  const last = useRef<number | null>(null);
  const report = useRef(onSlow);
  useEffect(() => {
    report.current = onSlow;
  });

  useEffect(() => {
    if (!controls) return;
    const start = () => (orbiting.current = true);
    const end = () => (orbiting.current = false);
    controls.addEventListener("start", start);
    controls.addEventListener("end", end);
    return () => {
      controls.removeEventListener("start", start);
      controls.removeEventListener("end", end);
    };
  }, [controls]);

  useFrame(() => {
    const now = performance.now();
    const active = orbiting.current || dragging;
    if (active && moving.current && last.current !== null) {
      const next = watchFrame(watch.current, now - last.current);
      watch.current = next.watch;
      if (next.slow) report.current();
    } else if (!active && moving.current) {
      // the run is over: the gap before this frame may be rest, so it isn't timed
      const next = endRun(watch.current);
      watch.current = next.watch;
      if (next.slow) report.current();
    }
    moving.current = active;
    last.current = now;
  });
  return null;
}

/**
 * Drops the occlusion pass while the view or a part moves and fades it back
 * in after (see motion-shading.ts). `ao` gives null in Light quality, which has none.
 */
function MotionShading({ ao, occlusion, dragging }: { ao: () => AoPass | null; occlusion: number; dragging: boolean }) {
  const invalidate = useThree((state) => state.invalidate);
  const lastView = useRef({ position: new Vector3(), quaternion: new Quaternion(), zoom: 0 });
  const fade = useRef(1);
  const lastFrame = useRef<number | null>(null);
  const reducedMotion = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)"), []);

  useEffect(() => {
    if (!dragging) invalidate();
  }, [dragging, invalidate]);

  useFrame(({ camera }) => {
    const now = performance.now();
    // the camera, not the controls' events: it also glides on after a
    // release (the controls damp) and a wheel zoom never starts an orbit
    const view = lastView.current;
    const zoom = camera instanceof OrthographicCamera ? camera.zoom : 1;
    // within the controls' own threshold for a change: past it their damping
    // keeps nudging the camera by rounding errors, and an exact comparison
    // would never let the view rest. The first frame has nothing to compare
    // with, and a page should open fully shaded.
    const cameraMoving =
      lastFrame.current !== null &&
      (view.position.distanceToSquared(camera.position) > CAMERA_REST_EPS ||
        8 * (1 - Math.abs(view.quaternion.dot(camera.quaternion))) > CAMERA_REST_EPS ||
        Math.abs(view.zoom - zoom) > CAMERA_REST_EPS);
    view.position.copy(camera.position);
    view.quaternion.copy(camera.quaternion);
    view.zoom = zoom;
    const shade = motionShade(
      { cameraMoving, dragging },
      fade.current,
      lastFrame.current === null ? 0 : now - lastFrame.current,
      reducedMotion.matches,
    );
    lastFrame.current = now;
    fade.current = shade.occlusionFade;
    const pass = ao();
    if (pass) {
      pass.enabled = shade.occlusion;
      // AO is raised to this power, so 0 draws none and the full value the miniature finish
      const intensity = occlusion * shade.occlusionFade;
      if (pass.configuration.intensity !== intensity) pass.configuration.intensity = intensity;
    }
    // one more frame either way: a still one starts the fade, a fading one carries it on
    if (cameraMoving || shade.fading) invalidate();
  });
  return null;
}

/**
 * Two savings on every frame that leave a still view looking the same.
 *
 * The key light's shadow map is redrawn only when the scene changes: an
 * orbit, pan or zoom moves the camera, never a caster or the light, and the
 * shadow pass is a full redraw of every part. This re-renders with the canvas,
 * so any change of parts, selection, lighting or quality marks the map stale
 * for the next frame.
 *
 * The glass refracts a copy of the opaque scene that three draws in an extra
 * pass; drawn at half the resolution it costs a quarter of the pixels, and
 * what shows through a cube or lens is bent and tinted anyway.
 */
const TRANSMISSION_RESOLUTION_SCALE = 0.5;

function RenderBudget() {
  const get = useThree((state) => state.get);
  useLayoutEffect(() => {
    const { gl } = get();
    gl.shadowMap.autoUpdate = false;
    gl.transmissionResolutionScale = TRANSMISSION_RESOLUTION_SCALE;
    return () => {
      gl.shadowMap.autoUpdate = true;
      gl.transmissionResolutionScale = 1;
    };
  }, [get]);
  useLayoutEffect(() => {
    get().gl.shadowMap.needsUpdate = true;
  });
  return null;
}

/** OrbitControls' own EPS for whether the camera changed */
const CAMERA_REST_EPS = 0.000001;

/** the part of n8ao's N8AOPostPass this reaches; n8ao ships no types */
type AoPass = { enabled: boolean; configuration: { intensity: number } };

type EventDispatcherLike = {
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
};

/**
 * One high key light casts the only real shadows — short and crisp, like a
 * ceiling fixture. A rim from behind the view lifts white parts off the
 * backdrop. The key light's shadow camera follows the layout: sharp on a
 * small layout, softer on a sprawling one. It holds still while a part is
 * dragged and catches up when the drag ends, so a drag step doesn't redo it.
 */
function Lights({
  palette,
  lighting,
  components,
  dragging,
  shadowMapSize,
}: {
  palette: ScenePalette;
  lighting: Lighting;
  components: BuilderComponent[];
  dragging: boolean;
  /** px a side, from the graphics quality */
  shadowMapSize: number;
}) {
  const invalidate = useThree((state) => state.invalidate);
  // mutated in place; the ref is how the effect reaches it
  const keyRef = useRef<DirectionalLight>(null);

  // A new map size takes only once the old map goes: three.js keeps the
  // render target it made and builds the next one at the new size.
  useEffect(() => {
    const shadow = keyRef.current?.shadow;
    if (!shadow?.map) return;
    shadow.map.dispose();
    shadow.map = null;
    invalidate();
  }, [shadowMapSize, invalidate]);

  useLayoutEffect(() => {
    const key = keyRef.current;
    if (!key || dragging) return;
    const box = layoutBox(components);
    const centre = box.getCenter(new Vector3()).setY(0);
    const size = box.getSize(new Vector3());
    const reach = Math.max(
      MIN_SHADOW_REACH_MM,
      Math.hypot(size.x, size.z) / 2 + SHADOW_MARGIN_MM,
    );

    key.position.copy(centre).add(KEY_LIGHT_OFFSET);
    key.target.position.copy(centre);
    key.target.updateMatrixWorld();
    const camera = key.shadow.camera;
    camera.left = -reach;
    camera.right = reach;
    camera.top = reach;
    camera.bottom = -reach;
    // the tilted frustum sees ground up to `reach` nearer or further than the target
    camera.near = -reach;
    camera.far = KEY_LIGHT_OFFSET.length() + reach + 500;
    camera.updateProjectionMatrix();
    invalidate();
  }, [components, dragging, invalidate]);

  return (
    <>
      <ambientLight intensity={palette.ambient} />
      <directionalLight
        ref={keyRef}
        castShadow={lighting.shadows}
        intensity={palette.keyLight * lighting.brightness}
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.8}
      />
      <directionalLight
        position={[-700, 380, -600]}
        intensity={palette.rimLight}
        color={palette.rimColor}
      />
    </>
  );
}

/**
 * What the enamel and glass reflect: the Discovery corridor — concentric
 * ring lights overhead, one bright wall and one dim so every part keeps a lit
 * side and a shaded side. Built from Lightformers, so there is no HDR to
 * download. The surround is a back-faced sphere rather than a
 * `<color attach="background">`, which would leak onto the main scene.
 *
 * Memoised: drei's Environment re-renders its cube map whenever its children
 * change identity, so without this every drag step, hover and selection
 * re-rendered six faces of the room.
 */
const RingRoom = memo(function RingRoom({ dark }: { dark: boolean }) {
  return (
    <Environment resolution={256} frames={1}>
      <mesh scale={100}>
        <sphereGeometry />
        <meshBasicMaterial
          color={dark ? "#000000" : "#8d9096"}
          side={BackSide}
        />
      </mesh>
      <Lightformer
        form="ring"
        intensity={dark ? 2.5 : 2.4}
        position={[0, 6, 0]}
        rotation-x={Math.PI / 2}
        scale={6}
      />
      <Lightformer
        form="ring"
        intensity={dark ? 1.5 : 1.6}
        position={[0, 6, 0]}
        rotation-x={Math.PI / 2}
        scale={10}
      />
      <Lightformer
        intensity={dark ? 0.4 : 1.2}
        rotation-y={Math.PI / 2}
        position={[-6, 1, 0]}
        scale={[20, 6, 1]}
      />
      <Lightformer
        intensity={dark ? 0.2 : 0.35}
        rotation-y={-Math.PI / 2}
        position={[6, 1, 0]}
        scale={[20, 6, 1]}
      />
    </Environment>
  );
});

/**
 * The studio sweep behind the parts: a radial gradient on a plane pinned
 * behind the camera. Not `scene.background`, which the post pipeline tone
 * maps into a flat grey; this plane opts out of tone mapping so the gradient
 * lands exactly. It ignores the pointer, so clicks reach the table.
 */
function Backdrop({ stops }: { stops: ScenePalette["backdrop"] }) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024;
    canvas.height = 1024;
    const context = canvas.getContext("2d");
    if (context) {
      const gradient = context.createRadialGradient(512, 460, 40, 512, 512, 760);
      gradient.addColorStop(0, stops[0]);
      gradient.addColorStop(0.58, stops[1]);
      gradient.addColorStop(1, stops[2]);
      context.fillStyle = gradient;
      context.fillRect(0, 0, 1024, 1024);
    }
    const result = new CanvasTexture(canvas);
    result.colorSpace = SRGBColorSpace;
    return result;
  }, [stops]);
  useEffect(() => () => texture.dispose(), [texture]);

  const plane = useRef<Mesh>(null);
  const forward = useMemo(() => new Vector3(), []);
  useFrame(({ camera }) => {
    const mesh = plane.current;
    if (!mesh || !(camera instanceof OrthographicCamera)) return;
    camera.getWorldDirection(forward);
    mesh.position
      .copy(camera.position)
      .addScaledVector(forward, camera.far * 0.9);
    mesh.quaternion.copy(camera.quaternion);
    mesh.scale.set(
      (camera.right - camera.left) / camera.zoom,
      (camera.top - camera.bottom) / camera.zoom,
      1,
    );
  });

  return (
    <mesh ref={plane} raycast={() => {}} renderOrder={-1}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={texture} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}

// ---------------------------------------------------------------------------
// Beams
// ---------------------------------------------------------------------------

const UP = new Vector3(0, 1, 0);

/**
 * The halo is a wider translucent tube around the core. It is densest where
 * its surface faces the camera and fades to nothing at the silhouette, so it
 * reads as a round glow with depth rather than a flat band of one colour.
 */
const HALO_VERTEX = /* glsl */ `
  varying float vFacing;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vec3 viewNormal = normalize(normalMatrix * normal);
    vec3 toCamera = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-mvPosition.xyz);
    vFacing = abs(dot(viewNormal, toCamera));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const HALO_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  varying float vFacing;
  void main() {
    gl_FragColor = vec4(color, opacity * vFacing * vFacing);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** One per halo mesh; every copy shares the same compiled shader program. */
function HaloMaterial({ color, opacity, additive = false }: { color: string; opacity: number; additive?: boolean }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { color: { value: new Color() }, opacity: { value: 1 } },
        vertexShader: HALO_VERTEX,
        fragmentShader: HALO_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: additive ? AdditiveBlending : NormalBlending,
      }),
    [additive],
  );
  const tint = useMemo(() => new Color(color), [color]);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <primitive
      object={material}
      attach="material"
      uniforms-color-value={tint}
      uniforms-opacity-value={opacity}
    />
  );
}

/**
 * The target look's light: the core is unlit and lifted toward white, as a
 * beam's centre reads on a card, and at night pushed well past 1 so the
 * bloom pass catches only the light, never a lit part.
 */
const GLOW_CORE = { light: { toWhite: 0.15, gain: 1 }, dark: { toWhite: 0.45, gain: 7 } } as const;
/** above the brightest specular glint on a lit part, below the light's core */
const GLOW_BLOOM_THRESHOLD = 4;
const GLOW_MARGIN_MM = { shown: 4, selected: 6 } as const;
const GLOW_HALO_OPACITY = { light: 0.55, dark: 0.7 } as const;

function GlowCoreMaterial({ color, mode, opacity }: { color: string; mode: "light" | "dark"; opacity: number }) {
  const hot = useMemo(() => {
    const { toWhite, gain } = GLOW_CORE[mode];
    return new Color(color).lerp(new Color("#ffffff"), toWhite).multiplyScalar(gain);
  }, [color, mode]);
  return <meshBasicMaterial color={hot} toneMapped={false} transparent={opacity < 1} opacity={opacity} />;
}

/**
 * The halo's width (× the beam's) and opacity (× its alpha). Under a core it
 * is a faint glow; alone it has to carry the beam, so it is stronger.
 */
const HALO = {
  underCore: { width: 3, opacity: 0.35 },
  underCoreSelected: { width: 4, opacity: 0.55 },
  alone: { width: 2.6, opacity: 0.8 },
  aloneSelected: { width: 3.6, opacity: 1 },
};

/** × a Beam's opacity, and its floor arrow's, while it runs through faded parts */
const FADED_BEAM_FACTOR = 0.25;

/** A selected hidden beam's glow, × the halo's own opacity: enough to see where it runs, far short of a shown beam. */
const GHOST_OPACITY = 0.5;

/** The least a selected beam's halo is scaled by, so even a 10% beam is findable when selected. */
const SELECTED_HALO_FLOOR = 0.35;

/**
 * A beam, drawn in millimetres on the table: its width scales with the zoom
 * like the parts do. The core is a lit tube, one per leg with a ball at each
 * turn, so it reads as a round beam passing through the parts rather than a
 * flat stroke. A selected beam keeps its own opacity, so the
 * inspector's slider shows while it drags, and gets a stronger halo, scaled
 * by that opacity down to a floor, so even a faint one can be found.
 */
type BeamPathProps = {
  points: Vector3[];
  color: string;
  width?: number;
  opacity?: number;
  selected?: boolean;
  /** off leaves only the halo, no tube core: a Beam's Direction arrow Off (#466) */
  core?: boolean;
  /** a hidden beam that is selected: only a faint glow, so it can be found and edited */
  ghost?: boolean;
  blueprintInk?: string;
  /** false for a beam being drawn or a route shown only while its row is hovered, so labels hold still */
  labelsAvoid?: boolean;
};

const BeamPath = memo(function BeamPath({
  points,
  color,
  width = BEAM_WIDTH_MM,
  opacity = 1,
  selected = false,
  core: coreWanted = true,
  ghost = false,
  blueprintInk,
  labelsAvoid = true,
}: BeamPathProps) {
  useLabelObstaclePath(labelsAvoid && !ghost ? points : null);
  const core = coreWanted && !ghost;
  const alpha = ghost ? GHOST_OPACITY : opacity;
  const haloAlpha = selected && !ghost ? Math.max(alpha, SELECTED_HALO_FLOOR) : alpha;
  const halo = core
    ? selected
      ? HALO.underCoreSelected
      : HALO.underCore
    : selected
      ? HALO.aloneSelected
      : HALO.alone;
  const radius = width / 2;
  const haloRadius = radius * halo.width;
  const haloMaterial = <HaloMaterial color={color} opacity={halo.opacity * haloAlpha} />;
  const legs = useMemo(() => {
    const result: {
      position: [number, number, number];
      quaternion: Quaternion;
      length: number;
    }[] = [];
    for (let index = 1; index < points.length; index += 1) {
      const from = points[index - 1];
      const to = points[index];
      const direction = new Vector3().subVectors(to, from);
      const length = direction.length();
      if (length < 1e-6) continue;
      const mid = new Vector3().addVectors(from, to).multiplyScalar(0.5);
      const quaternion = new Quaternion().setFromUnitVectors(
        UP,
        direction.normalize(),
      );
      result.push({ position: [mid.x, mid.y, mid.z], quaternion, length });
    }
    return result;
  }, [points]);
  const turns = points.slice(1, -1);


  // keyed so a fade rebuilds the material: three.js ignores a flip of `transparent`
  const coreMaterial = (
    <meshStandardMaterial
      key={alpha < 1 ? "faded" : "solid"}
      color={color}
      emissive={color}
      emissiveIntensity={0.18}
      roughness={0.15}
      metalness={0}
      transparent={alpha < 1}
      opacity={alpha}
    />
  );

  if (blueprintInk) {
    return <Line points={points} color={blueprintInk} lineWidth={1} dashed dashSize={6} gapSize={4} depthTest />;
  }

  return (
    <group>
      {/* soft halo around a round core — a beam should glow, not just be a stroke */}
      {legs.map((leg, index) => (
        <mesh
          key={`halo-${index}`}
          position={leg.position}
          quaternion={leg.quaternion}
        >
          <cylinderGeometry args={[haloRadius, haloRadius, leg.length, 20, 1, true]} />
          {haloMaterial}
        </mesh>
      ))}
      {turns.map((point, index) => (
        <mesh key={`halo-turn-${index}`} position={point}>
          <sphereGeometry args={[haloRadius, 20, 14]} />
          {haloMaterial}
        </mesh>
      ))}
      {core
        ? legs.map((leg, index) => (
            <mesh
              key={`leg-${index}`}
              position={leg.position}
              quaternion={leg.quaternion}
            >
              <cylinderGeometry args={[radius, radius, leg.length, 16, 1, true]} />
              {coreMaterial}
            </mesh>
          ))
        : null}
      {core
        ? turns.map((point, index) => (
            <mesh key={`turn-${index}`} position={point}>
              <sphereGeometry args={[radius, 16, 12]} />
              {coreMaterial}
            </mesh>
          ))
        : null}
    </group>
  );
}, sameBeamPath);

/**
 * One leg of traced light under Beam drawing v2 (#463): a tube whose radius
 * follows the beam's along the leg (a hyperboloid through a focus), in a
 * halo reaching a fixed margin past it, at the opacity its power earns.
 */
const TracedTube = memo(function TracedTube({
  fromMm,
  toMm,
  rings,
  color,
  opacity,
  selected,
  core: coreWanted,
  ghost,
  labelsAvoid,
  glow,
}: {
  fromMm: Vec3;
  toMm: Vec3;
  rings: TubeRing[];
  color: string;
  opacity: number;
  selected: boolean;
  core: boolean;
  ghost: boolean;
  labelsAvoid: boolean;
  /** the target look: an unlit hot core in a wide soft glow, added to the night backdrop */
  glow?: "light" | "dark";
}) {
  const points = useMemo(() => [new Vector3(...fromMm), new Vector3(...toMm)], [fromMm, toMm]);
  useLabelObstaclePath(labelsAvoid && !ghost ? points : null);
  const core = coreWanted && !ghost;
  const alpha = ghost ? GHOST_OPACITY : opacity;
  const haloAlpha = selected && !ghost ? Math.max(alpha, SELECTED_HALO_FLOOR) : alpha;
  const margin = glow ? (selected ? GLOW_MARGIN_MM.selected : GLOW_MARGIN_MM.shown) : selected ? SELECTED_HALO_MARGIN_MM : HALO_MARGIN_MM;
  const halo = core ? (selected ? HALO.underCoreSelected : HALO.underCore) : selected ? HALO.aloneSelected : HALO.alone;
  const { position, quaternion, length } = useMemo(() => {
    const direction = new Vector3().subVectors(points[1], points[0]);
    const length = direction.length();
    const mid = new Vector3().addVectors(points[0], points[1]).multiplyScalar(0.5);
    return { position: mid, quaternion: new Quaternion().setFromUnitVectors(UP, direction.normalize()), length };
  }, [points]);
  // a lathe turns its profile about +y, which the quaternion lays along the leg
  const geometries = useMemo(() => {
    const profile = (extra: number) => rings.map((ring) => new Vector2(ring.radiusMm + extra, ring.alongMm - length / 2));
    return { core: new LatheGeometry(profile(0), 20), halo: new LatheGeometry(profile(margin), 20) };
  }, [rings, length, margin]);
  useEffect(() => () => { geometries.core.dispose(); geometries.halo.dispose(); }, [geometries]);
  if (length < 1e-6) return null;
  return (
    <group position={position} quaternion={quaternion}>
      <mesh geometry={geometries.halo}>
        <HaloMaterial color={color} opacity={(glow ? GLOW_HALO_OPACITY[glow] : halo.opacity) * haloAlpha} additive={glow === "dark"} />
      </mesh>
      {core && glow ? (
        <mesh geometry={geometries.core}>
          <GlowCoreMaterial color={color} mode={glow} opacity={alpha} />
        </mesh>
      ) : core ? (
        <mesh geometry={geometries.core}>
          <meshStandardMaterial
            key={alpha < 1 ? "faded" : "solid"}
            color={color}
            emissive={color}
            emissiveIntensity={0.18}
            roughness={0.15}
            metalness={0}
            transparent={alpha < 1}
            opacity={alpha}
            side={DoubleSide}
          />
        </mesh>
      ) : null}
    </group>
  );
});

/**
 * The points are rebuilt on every render, so they are compared by value: a
 * beam a drag doesn't touch keeps its legs and skips the render.
 */
function sameBeamPath(before: BeamPathProps, after: BeamPathProps): boolean {
  for (const key of Object.keys(after) as (keyof BeamPathProps)[]) {
    if (key !== "points" && before[key] !== after[key]) return false;
  }
  if (Object.keys(before).length !== Object.keys(after).length) return false;
  const [a, b] = [before.points, after.points];
  return a.length === b.length && a.every((point, index) => point.equals(b[index]));
}

/** How far from a beam's axis a click still lands on it, mm: the drawn core is 2 mm. */
const BEAM_HIT_RADIUS_MM = 5;

/**
 * A fatter, unseen tube along each leg of a beam that takes the click. A click
 * is a press that didn't travel, so a left drag starting on a beam still pans.
 * It hands over every beam under the pointer, nearest first, so the scene can
 * cycle through beams that overlap.
 */
const BeamHit = memo(function BeamHit({
  beamId,
  points,
  width,
  onClick,
}: {
  beamId: string;
  points: Vector3[];
  width: number;
  onClick: (ids: string[], clientX: number, clientY: number) => void;
}) {
  const downAt = useRef<{ x: number; y: number } | null>(null);
  const legs = useMemo(() => {
    const result: { position: Vector3; quaternion: Quaternion; length: number }[] = [];
    for (let index = 1; index < points.length; index += 1) {
      const direction = new Vector3().subVectors(points[index], points[index - 1]);
      const length = direction.length();
      if (length < 1e-6) continue;
      result.push({
        position: new Vector3().addVectors(points[index - 1], points[index]).multiplyScalar(0.5),
        quaternion: new Quaternion().setFromUnitVectors(UP, direction.normalize()),
        length,
      });
    }
    return result;
  }, [points]);
  const radius = Math.max(BEAM_HIT_RADIUS_MM, width / 2 + 2);
  const userData = useMemo(() => ({ beamId }), [beamId]);

  const handleDown = (event: ThreeEvent<PointerEvent>) => {
    if (event.nativeEvent.button !== 0) return;
    // the table behind mustn't also take this press as its own click
    event.stopPropagation();
    downAt.current = { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY };
  };
  const handleUp = (event: ThreeEvent<PointerEvent>) => {
    const start = downAt.current;
    downAt.current = null;
    if (!start) return;
    event.stopPropagation();
    const { clientX, clientY } = event.nativeEvent;
    if (Math.hypot(clientX - start.x, clientY - start.y) > CLICK_SLOP_PX) return;
    onClick(beamsHit(event.intersections), clientX, clientY);
  };

  return (
    <group>
      {legs.map((leg, index) => (
        <mesh
          key={index}
          position={leg.position}
          quaternion={leg.quaternion}
          userData={userData}
          onPointerDown={handleDown}
          onPointerUp={handleUp}
        >
          <cylinderGeometry args={[radius, radius, leg.length, 6, 1]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      ))}
    </group>
  );
}, (before, after) =>
  before.beamId === after.beamId &&
  before.width === after.width &&
  before.onClick === after.onClick &&
  before.points.length === after.points.length &&
  before.points.every((point, index) => point.equals(after.points[index])),
);

function beamVectors(components: BuilderComponent[], path: string[]): Vector3[] {
  return beamPoints(components, path).map((point) => new Vector3(...point));
}

/** Points round a circle on the table, closed, for a ground outline. */
function groundCircle([x, , z]: Vec3, radius: number): Vec3[] {
  const steps = 40;
  return Array.from({ length: steps + 1 }, (_, index) => {
    const angle = (index / steps) * Math.PI * 2;
    return [x + Math.cos(angle) * radius, GROUP_OUTLINE_Y_MM, z + Math.sin(angle) * radius];
  });
}

/** just above the table and its frames, so it reads over a frame's tint */
const GROUP_OUTLINE_Y_MM = 1.5;

/**
 * A hovered group's members, ringed on the table in the group's colour: a
 * circle round each part, and each frame's own outline. Light and passing: the
 * parts keep their own colours, which belong to their beam lines.
 */
function GroupOutline({ group, components, frames }: { group: Group; components: BuilderComponent[]; frames: Frame[] }) {
  const members = new Set(group.members);
  return (
    <>
      {components
        .filter((component) => members.has(component.id))
        .map((component) => (
          <Line
            key={component.id}
            points={groundCircle(bodyCentre(component), componentRadius(component) + 10)}
            color={group.color}
            lineWidth={2}
            transparent
            opacity={0.9}
            depthTest={false}
            renderOrder={3}
          />
        ))}
      {frames
        .filter((frame) => members.has(frame.id))
        .map((frame) => (
          <Line
            key={frame.id}
            points={[...frame.corners, frame.corners[0]].map(([x, z]): Vec3 => [x, GROUP_OUTLINE_Y_MM, z])}
            color={group.color}
            lineWidth={2.5}
            transparent
            opacity={0.9}
            depthTest={false}
            renderOrder={3}
          />
        ))}
    </>
  );
}

// ---------------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------------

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
  onBeamClick: (ids: string[], clientX: number, clientY: number) => void;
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
  /** Beam drawing v2 (#463, `?beams=2`): traced light sized by its beam and faded by its power */
  beamsV2: boolean;
  /** the target look prototype (`?look=target`): glowing light, no floor arrows or polarization marks */
  targetLook?: boolean;
  /** how many times its real radius v2 draws traced light */
  beamSize: number;
  view: CameraView;
  fitToken: number;
  dragging: boolean;
  /** the beam line a dragged part is locked onto, drawn faintly while it is */
  snapGuide: [Vec3, Vec3] | null;
  onSurfaceClick: (x: number, z: number) => void;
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
  onFlipAim: (id: string) => void;
  /** a lone selected delay line, whose carriage gets a handle to slide it, and whether it is sliding now */
  stageHandle: { component: BuilderComponent; sliding: boolean } | null;
  onStageHandlePointerDown: (event: ThreeEvent<PointerEvent>) => void;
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
};

/** Hands the camera's turn to the HUD's axis gizmo after every frame drawn. */
function CameraOrientationPublisher() {
  useFrame(({ camera }) => {
    publishCameraOrientation([camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w]);
  });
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
  beamSize,
  view,
  fitToken,
  dragging,
  snapGuide,
  onSurfaceClick,
  onSurfaceDrag,
  onComponentPointerDown,
  onComponentHover,
  rotationHandle,
  onRotationHandlePointerDown,
  placeGhost,
  pendingPlaceId,
  onPlacePending,
  onCancelPending,
  onFlipAim,
  stageHandle,
  onStageHandlePointerDown,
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
  const selectedPosition = useMemo(
    () => {
      const part = primary ? componentById(components, primary) : undefined;
      return part ? bodyCentre(part) : null;
    },
    [components, primary],
  );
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
  const routeColor = useCallback((route: LightRoute) => {
    if (route.beam) return route.beam.color;
    const laser = components.find((part) => part.id === route.laserId);
    return laser ? laserLightColor(laser) : LASER_LIGHT_COLORS[0];
  }, [components]);
  const shareOf = useMemo(() => powerShares(components
    .filter((part) => part.type === "laser-source" && part.on !== false)
    .map((laser) => ({ id: laser.id, powerMw: laser.powerMw }))), [components]);
  // a dark Beam (its laser is off) is drawn neither as light nor by hand
  const matchedDrawnBeamIds = useMemo(() => new Set([...routes.flatMap((route) => route.beam ? [route.beam.id] : []), ...trace.darkBeamIds ?? []]), [routes, trace]);
  // one list for every drawn Beam, so light running back along another Beam's line steps aside from its arrow too
  const floorArrows = useMemo(() => {
    // the target look shows direction along the light itself, not on the table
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
        add(`route:${key}`, [segment.fromMm, segment.toMm], fade, routeColor(route));
      }
    } else {
      for (const route of routes) {
        const beam = route.beam;
        const reveal = !beam && (hoveredRouteId === route.id || hoveredRouteId === "*");
        if (beam ? beam.arrows === false || !isBeamDrawn(beam, shown) : !reveal) continue;
        const fade = beam && isBeamFaded(beam, shown) ? FADED_BEAM_FACTOR : 1;
        route.segments.forEach((segment, index) => add(`route:${route.id}-${index}`, [segment.fromMm, segment.toMm], fade, routeColor(route)));
      }
    }
    if (beamDraft.length >= 2) add("draft", beamPoints(components, beamDraft), 1);
    return placeFloorArrows(legs);
  }, [beams, matchedDrawnBeamIds, shown, components, routes, hoveredRouteId, beamDraft, v2Drawing, v2Legs, routeColor, targetLook]);
  const traceDistances = useMemo(() => showDistances
    ? tracedDistanceLegs(routes, components)
    : [], [showDistances, routes, components]);
  const shownComponents = useMemo(
    () => components.filter((component) => shown.components.has(component.id) && (showMonitors || component.type !== "monitor")),
    [components, shown, showMonitors],
  );
  const shownFrames = useMemo(() => frames.filter((frame) => isFrameDrawn(frame, shown)), [frames, shown]);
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
      orthographic
      // PCF: three r18x dropped PCFSoftShadowMap (R3F's "soft"); PCF is now the soft one.
      shadows={blueprint ? false : "percentage"}
      frameloop="demand"
      // deep enough for a layout reaching the guard, in any view
      camera={{ position: [1400, 1150, 1400], near: -16000, far: 20000, zoom: 1 }}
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
      <CameraOrientationPublisher />
      {/* before the labels, so a zoom sizes them before they are placed */}
      <LabelZoom />
      <TabletopLabels>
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

      <TableSurface palette={palette} lighting={lighting} onSurfaceClick={onSurfaceClick} />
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
      {pendingPlaceId !== null && !dragging ? (
        <PendingPlaceIsland
          component={componentById(components, pendingPlaceId)}
          onPlace={onPlacePending}
          onCancel={onCancelPending}
        />
      ) : null}
      {components.filter((part) => part.type === "mirror-mount" || part.type === "beam-splitter").map((part) => {
        const point = referencePoint(part);
        const shown = selection.includes(part.id) || hoveredId === part.id;
        return (
          <Fragment key={`aim-${part.id}`}>
            {shown ? (
              <Html position={[point[0] + componentRadius(part) + 66, point[1] + 8, point[2]]} center>
                <button type="button" className="builderAimHint" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onFlipAim(part.id); }} aria-label={`Flip ${part.label || part.id}`}>
                  <kbd>F</kbd><span>Flip</span>
                </button>
              </Html>
            ) : null}
          </Fragment>
        );
      })}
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
              <BeamHit beamId={beam.id} points={points} width={beam.width ?? BEAM_WIDTH_MM} onClick={onBeamClick} />
            ) : null}
          </Fragment>
        );
      })}

      {v2Drawing ? null : <TraceGuides trace={trace} beams={beams} components={components} blueprintInk={blueprintInk} />}
      {targetLook ? null : <PolarizationMarks trace={trace} beams={beams} components={components} isDrawn={isTracedBeamDrawn} blueprintInk={blueprintInk} />}
      {v2Drawing ? v2Legs.map(({ key, segment, route }) => {
        const beam = route.beam;
        const ghost = Boolean(beam?.hidden && beam.id === ghostBeamId);
        const fade = beam && isBeamFaded(beam, shown) ? FADED_BEAM_FACTOR : 1;
        const selectionId = branchSelectionId(route);
        return (
          <Fragment key={key}>
            <TracedTube
              fromMm={segment.fromMm}
              toMm={segment.toMm}
              rings={tubeRings(segment.gaussian, Math.hypot(...segment.toMm.map((value, axis) => value - segment.fromMm[axis])), beamSize)}
              color={routeColor(route)}
              opacity={powerOpacity(shareOf(route.laserId, segment.power)) * fade}
              selected={selectionId === selectedBeamId}
              core={beam ? beam.arrows !== false : true}
              ghost={ghost}
              labelsAvoid
              glow={targetLook ? palette.mode : undefined}
            />
            {beamsInteractive ? (
              <BeamHit beamId={selectionId} points={[new Vector3(...segment.fromMm), new Vector3(...segment.toMm)]} width={BEAM_WIDTH_MM} onClick={onBeamClick} />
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
          color={routeColor(route)}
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
        enabled={!dragging}
        enableRotate
        // a turntable: it orbits all the way round, but never under the table
        maxPolarAngle={Math.PI / 2 - 0.05}
        enableZoom
        // the wheel zooms toward the point under the cursor
        zoomToCursor
        enablePan
        zoomSpeed={0.9}
        minZoom={0.2}
        maxZoom={14}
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
      <TwistOrbit pivotRef={pivotRef} />
      <CameraRig
        view={view}
        fitToken={fitToken}
        components={shownComponents}
        frames={shownFrames}
        pivotRef={pivotRef}
      />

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
            <Bloom mipmapBlur luminanceThreshold={GLOW_BLOOM_THRESHOLD} luminanceSmoothing={0.1} intensity={0.9} radius={0.6} />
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
    </Canvas>
  );
}
