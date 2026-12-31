"use client";

// The camera: fitting the layout, label zoom, orbiting about a pivot, and the table plane under the pointer.

import { useThree, useFrame } from "@react-three/fiber";
import { useRef, type RefObject, useLayoutEffect, useEffect } from "react";
import {
  Vector3, Box3, OrthographicCamera, PerspectiveCamera, Matrix4, type Object3D, Plane, type Ray, Raycaster, Vector2, Quaternion,
} from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { type ScreenPoint, type Twist, startTwist, touchAngleRad, stepTwist } from "@/components/builder/twist-gesture";
import { type Fingers, slideDownPx, tiltedRad, tiltIntent } from "@/components/builder/tilt-gesture";
import {
  type BuilderComponent, type Frame, BEAM_HEIGHT_MM, bodyCentre, componentRadius, COMPONENT_SPECS, type Vec3,
} from "@/components/builder/types";

export type CameraView = "iso" | "top";

type ControlsLike = { target: Vector3; update: () => void };

/**
 * The box the components fill: their footprints on the table, from the table
 * up to the top of the tallest part, and the corners of any shown frames
 * passed in. An empty table frames the 800 × 600 mm breadboard the builder
 * used to be bounded by, so a fresh scene looks the same as it always has.
 */
export function layoutBox(components: BuilderComponent[], frames: Frame[] = []): Box3 {
  return itemBoxes(components, frames).reduce((box, item) => box.union(item), new Box3());
}

