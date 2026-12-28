"use client";

import { PartEntryIcon } from "@/components/builder/builder-icons";
import type { PartEntry } from "@/components/builder/part-groups";
import type { usePullPart } from "@/components/builder/use-pull-part";

/** One part on the phone's shelf or the tablet's tray: tap it to add it, or pull it onto the table. */
export function PartTile({ entry, startPull, pick }: { entry: PartEntry } & ReturnType<typeof usePullPart>) {
  return (
    <button type="button" className="touchTile" onPointerDown={(event) => startPull(event, entry)} onClick={() => pick(entry)}>
      <span className="touchTile__icon"><PartEntryIcon type={entry.type} symbol={entry.symbol} size={32} /></span>
      <span>{entry.label}</span>
    </button>
  );
}
