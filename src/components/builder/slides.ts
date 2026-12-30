// A Setup's Slides (ADR 0004): reading them from a file, and edits to the list.

import { clamp } from "./builder-constants.ts";
import { finiteNumber, isVec3 } from "./component-specs.ts";
import { type BuilderSceneData, type Slide, SLIDE_LAYOUTS, type SlideLayout, type SlideText, type SlideView } from "./scene-model.ts";

export const SLIDE_LIMIT = 100;
const TEXT_LIMIT = 20;
const TEXT_MAX_LENGTH = 2000;
export const TITLE_SIZE = 58;
export const BODY_SIZE = 28;
/** A title with a slide to itself. */
const OPENING_SIZE = 88;
export const TEXT_SIZE_RANGE: [number, number] = [14, 160];
const TEXT_SIZE_STEP = 1.15;
export const TEXT_WIDTH_RANGE: [number, number] = [60, 2400];
const ASPECT_RANGE: [number, number] = [0.2, 5];

const newId = (kind: "slide" | "text") => `${kind}-${Math.random().toString(36).slice(2, 8)}`;

function parseView(value: unknown): SlideView | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const aspect = finiteNumber(raw.aspect);
  if (!isVec3(raw.positionMm) || !isVec3(raw.targetMm) || aspect === undefined) return null;
  const [x, y, z] = raw.positionMm;
  const [targetX, targetY, targetZ] = raw.targetMm;
  if (Math.hypot(x - targetX, y - targetY, z - targetZ) < 1) return null;
  return { positionMm: [x, y, z], targetMm: [targetX, targetY, targetZ], aspect: clamp(aspect, ASPECT_RANGE) };
}

function parseText(value: unknown): SlideText | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.text !== "string" || !raw.text.trim()) return null;
  const width = finiteNumber(raw.width);
  return {
    id: raw.id,
    text: raw.text.slice(0, TEXT_MAX_LENGTH),
    x: clamp(finiteNumber(raw.x) ?? 0, [0, 1]),
    y: clamp(finiteNumber(raw.y) ?? 0, [0, 1]),
    size: clamp(finiteNumber(raw.size) ?? BODY_SIZE, TEXT_SIZE_RANGE),
    ...(width !== undefined ? { width: clamp(width, TEXT_WIDTH_RANGE) } : {}),
  };
}

/** The Slides in a file, without any that can't be shown. */
export function parseSlides(value: unknown): Slide[] {
  if (!Array.isArray(value)) return [];
  const taken = new Set<string>();
  return value.flatMap((entry): Slide[] => {
    if (!entry || typeof entry !== "object") return [];
    const { id, layout, view: rawView, texts } = entry as Record<string, unknown>;
    const view = parseView(rawView);
    if (typeof id !== "string" || taken.has(id) || !view) return [];
    taken.add(id);
    return [{
      id,
      layout: SLIDE_LAYOUTS.find((known) => known === layout) ?? "setup",
      view,
      texts: Array.isArray(texts) ? texts.map(parseText).filter((text): text is SlideText => text !== null).slice(0, TEXT_LIMIT) : [],
    }];
  }).slice(0, SLIDE_LIMIT);
}

export function withSlides(scene: BuilderSceneData, slides: Slide[]): BuilderSceneData {
  const { slides: before, ...rest } = scene;
  if (slides === before || (!before && !slides.length)) return scene;
  return slides.length ? { ...rest, slides } : rest;
}

export const newSlide = (view: SlideView, layout: SlideLayout = "setup"): Slide => ({ id: newId("slide"), layout, view, texts: [] });

export function insertSlide(slides: Slide[], slide: Slide, at: number): Slide[] {
  return slides.length >= SLIDE_LIMIT ? slides : slides.toSpliced(at, 0, slide);
}

export function moveSlide(slides: Slide[], from: number, to: number): Slide[] {
  const slide = slides[from];
  if (!slide || from === to || to < 0 || to >= slides.length) return slides;
  return slides.toSpliced(from, 1).toSpliced(to, 0, slide);
}

export function updateSlide(slides: Slide[], id: string, change: (slide: Slide) => Slide): Slide[] {
  return slides.map((slide) => (slide.id === id ? change(slide) : slide));
}

export function updateText(slide: Slide, id: string, patch: Partial<Omit<SlideText, "id">>): Slide {
  return { ...slide, texts: slide.texts.map((text) => (text.id === id ? { ...text, ...patch } : text)) };
}

/** The slide's first text is its title; later ones go to the first of these spots left empty. */
const TEXT_SPOTS: Record<SlideLayout, [number, number][]> = {
  setup: [[0, 0], [0, 1], [0, 0.5], [0.5, 0.5]],
  words: [[0, 0.42], [0, 0.62], [0, 1], [0, 0]],
};

/** An empty text to type into, or null on a slide that is full. */
export function newText(slide: Slide): SlideText | null {
  if (slide.texts.length >= TEXT_LIMIT) return null;
  const spots = TEXT_SPOTS[slide.layout];
  const [x, y] = spots.find(([spotX, spotY]) => !slide.texts.some((text) => Math.hypot(text.x - spotX, text.y - spotY) < 0.1)) ?? spots[3];
  return { id: newId("text"), text: "", x, y, size: slide.texts.length ? BODY_SIZE : slide.layout === "words" ? OPENING_SIZE : TITLE_SIZE };
}

export function steppedSize(size: number, direction: 1 | -1): number {
  return Math.round(clamp(size * TEXT_SIZE_STEP ** direction, TEXT_SIZE_RANGE) * 10) / 10;
}
