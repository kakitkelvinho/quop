"use client";

import { type CSSProperties, useCallback, useEffect, useState } from "react";

import { setupRegion } from "@/components/builder/slide-halves";
import type { Size } from "@/components/builder/slide-layout";
import { SlidePictures } from "@/components/builder/slide-pictures";
import { SlideTexts } from "@/components/builder/slide-texts";
import { pick } from "@/components/builder/slides";
import type { Slide, SlidePicture, SlideText } from "@/components/builder/types";

export const CHANGE_MS = 1500;
/** How many slide widths the words nearest the audience travel; the farthest travel one. */
const NEAR_TRAVEL = 1.45;
export const travelOf = (depth: number | undefined) => NEAR_TRAVEL + (1 - NEAR_TRAVEL) * (depth ?? 0);

/** Whether a text or a picture stands in the scene with the setup, rather than on the glass in front of it. A formula is HTML, so it can't. */
export const isDeep = (item: SlideText | SlidePicture, slide: Slide) => item.depth !== undefined && setupRegion(slide) !== null && !("text" in item && item.text.includes("$"));

export type Change = { from: Slide; to: Slide; back: boolean };

/** The slide just left, for as long as its words take to go, and a way to be done with them at once. */
export function useSlideChange(slide: Slide | undefined, index: number, busy: boolean): [Change | null, () => void] {
  const [last, setLast] = useState({ slide, index });
  const [change, setChange] = useState<Change | null>(null);
  if (slide !== last.slide || index !== last.index) {
    setLast({ slide, index });
    if (slide && last.slide && slide.id !== last.slide.id) setChange({ from: last.slide, to: slide, back: index < last.index });
  }
  if (change && (busy || !slide)) setChange(null);
  useEffect(() => {
    if (!change) return;
    const timer = window.setTimeout(() => setChange(null), window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : CHANGE_MS);
    return () => window.clearTimeout(timer);
  }, [change]);
  const finish = useCallback(() => setChange(null), []);
  return [change && change.to.id === slide?.id ? change : null, finish];
}

/** The words and pictures of two slides while one takes the other's place, like pages swiped past the setup. What is on both stays put. */
export function SlideChange({ from, to, back, size }: Change & { size: Size }) {
  const part = (slide: Slide, other: Slide, shared: boolean) => <>
    <SlidePictures pictures={pick(slide.pictures, other.pictures, shared).filter((picture) => !isDeep(picture, slide))} slide={size} />
    <SlideTexts texts={pick(slide.texts, other.texts, shared).filter((text) => !isDeep(text, slide))} slide={size} />
  </>;
  return (
    <div className="slideOver slideChange" style={{ "--change-ms": `${CHANGE_MS}ms`, "--travel": `${(back ? -1 : 1) * NEAR_TRAVEL * 100}%` } as CSSProperties}>
      <div>{part(to, from, true)}</div>
      <div className="slideChange__old">{part(from, to, false)}</div>
      <div className="slideChange__new">{part(to, from, false)}</div>
    </div>
  );
}
