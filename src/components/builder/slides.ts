// A Setup's Slides (ADR 0004): reading them from a file, and edits to the list.

import { asTyped } from "./slide-signs.ts";
import { clamp } from "./builder-constants.ts";
import { finiteNumber, isVec3 } from "./component-specs.ts";
import { isSplit } from "./slide-halves.ts";
import { type BuilderSceneData, type Slide, SLIDE_LAYOUTS, type SlideLayout, type SlidePicture, type SlideText, type SlideView } from "./scene-model.ts";

export const SLIDE_LIMIT = 100;
const TEXT_LIMIT = 20;
const TEXT_MAX_LENGTH = 2000;
export const TITLE_SIZE = 58;
export const BODY_SIZE = 28;
/** A title with a slide to itself. */
const OPENING_SIZE = 88;
export const TEXT_SIZE_RANGE: [number, number] = [14, 160];
const SIZE_STEP = 1.15;
export const TEXT_WIDTH_RANGE: [number, number] = [60, 2400];
const PICTURE_LIMIT = 20;
export const PICTURE_WIDTH_RANGE: [number, number] = [30, 4000];
const PICTURE_RATIO_RANGE: [number, number] = [0.05, 20];
/** A new picture fills this much, in slide units. */
const PICTURE_BOX = { width: 560, height: 480 };
const ASPECT_RANGE: [number, number] = [0.2, 5];

const newId = (kind: "slide" | "text" | "picture") => `${kind}-${Math.random().toString(36).slice(2, 8)}`;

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

function standing(raw: Record<string, unknown>): Pick<SlideText, "depth" | "turn"> {
  const depth = finiteNumber(raw.depth);
  const turn = finiteNumber(raw.turn);
  return { ...(depth !== undefined ? { depth: clamp(depth, [0, 1]) } : {}), ...(turn ? { turn: clamp(turn, [-180, 180]) } : {}) };
}

function parseText(value: unknown, fromBeforeMarkdown: boolean): SlideText | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.text !== "string" || !raw.text.trim()) return null;
  const width = finiteNumber(raw.width);
  return {
    id: raw.id,
    text: fromBeforeMarkdown ? asTyped(raw.text.slice(0, TEXT_MAX_LENGTH)) : raw.text.slice(0, TEXT_MAX_LENGTH),
    x: clamp(finiteNumber(raw.x) ?? 0, [0, 1]),
    y: clamp(finiteNumber(raw.y) ?? 0, [0, 1]),
    size: clamp(finiteNumber(raw.size) ?? BODY_SIZE, TEXT_SIZE_RANGE),
    ...(width !== undefined ? { width: clamp(width, TEXT_WIDTH_RANGE) } : {}),
    ...standing(raw),
  };
}

function parsePicture(value: unknown): SlidePicture | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const width = finiteNumber(raw.width);
  const ratio = finiteNumber(raw.ratio);
  if (typeof raw.id !== "string" || typeof raw.picture !== "string" || !/^[0-9a-f]{32}$/.test(raw.picture) || width === undefined || ratio === undefined) return null;
  return {
    id: raw.id,
    picture: raw.picture,
    x: clamp(finiteNumber(raw.x) ?? 0, [0, 1]),
    y: clamp(finiteNumber(raw.y) ?? 0, [0, 1]),
    width: clamp(width, PICTURE_WIDTH_RANGE),
    ratio: clamp(ratio, PICTURE_RATIO_RANGE),
    ...standing(raw),
  };
}

/** The Slides in a file, without any that can't be shown. */
export function parseSlides(value: unknown, fromBeforeMarkdown = false): Slide[] {
  if (!Array.isArray(value)) return [];
  const taken = new Set<string>();
  return value.flatMap((entry): Slide[] => {
    if (!entry || typeof entry !== "object") return [];
    const { id, layout, setupHalf, secondView, view: rawView, texts, pictures } = entry as Record<string, unknown>;
    const view = parseView(rawView);
    if (typeof id !== "string" || taken.has(id) || !view) return [];
    const second = parseView(secondView);
    taken.add(id);
    const shows = SLIDE_LAYOUTS.find((known) => known === layout) ?? "setup";
    return [{
      id,
      layout: shows,
      ...(isSplit(shows) && (setupHalf === 0 || setupHalf === 1) ? { setupHalf, ...(second ? { secondView: second } : {}) } : {}),
      view,
      texts: Array.isArray(texts) ? texts.map((text) => parseText(text, fromBeforeMarkdown)).filter((text): text is SlideText => text !== null).slice(0, TEXT_LIMIT) : [],
      pictures: Array.isArray(pictures) ? pictures.map(parsePicture).filter((picture): picture is SlidePicture => picture !== null).slice(0, PICTURE_LIMIT) : [],
    }];
  }).slice(0, SLIDE_LIMIT);
}

