"use client";

import { useLayoutEffect, useRef } from "react";

import { readoutPlacement, readoutText, type DragReadout as Readout } from "@/components/builder/drag-readout";

/**
 * The badge above a finger that is dragging a part, so the fingertip doesn't hide where the part is
 * or whether it has snapped or locked onto a beam line (#482). A visual aid only: no pointer
 * events, and hidden from screen readers, which don't need a running position.
 */
export function DragReadoutBadge({ readout }: { readout: Readout | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || !readout) return;
    const { left, top } = readoutPlacement(readout, element.getBoundingClientRect(), {
      width: window.innerWidth,
      height: window.innerHeight,
    });
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
  });
  if (!readout) return null;
  return (
    <div ref={ref} className="builderDragReadout" aria-hidden="true">
      <span>{readoutText(readout.xMm, readout.zMm)}</span>
      {readout.onBeamLine ? <span>on beam line</span> : null}
    </div>
  );
}
