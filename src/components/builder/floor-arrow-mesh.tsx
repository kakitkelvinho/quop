"use client";

import { memo, useMemo } from "react";
import { DoubleSide, Shape, Vector2 } from "three";

import { floorArrowOutline, type FloorArrow } from "@/components/builder/floor-arrows";

/**
 * 0.3 mm over the hole grid's plate (0.4 mm), so it doesn't z-fight; frames
 * share the band but write no depth, so the render order puts it over them.
 */
const FLOOR_ARROW_Y_MM = 0.7;
/** Marker ink is near opaque, but a trace of the plate's holes through it keeps it on the table rather than floating over it. */
const FLOOR_ARROW_OPACITY = 0.88;

type FloorArrowMeshProps = {
  arrow: FloorArrow;
  /** its laser's marker (markerInk), or the theme's plain marker in Blueprint, where everything is one ink, and for the Beam being drawn */
  ink: string;
  /** × the arrow's own opacity: a Beam faded with its parts fades its arrow by the same factor */
  fade?: number;
};

/** A Beam's direction, drawn flat on the table under one leg (floor-arrows.ts places it). */
export const FloorArrowMesh = memo(function FloorArrowMesh({ arrow, ink, fade = 1 }: FloorArrowMeshProps) {
  // laid flat by the mesh's turn about x, which carries the shape's +y to the table's −z
  const shape = useMemo(() => new Shape(floorArrowOutline(arrow).map(([x, z]) => new Vector2(x, -z))), [arrow]);
  return (
    <mesh position={[0, FLOOR_ARROW_Y_MM, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} renderOrder={3}>
      <shapeGeometry args={[shape]} />
      <meshBasicMaterial color={ink} transparent opacity={FLOOR_ARROW_OPACITY * fade} depthWrite={false} side={DoubleSide} toneMapped={false} />
    </mesh>
  );
}, sameFloorArrow);

function sameFloorArrow(before: FloorArrowMeshProps, after: FloorArrowMeshProps): boolean {
  const same = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];
  return (
    before.ink === after.ink &&
    before.fade === after.fade &&
    same(before.arrow.tailMm, after.arrow.tailMm) &&
    same(before.arrow.tipMm, after.arrow.tipMm)
  );
}
