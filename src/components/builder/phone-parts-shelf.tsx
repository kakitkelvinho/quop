"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

import { PartEntryIcon } from "@/components/builder/builder-icons";
import { PART_GROUPS, type PartEntry } from "@/components/builder/part-groups";
import { FINGER_LIFT_PX, SHELF_PULL_PX } from "@/components/builder/finger-lift";

/**
 * The phone's parts: a tab for each category over one row of tiles that scrolls sideways. A tap
 * adds a part mid-view; a tile pulled up off the shelf becomes a part above the finger, placed
 * where it is let go. Sideways movement stays the row's own scroll (`touch-action: pan-x`).
 */
export function PhonePartsShelf({
  onPick,
  onPull,
  onDrop,
}: {
  onPick: (entry: PartEntry) => void;
  onPull: (entry: PartEntry) => void;
  onDrop: (clientX: number, clientY: number) => void;
}) {
  const [category, setCategory] = useState(PART_GROUPS[0].name);
  const row = useRef<HTMLDivElement>(null);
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
    const { pointerId, clientY: startY } = event;
    const move = (at: PointerEvent) => {
      if (at.pointerId !== pointerId || pulled.current || startY - at.clientY < SHELF_PULL_PX) return;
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

  return (
    <>
      <div className="phoneTabs" role="group" aria-label="Part categories">
        {PART_GROUPS.map(({ name }) => (
          <button
            key={name}
            type="button"
            aria-pressed={name === category}
            onClick={() => {
              setCategory(name);
              row.current?.scrollTo({ left: 0 });
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <div ref={row} className="phoneShelf" role="group" aria-label={category}>
        {PART_GROUPS.find((group) => group.name === category)!.entries.map((entry) => (
          <button
            key={entry.symbol ?? entry.type}
            type="button"
            className="phoneTile"
            onPointerDown={(event) => startPull(event, entry)}
            onClick={() => {
              if (!pulled.current) onPick(entry);
            }}
          >
            <span className="phoneTile__icon"><PartEntryIcon type={entry.type} symbol={entry.symbol} size={32} /></span>
            <span>{entry.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
