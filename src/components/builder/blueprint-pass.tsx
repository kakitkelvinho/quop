"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  BackSide,
  DoubleSide,
  BufferGeometry,
  LineBasicMaterial,
  LineSegments,
  Material,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OrthographicCamera,
  type EdgesGeometry,
} from "three";

import { blueprintSeeThrough, featureEdges, isBlueprintMaterial } from "@/components/builder/blueprint-geometry";

import { BLUEPRINT_NEON } from "@/components/builder/scene-theme";

export const BLUEPRINT_STYLES = {
  light: { paper: "#ffffff", fill: "#ffffff", ink: "#111111", hullPx: 0.9 },
  // black of space with a neon outline; the canvas adds a glow (builder-canvas.tsx, Bloom)
  dark: { paper: "#000000", fill: "#000000", ink: BLUEPRINT_NEON, hullPx: 1.2 },
} as const;

/** how clear a ghost is drawn in the Blueprint theme, against 1 for a solid part */
export const GHOST_BLUEPRINT_OPACITY = 0.5;

/** a part under a group flagged this way is a ghost: a preview that is not solid yet */
export const GHOST_FLAG = "ghostPart";

function underGhost(object: Object3D): boolean {
  for (let node: Object3D | null = object; node; node = node.parent) if (node.userData[GHOST_FLAG]) return true;
  return false;
}

export type BlueprintStyle = (typeof BLUEPRINT_STYLES)[keyof typeof BLUEPRINT_STYLES];

type SavedMesh = {
  geometry: BufferGeometry;
  material: Material;
  castShadow: boolean;
  replacement: MeshBasicMaterial;
  extras: Object3D[];
};

/**
 * Draws the scene as a blueprint. With `ghostsOnly`, in the other themes, it draws only ghosts that way,
 * as outlines the scene shows through, and leaves every solid part as it is.
 */
export function BlueprintPass({ style, ghostsOnly = false }: { style: BlueprintStyle; ghostsOnly?: boolean }) {
  const saved = useRef(new Map<Mesh, SavedMesh>());
  const invalidate = useThree((state) => state.invalidate);
  const hullOffset = useRef({ value: 1 });
  const materials = useMemo(() => {
    const fill = new MeshBasicMaterial({ color: style.fill, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const fillBack = fill.clone();
    fillBack.side = BackSide;
    const fillDouble = fill.clone();
    fillDouble.side = DoubleSide;
    const glass = new MeshBasicMaterial({ color: style.fill, toneMapped: false, transparent: true, opacity: 0, depthWrite: false });
    const line = new LineBasicMaterial({ color: style.ink, toneMapped: false });
    const hull = new MeshBasicMaterial({ color: style.ink, toneMapped: false, side: BackSide });
    hull.onBeforeCompile = (shader) => {
      shader.uniforms.uHull = hullOffset.current;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uHull;")
        .replace("#include <begin_vertex>", "vec3 transformed = position + normalize(normal) * uHull;");
    };
    // Blueprint ghost: the same look, less opaque. Other themes: lines only, with an invisible
    // fill that still hides the lines behind it.
    const clear = ghostsOnly ? {} : { transparent: true, opacity: GHOST_BLUEPRINT_OPACITY };
    const ghostFill = ghostsOnly
      ? new MeshBasicMaterial({ colorWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
      : new MeshBasicMaterial({ color: style.fill, toneMapped: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, ...clear });
    const ghostFillBack = ghostFill.clone();
    ghostFillBack.side = BackSide;
    const ghostFillDouble = ghostFill.clone();
    ghostFillDouble.side = DoubleSide;
    const ghostLine = new LineBasicMaterial({ color: style.ink, toneMapped: false, ...clear });
    const ghostHull = new MeshBasicMaterial({ color: style.ink, toneMapped: false, side: BackSide, ...clear });
    ghostHull.onBeforeCompile = hull.onBeforeCompile;
    return { fill, fillBack, fillDouble, glass, line, hull, ghostFill, ghostFillBack, ghostFillDouble, ghostLine, ghostHull };
  }, [style, ghostsOnly]);
  const edges = useRef(new Map<BufferGeometry, EdgesGeometry>());

  useEffect(() => {
    const map = saved.current;
    const cache = edges.current;
    return () => {
      for (const [mesh, original] of map) {
        mesh.material = original.material;
        mesh.castShadow = original.castShadow;
        for (const extra of original.extras) mesh.remove(extra);
      }
      map.clear();
      for (const geometry of cache.values()) geometry.dispose();
      cache.clear();
      for (const material of Object.values(materials)) material.dispose();
      invalidate();
    };
  }, [invalidate, materials]);

  useFrame(({ scene, camera }) => {
    if (camera instanceof OrthographicCamera) hullOffset.current.value = style.hullPx / camera.zoom;
    const map = saved.current;
    for (const [mesh] of map) if (!mesh.parent) map.delete(mesh);
    scene.traverse((object) => {
      if (!(object instanceof Mesh) || object.userData.blueprintExtra) return;
      let previous = map.get(object);
      if (previous && (object.geometry !== previous.geometry ||
        object.material !== previous.replacement)) {
        for (const extra of previous.extras) object.remove(extra);
        if (object.material === previous.replacement) object.material = previous.material;
        object.castShadow = previous.castShadow;
        map.delete(object);
        previous = undefined;
      }
      if (previous) return;
      const ghost = underGhost(object);
      if (ghostsOnly && !ghost) return;
      if (!isBlueprintMaterial(object.material)) return;
      const material = object.material;
      const seeThrough = blueprintSeeThrough(material);
      let geometry = edges.current.get(object.geometry);
      if (!geometry) {
        geometry = featureEdges(object.geometry);
        edges.current.set(object.geometry, geometry);
      }
      const lines = new LineSegments(geometry, ghost ? materials.ghostLine : materials.line);
      lines.userData.blueprintExtra = true;
      lines.raycast = () => {};
      const extras: Object3D[] = [lines];
      // An inverted hull fills the reverse side of a two-sided sheet instead of outlining it.
      if (!seeThrough && material.side !== DoubleSide) {
        const hull = new Mesh(object.geometry, ghost ? materials.ghostHull : materials.hull);
        hull.userData.blueprintExtra = true;
        hull.raycast = () => {};
        // After every fill, so an outline ghost's invisible fill, which still writes depth, hides the
        // hull inside the silhouette and leaves only its rim: the outline of a round post.
        hull.renderOrder = 1;
        extras.push(hull);
      }
      for (const extra of extras) object.add(extra);
      const replacement = seeThrough ? materials.glass
        : material.side === DoubleSide ? (ghost ? materials.ghostFillDouble : materials.fillDouble)
        : material.side === BackSide ? (ghost ? materials.ghostFillBack : materials.fillBack)
        : ghost ? materials.ghostFill : materials.fill;
      map.set(object, { geometry: object.geometry, material, castShadow: object.castShadow, replacement, extras });
      object.material = replacement;
      object.castShadow = false;
    });
  });

  return null;
}
