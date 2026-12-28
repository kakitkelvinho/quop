"use client";

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { CLICK_SLOP_PX } from "@/components/builder/canvas-table";

/** A box on screen, px. */
export type ScreenBox = { left: number; top: number; right: number; bottom: number };

/** How long a finger rests on bare table before the next drag draws a box. */
export const TOUCH_HOLD_MS = 400;

/** What the hook draws: the box, and the ring that shows a touch hold has taken, relative to the host. */
export type BoxSelectDrawing = { box: ScreenBox | null; ring: { x: number; y: number } | null };

/**
 * Ctrl/⌘ + left press on the canvas, or any left press in Group mode: a click,
 * or, once it travels, a box dragged out. The press is taken in the capture
 * phase on the canvas host and stopped there. The host is an ancestor of the
 * element the camera controls and the canvas's own pointer events listen on,
 * so a captured press never orbits or drags a part. Returns the box being drawn,
 * relative to the host.
 *
 * A finger has no ⌘ (#486): one that rests on bare table for `TOUCH_HOLD_MS`
 * without moving starts a box, which its next drag draws. The press is not
 * stopped, because the camera controls start panning on it before it is known
 * to be a hold; once the hold has taken, the finger's moves are stopped in the
 * capture phase on the window, so the view stays still, and its release goes
 * through so the controls end their gesture. Whether the press is on bare table
 * is decided when the timer fires, by `pressClaimed`: a part, frame, connection or
 * handle press has started its own drag by then. A second finger ends it: the view
 * is pinching or twisting.
 */