/** The same, one box for each component and shown frame. */
export function itemBoxes(components: BuilderComponent[], frames: Frame[] = []): Box3[] {
  const shown = frames.filter((frame) => !frame.hidden);
  if (components.length === 0 && shown.length === 0) {
    return [new Box3(
      new Vector3(-420, 0, -320),
      new Vector3(420, BEAM_HEIGHT_MM + 30, 320),
    )];
  }
  return [
    ...components.map((component) => {
      const [x, y, z] = bodyCentre(component);
      const radius = componentRadius(component);
      return new Box3(
        new Vector3(x - radius, 0, z - radius),
        new Vector3(x + radius, y + COMPONENT_SPECS[component.type].top, z + radius),
      );
    }),
    ...shown.map((frame) => new Box3().setFromPoints(frame.corners.map(([x, z]) => new Vector3(x, 0, z)))),
  ];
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
/**
 * On a screen narrower than this (an upright phone) the fit goes by each part's
 * own box: seen at a slant, the whole layout's box has empty corners, which make
 * the example about a fifth smaller. A wider screen keeps that room for the labels.
 */
const NARROW_SCREEN_PX = 640;
/** How far in from each edge of the screen the HUD reaches, px. */
export type Insets = { topPx: number; rightPx: number; bottomPx: number; leftPx: number };
const FIT_INSETS: Insets = {
  topPx: FIT_INSET_Y_PX,
  rightPx: FIT_INSET_X_PX,
  bottomPx: FIT_INSET_Y_PX + FIT_STATUS_BAR_PX,
  leftPx: FIT_INSET_X_PX,
};
/** the name tags stand above the parts in screen pixels, not millimetres */
const FIT_LABEL_PX = 28;

/**
 * The least and most labels are scaled by the zoom: zoomed out they keep their set size, so they stay readable;
 * zoomed in they grow up to 2.5×. Past that a close-up has no room left for its names, which then cover the parts
 * they name.
 */
const LABEL_ZOOM_MIN = 1;
const LABEL_ZOOM_MAX = 2.5;

/**
 * Labels grow with the zoom, as a label stuck on the table would: at the
 * fitted view they are their set size, twice the zoom twice the size, up to
 * LABEL_ZOOM_MAX; zoomed out past the fit they keep their set size. It sets --zoom-scale on the
 * element drei's Html labels sit in (Html's own target: `events.connected`,
 * else the canvas's parent), which the CSS multiplies in.
 */
export function LabelZoom() {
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

type Fit = {
  view: CameraView;
  components: BuilderComponent[];
  frames: Frame[];
  /** what a touch screen's controls leave to fit into; there the fit goes by each part's own box whichever way it is held */
  touchInsets?: Insets;
};

/** Points the camera so the layout fills what the controls leave of the screen. Returns the table point it then orbits. */
export function fitCamera(cam: OrthographicCamera, size: { width: number; height: number }, { view, components, frames, touchInsets }: Fit): Vector3 {
  const { topPx, rightPx, bottomPx, leftPx } = touchInsets ?? FIT_INSETS;
  const byPart = touchInsets !== undefined || size.width < NARROW_SCREEN_PX;
  const distance = 1400;
  const box = layoutBox(components, frames);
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

  const fitted = byPart ? itemBoxes(components, frames) : [box];
  for (const { min, max } of fitted) {
    for (const x of [min.x - margin, max.x + margin]) {
      for (const z of [min.z - margin, max.z + margin]) {
        for (const y of [min.y, max.y]) {
          const point = new Vector3(x, y, z).applyMatrix4(inverse);
          minX = Math.min(minX, point.x);
          maxX = Math.max(maxX, point.x);
          minY = Math.min(minY, point.y);
          maxY = Math.max(maxY, point.y);
        }
      }
    }
  }

  const spanX = Math.max(maxX - minX, 1);
  const spanY = Math.max(maxY - minY, 1);
  // The HUD islands float over the canvas edges; fit into what they leave.
  const usableWidth = Math.max(size.width - leftPx - rightPx, 1);
  const usableHeight = Math.max(size.height - topPx - bottomPx - FIT_LABEL_PX, 1);
  cam.zoom = Math.min(usableWidth / spanX, usableHeight / spanY) * 0.96;
  cam.updateProjectionMatrix();

  // Slide the view so the box sits mid-screen (a little low, leaving the
  // tags room above), then back along the line of sight so the orbit
  // target stays on the table.
  const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
  const up = new Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  const forward = cam.getWorldDirection(new Vector3());
  const target = centre
    .clone()
    .addScaledVector(right, (minX + maxX) / 2 + (rightPx - leftPx) / 2 / cam.zoom)
    .addScaledVector(up, (minY + maxY) / 2 + (FIT_LABEL_PX + topPx - bottomPx) / 2 / cam.zoom);
  target.addScaledVector(forward, -target.y / forward.y);
  cam.position.add(target).sub(centre);
  cam.lookAt(target);
  cam.updateMatrixWorld();
  return target;
}

export function CameraRig({
  view,
  fitToken,
  components,
  frames,
  pivotRef,
  touchInsets,
}: {
  view: CameraView;
  fitToken: number;
  components: BuilderComponent[];
  frames: Frame[];
  pivotRef: RefObject<Vector3 | null>;
  touchInsets?: Insets;
}) {
  // `get()` reaches the live camera imperatively; the size selector is here so
  // the fit re-runs when the panel is resized.
  const get = useThree((state) => state.get);
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  // read at fit time, not a dependency: a drag must not reframe the view
  const latest = useRef({ components, frames });
  useLayoutEffect(() => {
    latest.current = { components, frames };
  }, [components, frames]);

  useEffect(() => {
    const store = get();
    const cam = store.camera as OrthographicCamera;
    const controls = store.controls as ControlsLike | null;
    const target = fitCamera(cam, { width, height }, { view, ...latest.current, touchInsets });
    cam.userData.fitZoom = cam.zoom;
    cam.userData.fits = (cam.userData.fits ?? 0) + 1;

    // a snap-back is not an orbit: let go of the last drag's pivot first
    pivotRef.current = null;
    if (controls) {
      controls.target.copy(target);
      controls.update();
    }
  }, [get, pivotRef, width, height, view, fitToken, touchInsets]);

  return null;
}

/** how far inside the free part of the screen the selected part is kept, px: room for its label and its foot */
const CLEAR_TOP_PX = 90;
const CLEAR_BOTTOM_PX = 48;
const CLEAR_SIDE_PX = 48;

/**
 * On a phone the controls rise over the lower table, and on a tablet a panel opens over its right.
 * Whenever they change size, or the selected part moves, this slides the view just far enough to
 * keep the part on what they leave of the screen.
 */
export function KeepSelectedClear({
  position,
  radiusMm,
  cover,
  dragging,
}: {
  position: Vec3 | null;
  /** how far the part reaches from its position */
  radiusMm: number;
  /** what the controls cover now */
  cover: Insets;
  dragging: boolean;
}) {
  const get = useThree((state) => state.get);
  const { topPx, rightPx, bottomPx, leftPx } = cover;
  // turning the screen refits the view, which can put the part back under a sheet
  const size = useThree((state) => state.size);
  const [x, y, z] = position ?? [];
  useEffect(() => {
    if (dragging || x === undefined || y === undefined || z === undefined) return;
    const { camera, controls } = get();
    if (!(camera instanceof OrthographicCamera)) return;
    camera.updateMatrixWorld();
    const seen = new Vector3(x, y, z).project(camera);
    const screenX = ((seen.x + 1) / 2) * size.width;
    const screenY = ((1 - seen.y) / 2) * size.height;
    const bottom = size.height - bottomPx - CLEAR_BOTTOM_PX;
    // a sheet can leave less than both margins ask for: then the part sits in the middle of what is left
    const top = Math.min(topPx + CLEAR_TOP_PX, (topPx + size.height - bottomPx) / 2);
    // a panel at the side would hide half of a wide part that only had its middle clear
    const sidePx = Math.min(Math.max(CLEAR_SIDE_PX, radiusMm * camera.zoom), (size.width - leftPx - rightPx) / 2);
    const byX = Math.min(Math.max(screenX, leftPx + sidePx), size.width - rightPx - sidePx) - screenX;
    const byY = Math.max(Math.min(screenY, bottom), top) - screenY;
    if (Math.abs(byX) < 0.5 && Math.abs(byY) < 0.5) return;
    const shift = new Vector3()
      .addScaledVector(new Vector3().setFromMatrixColumn(camera.matrixWorld, 0), -byX / camera.zoom)
      .addScaledVector(new Vector3().setFromMatrixColumn(camera.matrixWorld, 1), byY / camera.zoom);
    camera.position.add(shift);
    camera.updateMatrixWorld();
    const orbit = controls as ControlsLike | null;
    if (orbit) {
      orbit.target.add(shift);
      orbit.update();
    }
  }, [get, x, y, z, radiusMm, topPx, rightPx, bottomPx, leftPx, dragging, size]);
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
 * CAD-style orbit: a drag turns the view about the point under the cursor
 * when it starts (a part, or else the table), not about the controls' target
 * in the middle of the screen. OrbitControls can only turn about its target,
 * and moving the target to the pivot would jump the view, so instead each
 * step's rotation is re-centred: after the controls turn the camera about the
 * target, camera and target shift together by `(q − I)(target − pivot)`,
 * which is the same turn taken about the pivot. The pivot holds for the whole
 * drag and its damped tail; a pan or a zoom has no rotation, so no shift.
 */
export function OrbitPivot({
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
      if (!isOrbitPress(event)) return;
      pivotRef.current = pickPivot(event);
      // a camera placed since the last turn is not part of this one
      lastQuaternion.copy(get().camera.quaternion);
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
 * on a map, and sliding up or down together tilt it. OrbitControls' touch modes
 * can do neither, so this listens beside them. Its pinch and two-finger pan keep
 * working through a twist, which moves neither the fingers' midpoint nor their
 * spread, and which turns about the vertical only. A tilt does move the midpoint,
 * so it stills both, and takes back the few pixels they panned before it was one.
 */
export function TwoFingerOrbit({ pivotRef }: { pivotRef: RefObject<Vector3 | null> }) {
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
    let began: { fingers: Fingers; position: Vector3; target: Vector3; zoom: number } | null = null;
    let intent: ReturnType<typeof tiltIntent> = "undecided";
    let tiltFrom: Fingers | null = null;
    const right = new Vector3();

    const pair = (): Fingers | null => {
      if (touches.size !== 2) return null;
      const [a, b] = touches.values();
      return [a, b];
    };

    /** The table at a point on screen, from −1 to 1 both ways with y up. */
    const tablePointAt = (x: number, y: number): Vector3 => {
      pointer.set(x, y);
      const { camera } = get();
      raycaster.setFromCamera(pointer, camera);
      const onTable = raycaster.ray.intersectPlane(TABLE_PLANE, new Vector3());
      // seen from low down, the table under the fingers can be metres off, and turning about it
      // would throw the parts off the screen: then it is the middle of the view
      const reachMm = camera instanceof PerspectiveCamera
        ? camera.position.distanceTo(controls.target) * Math.tan((camera.fov * Math.PI) / 360)
        : element.clientHeight / 2 / camera.zoom;
      return onTable && onTable.distanceTo(controls.target) <= reachMm ? onTable : controls.target.clone();
    };

    const tablePointBetween = (a: ScreenPoint, b: ScreenPoint): Vector3 => {
      const rect = element.getBoundingClientRect();
      return tablePointAt(
        (((a.x + b.x) / 2 - rect.left) / rect.width) * 2 - 1,
        -(((a.y + b.y) / 2 - rect.top) / rect.height) * 2 + 1,
      );
    };

    const endTilt = () => {
      if (!tiltFrom) return;
      tiltFrom = null;
      controls.enablePan = true;
      controls.enableZoom = true;
    };

    const tilt = (fingers: Fingers) => {
      const { camera } = get();
      if (!began) return;
      if (!tiltFrom) {
        tiltFrom = fingers;
        controls.enablePan = false;
        controls.enableZoom = false;
        camera.position.copy(began.position);
        controls.target.copy(began.target);
        if (camera instanceof OrthographicCamera) camera.zoom = began.zoom;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        // about the middle of the view, which stays where it is, wherever the fingers are
        pivot = tablePointAt(0, 0);
      }
      if (!pivot) return;
      const polarRad = controls.getPolarAngle();
      const turnRad = tiltedRad(polarRad, slideDownPx(tiltFrom, fingers), element.clientHeight, controls.maxPolarAngle) - polarRad;
      tiltFrom = fingers;
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      camera.position.sub(pivot).applyAxisAngle(right, turnRad).add(pivot);
      controls.target.sub(pivot).applyAxisAngle(right, turnRad).add(pivot);
      pivotRef.current = null;
      controls.update();
    };

    const restart = () => {
      endTilt();
      const fingers = pair();
      const { camera } = get();
      intent = "undecided";
      began = fingers && { fingers, position: camera.position.clone(), target: controls.target.clone(), zoom: camera.zoom };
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
      if (!twist || !pivot || !fingers || !began || !controls.enabled) return;
      if (intent === "undecided") intent = twist.engaged ? "other" : tiltIntent(began.fingers, fingers);
      if (intent === "tilt") {
        tilt(fingers);
        return;
      }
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
      endTilt();
      element.removeEventListener("pointerdown", onDown, true);
      element.removeEventListener("pointermove", onMove, true);
      element.removeEventListener("pointerup", onUp, true);
      element.removeEventListener("pointercancel", onUp, true);
    };
  }, [controls, get, pivotRef]);

  return null;
}
