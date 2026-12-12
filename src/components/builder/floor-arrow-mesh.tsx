"use client";

import { Line } from "@react-three/drei";
import { memo, useMemo } from "react";
import { DoubleSide, Shape, Vector2 } from "three";

import { floorArrowOutline, type FloorArrow } from "@/components/builder/floor-arrows";
import type { Vec3 } from "@/components/builder/types";

/**
 * 0.3 mm over the hole grid's plate (0.4 mm), so it doesn't z-fight; frames
 * share the band but write no depth, so the render order puts it over them.
 */
const FLOOR_ARROW_Y_MM = 0.7;
/** Solid enough to read over the grid's light countersinks and dark rows in every theme. */
const FLOOR_ARROW_OPACITY = 0.95;

type FloorArrowMeshProps = {
  arrow: FloorArrow;
  color: string;
  /** × the arrow's own opacity: a Beam faded with its parts fades its arrow by the same factor */
  fade?: number;
  blueprintInk?: string;
};

/** A Beam's direction, printed flat on the table under one leg (floor-arrows.ts places it). */
export const FloorArrowMesh = memo(function FloorArrowMesh({ arrow, color, fade = 1, blueprintInk }: FloorArrowMeshProps) {
  const outline = useMemo(() => floorArrowOutline(arrow), [arrow]);
  // laid flat by the mesh's turn about x, which carries the shape's +y to the table's −z
  const shape = useMemo(() => new Shape(outline.map(([x, z]) => new Vector2(x, -z))), [outline]);
  if (blueprintInk) {
    const loop = [...outline, outline[0]].map(([x, z]): Vec3 => [x, FLOOR_ARROW_Y_MM, z]);
    return <Line points={loop} color={blueprintInk} lineWidth={1} depthTest depthWrite={false} renderOrder={3} />;
  }
  return (
    <mesh position={[0, FLOOR_ARROW_Y_MM, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} renderOrder={3}>
      <shapeGeometry args={[shape]} />
      <meshBasicMaterial color={color} transparent opacity={FLOOR_ARROW_OPACITY * fade} depthWrite={false} side={DoubleSide} toneMapped={false} />
    </mesh>
  );
}, sameFloorArrow);

function sameFloorArrow(before: FloorArrowMeshProps, after: FloorArrowMeshProps): boolean {
  const same = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];
  return (
    before.color === after.color &&
    before.fade === after.fade &&
    before.blueprintInk === after.blueprintInk &&
    same(before.arrow.tailMm, after.arrow.tailMm) &&
    same(before.arrow.tipMm, after.arrow.tipMm)
  );
}