export function withSlides(scene: BuilderSceneData, slides: Slide[]): BuilderSceneData {
  const { slides: before, ...rest } = scene;
  if (slides === before || (!before && !slides.length)) return scene;
  return slides.length ? { ...rest, slides } : rest;
}

export const newSlide = (view: SlideView, layout: SlideLayout = "setup"): Slide => ({ id: newId("slide"), layout, view, texts: [], pictures: [] });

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

export function newPicture(picture: string, ratio: number): SlidePicture {
  const shape = clamp(ratio, PICTURE_RATIO_RANGE);
  return { id: newId("picture"), picture, x: 0.5, y: 0.5, width: Math.round(Math.min(PICTURE_BOX.width, PICTURE_BOX.height * shape)), ratio: shape };
}

export function addPicture(slide: Slide, picture: SlidePicture): Slide {
  return slide.pictures.length >= PICTURE_LIMIT ? slide : { ...slide, pictures: [...slide.pictures, picture] };
}

export function updatePicture(slide: Slide, id: string, patch: Partial<Omit<SlidePicture, "id">>): Slide {
  return { ...slide, pictures: slide.pictures.map((picture) => (picture.id === id ? { ...picture, ...patch } : picture)) };
}

const looks = (item: { id: string }) => JSON.stringify({ ...item, id: "" });
/** The items that another slide has too, or those it doesn't. A copied slide gives its items new ids, so they are told apart by what they show. */
export const pick = <T extends { id: string }>(items: T[], others: T[], shared: boolean) =>
  items.filter((item) => others.some((other) => looks(other) === looks(item)) === shared);

/** Takes a text or a picture off a slide. */
export function removeItem(slide: Slide, id: string): Slide {
  return { ...slide, texts: slide.texts.filter((text) => text.id !== id), pictures: slide.pictures.filter((picture) => picture.id !== id) };
}

/** The pictures a Setup's slides show, each once. */
export function pictureNames(scene: BuilderSceneData): string[] {
  return [...new Set(scene.slides?.flatMap((slide) => slide.pictures.map(({ picture }) => picture)))];
}

/** The slide's first text is its title; later ones go to the first of these spots left empty. */
const TEXT_SPOTS: Record<SlideLayout, [number, number][]> = {
  setup: [[0, 0], [0, 1], [0, 0.5], [0.5, 0.5]],
  words: [[0, 0.42], [0, 0.62], [0, 1], [0, 0]],
  row: [[0, 0], [0, 1], [0, 0.5], [0.5, 0.5]],
  column: [[0, 0], [0, 1], [0, 0.5], [0.5, 0.5]],
};

/** An empty text to type into, or null on a slide that is full. */
export function newText(slide: Slide): SlideText | null {
  if (slide.texts.length >= TEXT_LIMIT) return null;
  const spots = TEXT_SPOTS[slide.layout];
  const [x, y] = spots.find(([spotX, spotY]) => !slide.texts.some((text) => Math.hypot(text.x - spotX, text.y - spotY) < 0.1)) ?? spots[3];
  return { id: newId("text"), text: "", x, y, size: slide.texts.length ? BODY_SIZE : slide.layout === "words" ? OPENING_SIZE : TITLE_SIZE };
}

/** A text's letters or a picture's width, one press larger or smaller. */
export function steppedSize(size: number, direction: 1 | -1, range = TEXT_SIZE_RANGE): number {
  return Math.round(clamp(size * SIZE_STEP ** direction, range) * 10) / 10;
}
