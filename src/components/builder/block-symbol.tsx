"use client";

import { Line } from "@react-three/drei";
import { useMemo } from "react";
import { blockSymbolStrokes } from "./block-symbol-geometry";
import type { BlockSymbol, Vec3 } from "./types";

type Point = [number, number, number];

/** Diagram ink in a 44 × 44 local plane, with +x to the right. */
function SymbolInk({ symbol, color }: { symbol: BlockSymbol; color: string }) {
  const strokes = useMemo(() => blockSymbolStrokes(symbol), [symbol]);
  return (
    <group>
      {strokes.map((points, index) => <Line key={index} points={points} color={color} lineWidth={2.6} />)}
    </group>
  );
}

export function BlockSymbolFaces({ symbol, size, axis, color, yaw }: { symbol: BlockSymbol; size: Vec3; axis: number; color: string; yaw: number }) {
  const [dx, dy, dz] = size;
  const topScale = Math.min(dx, dz) / 56;
  const radians = yaw * Math.PI / 180;
  const localX = Math.cos(radians) - Math.sin(radians);
  const localZ = Math.sin(radians) + Math.cos(radians);
  const zFace = Math.abs(localZ) >= Math.abs(localX);
  const facePosition: Point = zFace ? [0, axis, Math.sign(localZ) * (dz / 2 + 0.12)] : [Math.sign(localX) * (dx / 2 + 0.12), axis, 0];
  const faceRotation: [number, number, number] = [0, zFace ? (localZ >= 0 ? 0 : Math.PI) : (localX >= 0 ? Math.PI / 2 : -Math.PI / 2), 0];
  const faceScale = Math.min(zFace ? dx : dz, dy) / 56;
  return (
    <group>
      <group position={[0, axis + dy / 2 + 0.12, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={topScale}>
        <SymbolInk symbol={symbol} color={color} />
      </group>
      <group position={facePosition} rotation={faceRotation} scale={faceScale}>
        <SymbolInk symbol={symbol} color={color} />
      </group>
    </group>
  );
}