export function useBoxSelect(
  hostRef: RefObject<HTMLElement | null>,
  {
    enabled,
    plain,
    onClick,
    onBox,
    pressClaimed,
    onHold,
  }: {
    enabled: boolean;
    plain: boolean;
    onClick: (clientX: number, clientY: number) => void;
    /** the box let go of, in client px, and whether Shift was held then */
    onBox: (box: ScreenBox, adding: boolean) => void;
    /** a part, frame, connection or handle drag has started for the press now held */
    pressClaimed: () => boolean;
    /** a touch hold has taken (true), then, just after its release, ended (false) */
    onHold?: (holding: boolean) => void;
  },
): BoxSelectDrawing {
  const [drawn, setDrawn] = useState<ScreenBox | null>(null);
  const [ring, setRing] = useState<{ x: number; y: number } | null>(null);
  // read at press time, not dependencies: re-binding mid-drag would drop it
  const latest = useRef({ enabled, plain, onClick, onBox, pressClaimed, onHold });
  useLayoutEffect(() => {
    latest.current = { enabled, plain, onClick, onBox, pressClaimed, onHold };
  });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let release: (() => void) | null = null;

    const onTouchDown = (down: PointerEvent) => {
      // a second finger: the view's pinch or twist, not a hold
      if (release) {
        release();
        return;
      }
      if (!latest.current.enabled) return;
      if (down.target instanceof Element && down.target.closest(".builderLabel")) return;

      let holding = false;
      let travelled = false;
      const boxTo = (event: PointerEvent): ScreenBox => ({
        left: Math.min(down.clientX, event.clientX),
        top: Math.min(down.clientY, event.clientY),
        right: Math.max(down.clientX, event.clientX),
        bottom: Math.max(down.clientY, event.clientY),
      });
      const timer = window.setTimeout(() => {
        if (latest.current.pressClaimed()) {
          end();
          return;
        }
        holding = true;
        const origin = host.getBoundingClientRect();
        setRing({ x: down.clientX - origin.left, y: down.clientY - origin.top });
        navigator.vibrate?.(10);
        latest.current.onHold?.(true);
      }, TOUCH_HOLD_MS);

      // A page busy drawing can run the timer before it hears that the finger had already
      // lifted or moved on. The event's own time says so: it was a tap or a pan, not a hold.
      const undoLateHold = (event: PointerEvent) => {
        if (!holding || event.timeStamp - down.timeStamp >= TOUCH_HOLD_MS) return;
        holding = false;
        latest.current.onHold?.(false);
      };

      // in the capture phase, ahead of the camera controls' own listeners
      const onMove = (event: PointerEvent) => {
        if (event.pointerId !== down.pointerId) return;
        if (Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) > CLICK_SLOP_PX) undoLateHold(event);
        if (!holding) {
          // moved before the hold took: an ordinary pan
          if (Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) > CLICK_SLOP_PX) end();
          return;
        }
        event.stopPropagation();
        travelled ||= Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) > CLICK_SLOP_PX;
        if (!travelled) return;
        const origin = host.getBoundingClientRect();
        const box = boxTo(event);
        setDrawn({
          left: box.left - origin.left,
          top: box.top - origin.top,
          right: box.right - origin.left,
          bottom: box.bottom - origin.top,
        });
      };
      // in the capture phase, ahead of the table, which ignores a release that ends a hold
      const beforeUp = (event: PointerEvent) => {
        if (event.pointerId === down.pointerId) undoLateHold(event);
      };
      const onUp = (event: PointerEvent) => {
        if (event.pointerId !== down.pointerId) return;
        const box = holding && travelled ? boxTo(event) : null;
        end();
        if (box) latest.current.onBox(box, false);
      };
      const end = () => {
        window.clearTimeout(timer);
        window.removeEventListener("pointermove", onMove, true);
        window.removeEventListener("pointerup", beforeUp, true);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        setDrawn(null);
        setRing(null);
        // after the release has gone through the table's own handlers
        if (holding) window.setTimeout(() => latest.current.onHold?.(false));
        release = null;
      };

      window.addEventListener("pointermove", onMove, true);
      window.addEventListener("pointerup", beforeUp, true);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
      release = end;
    };

    const onPointerDown = (down: PointerEvent) => {
      if (down.pointerType === "touch") {
        onTouchDown(down);
        return;
      }
      if (down.target instanceof Element && down.target.closest(".builderLabel.is-callout")) return;
      const modified = down.ctrlKey || down.metaKey;
      if (!latest.current.enabled || (!latest.current.plain && !modified) || down.button !== 0) return;
      down.stopPropagation();
      // no text selection while the box is drawn; the focus still leaves a field, as on any click
      down.preventDefault();
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      release?.();

      let travelled = false;
      const boxTo = (event: PointerEvent): ScreenBox => ({
        left: Math.min(down.clientX, event.clientX),
        top: Math.min(down.clientY, event.clientY),
        right: Math.max(down.clientX, event.clientX),
        bottom: Math.max(down.clientY, event.clientY),
      });
      const track = (event: PointerEvent) => {
        travelled ||= Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) > CLICK_SLOP_PX;
      };

      const onMove = (event: PointerEvent) => {
        if (event.pointerId !== down.pointerId) return;
        const wasClick = !travelled;
        track(event);
        if (!travelled) return;
        // Once it is a box, the parts it crosses would each light up as hovered
        // and redraw the scene. Not before: a click toggles the hovered part.
        if (wasClick) host.setPointerCapture(down.pointerId);
        const origin = host.getBoundingClientRect();
        const box = boxTo(event);
        setDrawn({
          left: box.left - origin.left,
          top: box.top - origin.top,
          right: box.right - origin.left,
          bottom: box.bottom - origin.top,
        });
      };
      const onUp = (event: PointerEvent) => {
        if (event.pointerId !== down.pointerId) return;
        track(event);
        end();
        if (travelled) latest.current.onBox(boxTo(event), event.shiftKey);
        else latest.current.onClick(event.clientX, event.clientY);
      };
      const end = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", end);
        setDrawn(null);
        release = null;
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", end);
      release = end;
    };

    host.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      host.removeEventListener("pointerdown", onPointerDown, true);
      release?.();
    };
  }, [hostRef]);

  return { box: drawn, ring };
}
