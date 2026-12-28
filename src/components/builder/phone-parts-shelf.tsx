"use client";

import { useRef, useState } from "react";

import { PART_GROUPS, type PartEntry } from "@/components/builder/part-groups";
import { PartTile } from "@/components/builder/part-tile";
import { usePullPart } from "@/components/builder/use-pull-part";

/**
 * The phone's parts: a tab for each category over one row of tiles that scrolls sideways. A tap
 * adds a part mid-view; a tile pulled up off the shelf is placed where it is let go.
 */
export function PhonePartsShelf(props: {
  onPick: (entry: PartEntry) => void;
  onPull: (entry: PartEntry) => void;
  onDrop: (clientX: number, clientY: number) => void;
}) {
  const [category, setCategory] = useState(PART_GROUPS[0].name);
  const row = useRef<HTMLDivElement>(null);
  const pull = usePullPart({ towards: "up", ...props });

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
          <PartTile key={entry.symbol ?? entry.type} entry={entry} {...pull} />
        ))}
      </div>
    </>
  );
}
