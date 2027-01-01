// A slide split side by side or top and bottom: which part of it each half takes, and what is in it.

import { type PxRect, type Size, slideMarginPx, slideUnitPx, textRect, textSpot } from "./slide-layout.ts";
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

const SLACK_PX = 2;

/** Which half a box lies in, or null when it reaches across the split. */
export function halfAround({ left, top, width, height }: PxRect, layout: SplitLayout, slide: Size): Half | null {
  const [start, end, split] = layout === "row" ? [left, left + width, slide.width / 2] : [top, top + height, slide.height / 2];
  return end <= split + SLACK_PX ? 0 : start >= split - SLACK_PX ? 1 : null;
}

/** What holds a text in its half while it is typed: the most it may be wide, and its place once its words have grown to a size, from a top edge that stays where it was. */
export type Hold = { widthPx: number; place: (text: SlideText, own: Size, topPx?: number) => SlideText };

export const wordsWidthPx = (layout: SplitLayout, half: Half, slide: Size) => wordsRoom(layout, half, slide).width;

export function holdInHalf(layout: SplitLayout, half: Half, slide: Size): Hold {
  const room = wordsRoom(layout, half, slide);
  const margin = slideMarginPx(slide);
  const [top, bottom] = layout === "row" ? [margin, slide.height - margin] : [room.top + (half ? margin / 2 : margin), room.top + room.height - (half ? margin : margin / 2)];
  return {
    widthPx: room.width,
    place: (text, own, topPx) => {
      const box = textRect(text, own, slide);
      const left = Math.max(room.left, Math.min(box.left, room.left + room.width - own.width));
      const held = { ...text, ...textSpot({ ...own, left, top: Math.max(top, Math.min(topPx ?? box.top, bottom - own.height)) }, slide) };
      // words that fill the half wrap there later too
      return text.width === undefined && own.width >= room.width - 1 ? { ...held, width: room.width / slideUnitPx(slide) } : held;
    },
  };
}

/** Texts that share a half, one under the other, together in the middle of its height. */
export function stackInHalf(items: { text: SlideText; heightPx: number }[], layout: SplitLayout, half: Half, slide: Size): SlideText[] {
  const room = wordsRoom(layout, half, slide);
  const gap = slideMarginPx(slide) / 2;
  let top = room.top + (room.height - items.reduce((sum, { heightPx }) => sum + heightPx, gap * (items.length - 1))) / 2;
  return items.map(({ text, heightPx }) => {
    const spot = textSpot({ left: room.left, top, width: room.width, height: heightPx }, slide);
    top += heightPx + gap;
    return { ...text, ...spot, width: room.width / slideUnitPx(slide) };
  });
}

/** A text set in a half under what is there already, or in the middle when nothing is or no room is left. */
export function textUnder(text: SlideText, others: PxRect[], layout: SplitLayout, half: Half, slide: Size): SlideText {
  const set = textInHalf(text, layout, half, slide);
  if (!others.length) return set;
  const own = { width: set.width! * slideUnitPx(slide), height: text.size * LINE_HEIGHT * slideUnitPx(slide) };
  const room = inPixels(halfRegion(layout, half), slide);
  const top = Math.max(...others.map((box) => box.top + box.height)) + own.height / 2;
  return top + own.height > room.top + room.height - slideMarginPx(slide) / 2 ? set : { ...set, ...textSpot({ ...own, left: textRect(set, own, slide).left, top }, slide) };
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
