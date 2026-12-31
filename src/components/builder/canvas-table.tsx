"use client";

// The table itself.

import type { ThreeEvent } from "@react-three/fiber";
import { useRef, useCallback } from "react";
import type { ScenePalette, Lighting } from "@/components/builder/scene-theme";
import { TABLE_GUARD_MM } from "@/components/builder/types";

/** a press that travels further than this, in screen pixels, is a drag, not a click */
export const CLICK_SLOP_PX = 4;
/** the same for a fingertip, which rolls a little as it lifts */
export const TAP_SLOP_PX = 10;

export const pressSlopPx = (pointerType: string) => (pointerType === "touch" ? TAP_SLOP_PX : CLICK_SLOP_PX);

const TABLE_THICKNESS_MM = 14;
/**
 * The surface reaches far past the guard: its edge must stay off-screen even
 * when a part at the guard is seen at the widest zoom.
 */
const TABLE_SPAN_MM = 2 * (TABLE_GUARD_MM + 10000);

type TableProps = {
  wordsInScene: boolean;
  palette: ScenePalette;
  lighting: Lighting;
  onSurfaceClick: (x: number, z: number, event: PointerEvent) => void;
  /** a press near the selected part, which takes it for a drag; true when it does */
  onPressNearSelected: (event: ThreeEvent<PointerEvent>) => boolean;
};

export function TableSurface({ palette, lighting, onSurfaceClick, onPressNearSelected, wordsInScene }: TableProps) {
  const downAt = useRef<{ x: number; y: number } | null>(null);

  const handlePointerDown = useCallback((event: ThreeEvent<PointerEvent>) => {
    downAt.current = onPressNearSelected(event) ? null : {
      x: event.nativeEvent.clientX,
      y: event.nativeEvent.clientY,
    };
  }, [onPressNearSelected]);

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
      if (travelled > pressSlopPx(event.nativeEvent.pointerType)) return;
      onSurfaceClick(event.point.x, event.point.z, event.nativeEvent);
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
        // the unseen table hides the feet of the posts, but mustn't cut off a slide's words that reach below it
        depthWrite={!wordsInScene}
        color={palette.shadow}
        // a brighter key light casts a darker shadow
        opacity={Math.min(1, palette.shadowOpacity * lighting.brightness)}
      />
    </mesh>
  );
}
