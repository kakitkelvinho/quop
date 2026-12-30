"use client";

// Lights, shadows, motion shading, the render budget and the backdrop.

import { Environment, Lightformer } from "@react-three/drei";
import { useThree, useFrame } from "@react-three/fiber";
import { useRef, useEffect, useMemo, useLayoutEffect, memo } from "react";
import {
  Vector3, Quaternion, OrthographicCamera, PerspectiveCamera, type DirectionalLight, BackSide, CanvasTexture, SRGBColorSpace,
  type Mesh,
} from "three";
import { motionShade } from "@/components/builder/motion-shading";
import { FRESH_WATCH, watchFrame, endRun } from "@/components/builder/graphics-quality";
import type { ScenePalette, Lighting } from "@/components/builder/scene-theme";
import type { BuilderComponent } from "@/components/builder/types";
import { layoutBox } from "@/components/builder/canvas-camera";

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
export function FrameWatcher({ dragging, onSlow }: { dragging: boolean; onSlow: () => void }) {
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
export function MotionShading({ ao, occlusion, dragging }: { ao: () => AoPass | null; occlusion: number; dragging: boolean }) {
  const invalidate = useThree((state) => state.invalidate);
  const lastView = useRef({ position: new Vector3(), quaternion: new Quaternion(), zoom: 0 });
  const fade = useRef(1);
  const lastFrame = useRef<number | null>(null);
  const reducedMotion = useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)"), []);

  useEffect(() => {
    if (!dragging) invalidate();
  }, [dragging, invalidate]);

  useFrame(({ camera }) => {
    if (camera.userData.posing) {
      const pass = ao();
      if (pass) { pass.enabled = true; pass.configuration.intensity = occlusion; }
      return;
    }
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

export function RenderBudget() {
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
export type AoPass = { enabled: boolean; configuration: { intensity: number } };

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
export function Lights({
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
export const RingRoom = memo(function RingRoom({ dark }: { dark: boolean }) {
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
export function Backdrop({ stops }: { stops: ScenePalette["backdrop"] }) {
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
    if (!mesh) return;
    const awayMm = camera.far * 0.9;
    camera.getWorldDirection(forward);
    mesh.position
      .copy(camera.position)
      .addScaledVector(forward, awayMm);
    mesh.quaternion.copy(camera.quaternion);
    if (camera instanceof PerspectiveCamera) {
      const heightMm = 2 * awayMm * Math.tan((camera.fov * Math.PI) / 360);
      mesh.scale.set(heightMm * camera.aspect, heightMm, 1);
    } else {
      mesh.scale.set((camera.right - camera.left) / camera.zoom, (camera.top - camera.bottom) / camera.zoom, 1);
    }
  });

  return (
    <mesh ref={plane} raycast={() => {}} renderOrder={-1}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial map={texture} toneMapped={false} depthWrite={false} />
    </mesh>
  );
}
