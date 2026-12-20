"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useRef, useState, useSyncExternalStore } from "react";
import { Box3, Group, NeutralToneMapping, OrthographicCamera, Sphere, Vector3 } from "three";

import { BLUEPRINT_STYLES, BlueprintPass } from "@/components/builder/blueprint-pass";
import { ComponentMesh } from "@/components/builder/component-models";
import type { ScenePalette } from "@/components/builder/scene-theme";
import { newComponent, type BlockSymbol, type ComponentType } from "@/components/builder/types";

export type ThumbnailPart = { type: ComponentType; symbol?: BlockSymbol };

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

function Photographer({ parts: todo, palette, onDone }: { parts: ThumbnailPart[]; palette: ScenePalette; onDone: () => void }) {
  // Each photo re-renders the panel with one part fewer to do; this works through the list it began with.
  const [parts] = useState(todo);
  const [index, setIndex] = useState(0);
  const settled = useRef(0);
  const root = useRef<Group>(null);
  const part = parts[index];
  const [current, setCurrent] = useState(() => part ? newComponent(part.type, "thumbnail", 0, 0, part.symbol ? { symbol: part.symbol } : undefined) : null);
  const blueprint = palette.theme === "blueprint";

  useFrame(({ gl, scene, camera }) => {
    if (!part || !root.current || !(camera instanceof OrthographicCamera)) return;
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
    settled.current = 0;
    if (index + 1 >= parts.length) {
      onDone();
      return;
    }
    const next = parts[index + 1];
    setIndex(index + 1);
    setCurrent(newComponent(next.type, "thumbnail", 0, 0, next.symbol ? { symbol: next.symbol } : undefined));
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
        {current ? (
          <ComponentMesh
            key={`${current.type}${current.symbol ?? ""}`}
            component={current}
            palette={palette}
            selected={false}
            hovered={false}
            showLabel={false}
            showPosts
            onPointerDown={noop}
            onPointerOver={noop}
            onPointerOut={noop}
          />
        ) : null}
      </group>
    </>
  );
}

function noop() {}

/**
 * Photographs each part not yet in the cache, one after another, in an off-screen canvas of its
 * own, in the isometric view and the scene's look. One WebGL context serves them all.
 */
export function PartThumbnailMaker({ parts, palette }: { parts: ThumbnailPart[]; palette: ScenePalette }) {
  const [, finish] = useState(0);
  const todo = parts.filter((part) => !cache.has(thumbnailKey(palette, part)));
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
        <Photographer parts={todo} palette={palette} onDone={() => finish((count) => count + 1)} />
      </Canvas>
    </div>
  );
}
