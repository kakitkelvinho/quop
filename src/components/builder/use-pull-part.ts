"use client";

import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";

import { FINGER_LIFT_PX, SHELF_PULL_PX } from "@/components/builder/finger-lift";
import type { PartEntry } from "@/components/builder/part-groups";

/**
 * Pulling a tile off the phone's shelf or the tablet's tray: once the finger has gone far enough
 * towards the table, the tile becomes a part above the finger, placed where it is let go. Movement
 * along the list stays the list's own scroll, by the tile's `touch-action`.
 */
export function usePullPart({
  towards,
  onPick,
  onPull,
  onDrop,
}: {
  /** which way the table lies from the list */
  towards: "up" | "right";
  onPick: (entry: PartEntry) => void;
  onPull: (entry: PartEntry) => void;
  onDrop: (clientX: number, clientY: number) => void;
}) {
  const stopPull = useRef<() => void>(() => {});
  const pulled = useRef(false);
  const dropRef = useRef(onDrop);
  useEffect(() => {
    dropRef.current = onDrop;
  }, [onDrop]);
  useEffect(() => () => stopPull.current(), []);

  const startPull = (event: ReactPointerEvent, entry: PartEntry) => {
    if (!event.isPrimary) return;
    pulled.current = false;
    const { pointerId, clientX: startX, clientY: startY } = event;
    const move = (at: PointerEvent) => {
      const pulledPx = towards === "up" ? startY - at.clientY : at.clientX - startX;
      if (at.pointerId !== pointerId || pulled.current || pulledPx < SHELF_PULL_PX) return;
      pulled.current = true;
      onPull(entry);
    };
    const end = (at: PointerEvent) => {
      if (at.pointerId !== pointerId) return;
      stopPull.current();
      if (!pulled.current) return;
      // a cancelled touch has no place of its own to drop at: off the screen, it adds nothing
      if (at.type === "pointercancel") dropRef.current(-1, -1);
      else dropRef.current(at.clientX, at.clientY - FINGER_LIFT_PX);
    };
    stopPull.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  return {
    startPull,
    /** a tap adds the part; the click that ends a pull does not */
    pick: (entry: PartEntry) => {
      if (!pulled.current) onPick(entry);
    },
  };
}
