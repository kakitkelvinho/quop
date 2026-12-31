// Where a Slide and its texts sit on the screen, in pixels.

import type { SlidePicture, SlideText } from "./scene-model.ts";

export type Size = { width: number; height: number };
export type PxRect = { left: number; top: number; width: number; height: number };

/** One slide unit is a pixel on a slide this large. */
const UNIT_SLIDE: Size = { width: 1280, height: 720 };
const MARGIN_FRACTION = 0.055;
export const SNAP_PX = 7;

/** A slide unit in pixels. It goes by the slide's area, so words stay readable on an upright phone. */
export function slideUnitPx({ width, height }: Size): number {
  return Math.sqrt((width * height) / (UNIT_SLIDE.width * UNIT_SLIDE.height));
}

export const slideMarginPx = (slide: Size) => MARGIN_FRACTION * Math.sqrt(slide.width * slide.height);

/** The slide while it is edited: the whole screen's shape, shrunk to fit between the buttons above and below it. */
export function editedSlide(screen: Size, topPx: number, bottomPx: number, sidePx: number): PxRect {
  const scale = Math.max(0.1, Math.min((screen.height - topPx - bottomPx) / screen.height, (screen.width - 2 * sidePx) / screen.width));
  const width = Math.round(screen.width * scale);
  const height = Math.round(screen.height * scale);
  return { left: Math.round((screen.width - width) / 2), top: topPx + Math.round((screen.height - topPx - bottomPx - height) / 2), width, height };
}

/** Where a text of a given size goes on a slide. */
export function textRect({ x, y }: Pick<SlideText, "x" | "y">, box: Size, slide: Size): PxRect {
  const margin = slideMarginPx(slide);
  return {
    left: margin + x * (slide.width - 2 * margin - box.width),
    top: margin + y * (slide.height - 2 * margin - box.height),
    ...box,
  };
}

/** The other way: a box's place as a text keeps it, held inside the margins. */
export const textSpot = (box: PxRect, slide: Size) => spotWithin(box, slide, slideMarginPx(slide));

/** Where a picture goes. One made on a wider screen shrinks to fit an upright one. */
export function pictureRect({ x, y, width, ratio }: Pick<SlidePicture, "x" | "y" | "width" | "ratio">, slide: Size): PxRect {
  const widthPx = Math.min(width * slideUnitPx(slide), slide.width, slide.height * ratio);
  const heightPx = widthPx / ratio;
  return { left: x * (slide.width - widthPx), top: y * (slide.height - heightPx), width: widthPx, height: heightPx };
}

/** A box's place as a picture keeps it, held on the slide. */
export const pictureSpot = (box: PxRect, slide: Size) => spotWithin(box, slide, 0);

function spotWithin({ left, top, width, height }: PxRect, slide: Size, margin: number): { x: number; y: number } {
  const fraction = (from: number, room: number) => (room > 0 ? Math.min(1, Math.max(0, (from - margin) / room)) : 0);
  return { x: fraction(left, slide.width - 2 * margin - width), y: fraction(top, slide.height - 2 * margin - height) };
}

export type SnapGuide = { axis: "x" | "y"; atPx: number };

/** A box's two edges and its middle, along one axis. */
const lines = (start: number, size: number) => [start, start + size / 2, start + size];

function snapAxis(start: number, size: number, targets: number[]): { start: number; atPx: number | null } {
  let best = { shift: SNAP_PX, atPx: null as number | null };
  for (const line of lines(start, size)) {
    for (const target of targets) {
      const shift = target - line;
      if (Math.abs(shift) < Math.abs(best.shift)) best = { shift, atPx: target };
    }
  }
  return best.atPx === null ? { start, atPx: null } : { start: start + best.shift, atPx: best.atPx };
}

/** A dragged box pulled onto the margins, the slide's middle or another text's edges and middle, with a guide for each line it met. */
export function snapBox(box: PxRect, others: PxRect[], slide: Size): { box: PxRect; guides: SnapGuide[] } {
  const margin = slideMarginPx(slide);
  const x = snapAxis(box.left, box.width, [margin, slide.width / 2, slide.width - margin, ...others.flatMap((other) => lines(other.left, other.width))]);
  const y = snapAxis(box.top, box.height, [margin, slide.height / 2, slide.height - margin, ...others.flatMap((other) => lines(other.top, other.height))]);
  return {
    box: { ...box, left: x.start, top: y.start },
    guides: [
      ...(x.atPx === null ? [] : [{ axis: "x" as const, atPx: x.atPx }]),
      ...(y.atPx === null ? [] : [{ axis: "y" as const, atPx: y.atPx }]),
    ],
  };
}

/** Any angle as the one between -180 and 180 that looks the same, or nothing when upright. */
export function turnOf(deg: number): number | undefined {
  const turn = 180 - ((((180 - Math.round(deg)) % 360) + 360) % 360);
  return turn || undefined;
}

const RADIANS = Math.PI / 180;

/** The upright box round a turned one. */
export function outerBox({ left, top, width, height }: PxRect, turn = 0): PxRect {
  const c = Math.abs(Math.cos(turn * RADIANS));
  const s = Math.abs(Math.sin(turn * RADIANS));
  const wide = width * c + height * s;
  const tall = width * s + height * c;
  return { left: left + (width - wide) / 2, top: top + (height - tall) / 2, width: wide, height: tall };
}

/** A movement on the screen, along the box's own sides. */
export function alongSides(dx: number, dy: number, turn = 0): [number, number] {
  const c = Math.cos(turn * RADIANS);
  const s = Math.sin(turn * RADIANS);
  return [dx * c + dy * s, dy * c - dx * s];
}

/** A box that grew, put where its top left corner on the screen hasn't moved. */
export function keptCorner(was: PxRect, now: { width: number; height: number }, turn = 0): PxRect {
  const half = [(now.width - was.width) / 2, (now.height - was.height) / 2];
  const [dx, dy] = alongSides(half[0], half[1], -turn);
  return { left: was.left + dx - half[0], top: was.top + dy - half[1], width: now.width, height: now.height };
}
