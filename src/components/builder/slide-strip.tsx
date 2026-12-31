"use client";

import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from "react";

import { Icon } from "@/components/builder/builder-icons";
import type { Size } from "@/components/builder/slide-layout";
import { SlidePictures } from "@/components/builder/slide-pictures";
import { SlideTexts } from "@/components/builder/slide-texts";
import { isDeep } from "@/components/builder/slide-change";
import { setupRegion } from "@/components/builder/slide-halves";
import type { Slide } from "@/components/builder/types";

const CLICK_SLOP_PX = 4;
/** A finger held this long lifts the slide; a sooner slide of the finger scrolls the strip. */
const HOLD_MS = 350;
const EDGE_PX = 32;
const EDGE_SCROLL_PX = 12;

type Press = { from: number; startX: number; startScroll: number; pitchPx: number; lifted: boolean; hold: number };

/** The slides in order: a press shows one, and a drag moves it. */
export function SlideStrip({ slides, shownIndex, photos, thumb, onShow, onMove, own }: {
  slides: Slide[];
  shownIndex: number;
  photos: Record<string, string>;
  thumb: Size;
  onShow: (index: number) => void;
  onMove: (from: number, to: number) => void;
  /** gives each slide a camera and a delete button of its own */
  own?: { steering: boolean; onSteer: (index: number) => void; onDelete: (index: number) => void };
}) {
  const strip = useRef<HTMLOListElement>(null);
  const press = useRef<Press | null>(null);
  const justDragged = useRef(false);
  const [drag, setDrag] = useState<{ from: number; to: number; offsetPx: number; pitchPx: number } | null>(null);

  useEffect(() => {
    strip.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [shownIndex, slides.length, thumb.width]);

  useEffect(() => {
    const list = strip.current!;
    // React's own touch listeners can't stop the strip from scrolling under a lifted slide
    const hold = (event: TouchEvent) => {
      if (press.current?.lifted) event.preventDefault();
    };
    list.addEventListener("touchmove", hold, { passive: false });
    return () => list.removeEventListener("touchmove", hold);
  }, []);

  const lift = (current: Press) => {
    current.lifted = true;
    setDrag({ from: current.from, to: current.from, offsetPx: 0, pitchPx: current.pitchPx });
  };

  const down = (event: ReactPointerEvent<HTMLButtonElement>, from: number) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const list = strip.current!;
    const [first, second] = list.children;
    const pitchPx = second ? second.getBoundingClientRect().left - first.getBoundingClientRect().left : 1;
    const current: Press = { from, startX: event.clientX, startScroll: list.scrollLeft, pitchPx, lifted: false, hold: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (event.pointerType === "touch") current.hold = window.setTimeout(() => lift(current), HOLD_MS);
    press.current = current;
  };

  const move = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const { current } = press;
    if (!current) return;
    const travelPx = event.clientX - current.startX;
    if (!current.lifted) {
      if (Math.abs(travelPx) <= CLICK_SLOP_PX) return;
      if (event.pointerType === "touch") return;
      lift(current);
    }
    const list = strip.current!;
    const { left, right } = list.getBoundingClientRect();
    if (event.clientX < left + EDGE_PX) list.scrollLeft -= EDGE_SCROLL_PX;
    else if (event.clientX > right - EDGE_PX) list.scrollLeft += EDGE_SCROLL_PX;
    const offsetPx = travelPx + list.scrollLeft - current.startScroll;
    const to = Math.max(0, Math.min(slides.length - 1, current.from + Math.round(offsetPx / current.pitchPx)));
    setDrag({ from: current.from, to, offsetPx, pitchPx: current.pitchPx });
  };

  const end = (dropped: boolean) => {
    const { current } = press;
    press.current = null;
    window.clearTimeout(current?.hold);
    setDrag(null);
    if (!dropped || !drag || drag.to === drag.from) return;
    // the click that follows the drop is not a press on the slide
    justDragged.current = true;
    window.setTimeout(() => { justDragged.current = false; }, 0);
    onMove(drag.from, drag.to);
  };

  const shiftPx = (place: number) => {
    if (!drag) return 0;
    if (place === drag.from) return drag.offsetPx;
    if (place > drag.from && place <= drag.to) return -drag.pitchPx;
    if (place < drag.from && place >= drag.to) return drag.pitchPx;
    return 0;
  };

  return (
    <ol className={`slidesStrip${drag ? " is-dragging" : ""}`} ref={strip} aria-label="Slides">
      {slides.map((slide, place) => (
        <li key={slide.id} className={drag?.from === place ? "is-lifted" : undefined} style={{ translate: `${shiftPx(place)}px` }}>
          <button
            type="button"
            className="slidesThumb"
            aria-label={`Slide ${place + 1}`}
            aria-current={place === shownIndex}
            aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
            title="Drag to move"
            onClick={() => {
              if (!justDragged.current) onShow(place);
            }}
            onContextMenu={(event) => event.preventDefault()}
            onKeyDown={(event) => {
              const step = event.altKey && ({ ArrowLeft: -1, ArrowRight: 1 } as Record<string, number>)[event.key];
              if (!step) return;
              event.preventDefault();
              onMove(place, place + step);
            }}
            onPointerDown={(event) => down(event, place)}
            onPointerMove={move}
            onPointerUp={() => end(true)}
            onPointerCancel={() => end(false)}
          >
            <span className="slidesThumb__picture" style={{ ...thumb, backgroundImage: photos[slide.id] && setupRegion(slide) ? `url(${photos[slide.id]})` : undefined }} aria-hidden="true">
              <SlidePictures pictures={slide.pictures.filter((picture) => !isDeep(picture, slide) || !photos[slide.id])} slide={thumb} />
              <SlideTexts texts={slide.texts.filter((text) => !isDeep(text, slide) || !photos[slide.id])} slide={thumb} />
            </span>
            <span className="slidesThumb__number" aria-hidden="true">{place + 1}</span>
          </button>
          {own ? (
            <span className="slidesThumb__own">
              {!setupRegion(slide) ? null : <button type="button" aria-label={`Move the camera of slide ${place + 1}`} title="Move the camera" aria-pressed={own.steering && place === shownIndex} onClick={() => own.onSteer(place)}>
                <Icon name="viewCamera" size={16} />
              </button>}
              <button type="button" aria-label={`Delete slide ${place + 1}`} title="Delete slide" onClick={() => own.onDelete(place)}>
                <Icon name="close" size={14} />
              </button>
            </span>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
