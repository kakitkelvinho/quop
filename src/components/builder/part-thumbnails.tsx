"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useMemo, useRef, useSyncExternalStore } from "react";
import { Box3, Group, NeutralToneMapping, OrthographicCamera, Sphere, Vector3 } from "three";

import { BLUEPRINT_STYLES, BlueprintPass } from "@/components/builder/blueprint-pass";
import { ComponentMesh } from "@/components/builder/component-models";
import { PART_GROUPS } from "@/components/builder/part-groups";
import type { ScenePalette } from "@/components/builder/scene-theme";
import { newComponent, type BlockSymbol, type ComponentType } from "@/components/builder/types";

export type ThumbnailPart = { type: ComponentType; symbol?: BlockSymbol };

export const EVERY_PART: ThumbnailPart[] = PART_GROUPS.flatMap(({ entries }) => entries.map(({ type, symbol }) => ({ type, symbol })));

/** pixels a thumbnail is drawn at; the panel shows it smaller, so it stays sharp on a dense screen */
const THUMB_PX = 160;
/** the fraction of the picture the part's bounding sphere fills */
const FILL = 0.86;
/** frames a part is left to mount, and for the Blueprint pass to restyle it, before it is photographed */
const SETTLE_FRAMES = 3;
/** looking down at 35°, from the corner where X and Z meet: the table's usual isometric view */
const VIEW_DIRECTION = new Vector3(1, 0.82, 1).normalize();

const cache = new Map<string, string>();
const listeners = new Set<() => void>();
let version = 0;

/** a thumbnail depends on the look the scene has now, so a new theme or mode photographs the parts again */
export function thumbnailKey(palette: ScenePalette, { type, symbol }: ThumbnailPart): string {
  return `${palette.theme}/${palette.mode}/${type}/${symbol ?? ""}`;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The picture of each part, by key, as it is made; the maker below fills them in one by one. */
export function useThumbnails(): (key: string) => string | undefined {
  useSyncExternalStore(subscribe, () => version, () => 0);
  return (key) => cache.get(key);
}

function Photographer({ part, palette }: { part: ThumbnailPart; palette: ScenePalette }) {
  const settled = useRef(0);
  const root = useRef<Group>(null);
  const { type, symbol } = part;
  const component = useMemo(() => newComponent(type, "thumbnail", 0, 0, symbol ? { symbol } : undefined), [type, symbol]);
  const blueprint = palette.theme === "blueprint";

  useFrame(({ gl, scene, camera }) => {
    if (cache.has(thumbnailKey(palette, part)) || !root.current || !(camera instanceof OrthographicCamera)) return;
    if (++settled.current < SETTLE_FRAMES) return;
    const sphere = new Box3().setFromObject(root.current).getBoundingSphere(new Sphere());
    camera.position.copy(sphere.center).addScaledVector(VIEW_DIRECTION, 2000);
    camera.lookAt(sphere.center);
    camera.zoom = (THUMB_PX / 2 * FILL) / Math.max(sphere.radius, 1);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    gl.render(scene, camera);
    cache.set(thumbnailKey(palette, part), gl.domElement.toDataURL("image/png"));
    version += 1;
    for (const listener of listeners) listener();
  });

  return (
    <>
      {blueprint ? <BlueprintPass style={BLUEPRINT_STYLES[palette.mode]} /> : (
        <>
          <ambientLight intensity={1.1} />
          <directionalLight position={[600, 1200, 400]} intensity={2.2} />
          <directionalLight position={[-600, 400, -300]} intensity={0.7} />
        </>
      )}
      <group ref={root}>
        <ComponentMesh
          component={component}
          palette={palette}
          selected={false}
          hovered={false}
          showLabel={false}
          showPosts
          onPointerDown={noop}
          onPointerOver={noop}
          onPointerOut={noop}
        />
      </group>
    </>
  );
}

function noop() {}

/**
 * Photographs each part not yet in the cache, one after another, in an off-screen canvas of its
 * own, in the isometric view and the scene's look. One WebGL context serves them all. It takes
 * the first part in the list still to do each time, so a list that puts other parts first is
 * followed at once.
 */
export function PartThumbnailMaker({ parts, palette }: { parts: ThumbnailPart[]; palette: ScenePalette }) {
  useThumbnails();
  const todo = [...new Map(parts.map((part) => [thumbnailKey(palette, part), part]))]
    .filter(([key]) => !cache.has(key))
    .map(([, part]) => part);
  if (!todo.length) return null;
  return (
    <div aria-hidden="true" style={{ position: "fixed", left: -9999, top: 0, width: THUMB_PX, height: THUMB_PX, pointerEvents: "none" }}>
      <Canvas
        // keyed by the look alone: keyed by what is left to do, each photo would build a new WebGL context
        key={`${palette.theme}/${palette.mode}`}
        orthographic
        frameloop="always"
        dpr={1}
        camera={{ near: -10000, far: 10000, zoom: 1 }}
        gl={{ alpha: true, antialias: true, preserveDrawingBuffer: true, toneMapping: NeutralToneMapping }}
      >
        <Photographer key={thumbnailKey(palette, todo[0])} part={todo[0]} palette={palette} />
      </Canvas>
    </div>
  );
}
