// A slide split side by side or top and bottom: which part of it each half takes, and what is in it.

import { type PxRect, type Size, slideMarginPx, slideUnitPx, textSpot } from "./slide-layout.ts";
import type { Slide, SlideLayout, SlidePicture, SlideText } from "./scene-model.ts";

export type Half = 0 | 1;
export type SplitLayout = "row" | "column";
/** A part of the slide, as fractions of its width and height. */
export type Region = { x: number; y: number; width: number; height: number };
export const WHOLE: Region = { x: 0, y: 0, width: 1, height: 1 };

export const isSplit = (layout: SlideLayout): layout is SplitLayout => layout === "row" || layout === "column";

export const halfRegion = (layout: SplitLayout, half: Half): Region =>
  layout === "row" ? { x: half / 2, y: 0, width: 0.5, height: 1 } : { x: 0, y: half / 2, width: 1, height: 0.5 };

/** Where the setup is on a slide, or null when it isn't on it. */
export function setupRegion({ layout, setupHalf }: Pick<Slide, "layout" | "setupHalf">): Region | null {
  if (layout === "words") return null;
  if (layout === "setup") return WHOLE;
  return setupHalf === undefined ? null : halfRegion(layout, setupHalf);
}

export const inPixels = ({ x, y, width, height }: Region, slide: Size): PxRect => ({ left: x * slide.width, top: y * slide.height, width: width * slide.width, height: height * slide.height });

export const halfAt = (layout: SplitLayout, x: number, y: number): Half => ((layout === "row" ? x : y) >= 0.5 ? 1 : 0);

/** The room words have in a half: a margin at the slide's edge, and half of one at the split. */
function wordsRoom(layout: SplitLayout, half: Half, slide: Size): PxRect {
  const margin = slideMarginPx(slide);
  const { left, top, width, height } = inPixels(halfRegion(layout, half), slide);
  if (layout === "row") return { left: left + (half ? margin / 2 : margin), top, width: width - 1.5 * margin, height };
  return { left: margin, top, width: width - 2 * margin, height };
}

const LINE_HEIGHT = 1.15;

/** A text set in the middle of a half's height, and no wider than the half. */
export function textInHalf(text: SlideText, layout: SplitLayout, half: Half, slide: Size, own?: Size): SlideText {
  const room = wordsRoom(layout, half, slide);
  const unit = slideUnitPx(slide);
  const height = own?.height ?? text.size * LINE_HEIGHT * unit;
  const box = { left: room.left, top: room.top + (room.height - height) / 2, width: room.width, height };
  return { ...text, ...textSpot(box, slide), width: room.width / unit };
}

const PICTURE_FILL = 0.86;

/** A picture as large as fits in a half, in its middle. */
export function pictureInHalf(picture: SlidePicture, layout: SplitLayout, half: Half, slide: Size): SlidePicture {
  const room = inPixels(halfRegion(layout, half), slide);
  const widthPx = Math.min(room.width, room.height * picture.ratio) * PICTURE_FILL;
  const heightPx = widthPx / picture.ratio;
  return {
    ...picture,
    width: widthPx / slideUnitPx(slide),
    x: (room.left + (room.width - widthPx) / 2) / Math.max(1, slide.width - widthPx),
    y: (room.top + (room.height - heightPx) / 2) / Math.max(1, slide.height - heightPx),
  };
}
