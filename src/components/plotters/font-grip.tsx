"use client";

import { useRef } from "react";

const MIN_FONT_PX = 8;
const MAX_FONT_PX = 96;

/**
 * The two diagonal lines in the corner of a piece of chart text: drag them
 * outwards to make the text bigger, inwards to make it smaller, as the
 * figure's own corner does for the figure. It lives only as long as the text
 * is being edited, so it never takes focus from it.
 *
 * `rotated`: the text is turned a quarter to the left (the y label), so its
 * corner grows along the screen's right and up, not right and down.
 */
export function FontGrip({
  label,
  size,
  rotated = false,
  onSize,
}: {
  /** what the text is, for the grip's name: "chart title" */
  label: string;
  size: number;
  rotated?: boolean;
  onSize: (size: number) => void;
}) {
  const startRef = useRef<{ x: number; y: number; size: number } | null>(null);

  return (
    <button
      aria-label={`Resize ${label} text`}
      className="interactiveChart__fontGrip"
      data-font-grip=""
      title="Drag to resize the text"
      type="button"
      // a mouse press must not take the focus from the text being edited
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        startRef.current = { x: event.clientX, y: event.clientY, size };
      }}
      onPointerMove={(event) => {
        const start = startRef.current;
        if (!start) return;
        const travel = rotated
          ? event.clientX - start.x - (event.clientY - start.y)
          : event.clientX - start.x + (event.clientY - start.y);
        // the corner moves along a diagonal, so half its travel is the growth of each side
        onSize(Math.min(MAX_FONT_PX, Math.max(MIN_FONT_PX, Math.round(start.size + travel / 2))));
      }}
      onPointerUp={(event) => {
        startRef.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
      }}
    />
  );
}
