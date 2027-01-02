"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PerspectiveCamera, Vector3 } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

import { type Region, setupRegion, WHOLE } from "@/components/builder/slide-halves";
import { type Change, CHANGE_MS, isDeep, travelOf } from "@/components/builder/slide-change";
import { type PlacedWords, WordPlanes } from "@/components/builder/word-planes";
import { pick } from "@/components/builder/slides";
import { itemBoxes } from "@/components/builder/canvas-camera";
import {
  type Box, depthMm, depthRange, flightMs, flightPose, nudgedByTap, openingView, type Pose, poseOn, samePose, SLIDE_FOV_DEG,
} from "@/components/builder/slide-view";
import type { BuilderComponent, Frame, Slide, SlideFont, SlidePicture, SlideText, SlideView } from "@/components/builder/types";

type Deep = SlideText | SlidePicture;

export const SLIDE_CAMERA = { fov: SLIDE_FOV_DEG, near: 20, far: 40000, position: [1400, 1150, 1400] as [number, number, number] };

const PHOTO_MAX_PX = 320;
const PHOTO_QUALITY = 0.75;
/** Thumbnails are taken once the slides have been still for this long, ms, and then one at a time. */
const PHOTO_DELAY_MS = 500;
const PHOTO_GAP_MS = 60;
/** A turn is over once the view has been still for this long, ms: it glides on after the pointer lifts, and a wheel turns in steps. */
const TURN_REST_MS = 250;

/** `settle` ends a turn at once, for whatever is about to read or replace the slide's view. */
export type SlideCameraHandle = { view: () => SlideView; settle: () => void };

export type SlideCameraProps = {
  /** the slide on screen; null on a setup without slides */
  view: SlideView | null;
  /** the slide shows no setup, so the camera waits where it is */
  hidden: boolean;
  /** the slide on screen with its words, for those that stand in the scene */
  slide: Slide | null;
  /** what the slides' words are set in */
  font: SlideFont;
  change: Change | null;
  /** the part of the slide the setup takes */
  region: Region;
  /** counts the presses that ask to go back to the slide's view */
  returns: number;
  /** the pointer may turn the view */
  steerable: boolean;
  presenting: boolean;
  /** the view was turned by hand and has come to rest */
  onTurned: (view: SlideView) => void;
  /** the slides to take thumbnails of */
  slides: Slide[];
  onPhoto: (slideId: string, url: string) => void;
  onReady: (camera: SlideCameraHandle) => void;
  /** the texts and pictures that the last frame drew in the scene */
  onStanding: (ids: string) => void;
  components: BuilderComponent[];
  frames: Frame[];
  /** changes with anything the canvas draws */
  drawing: object;
};

function toBoxes(components: BuilderComponent[], frames: Frame[]): Box[] {
  return itemBoxes(components, frames).map(({ min, max }) => ({ min: [min.x, min.y, min.z], max: [max.x, max.y, max.z] }));
}

/** The glide left from the last turn by hand would carry on after a flight. */
function stopGliding(orbit: OrbitControlsImpl) {
  orbit.enableDamping = false;
  orbit.update();
  orbit.enableDamping = true;
}

/** Stands the camera where the slide says, flies it from one slide to the next, and photographs each for its thumbnail. */
export function SlideCamera({ view, hidden, region, slide: shownSlide, font, change, returns, presenting, onTurned, slides, onPhoto, onReady, onStanding, components, frames, drawing, pivotRef }: Omit<SlideCameraProps, "steerable"> & { pivotRef: RefObject<Vector3 | null> }) {
  const get = useThree((state) => state.get);
  const invalidate = useThree((state) => state.invalidate);
  const controls = useThree((state) => state.controls) as OrbitControlsImpl | null;
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  const flight = useRef<{ from: Pose; to: Pose; fromRegion: Region; toRegion: Region; startMs: number | null } | null>(null);
  const regionNow = useRef<Region>(WHOLE);
  const planes = useRef<WordPlanes | null>(null);
  const changeStart = useRef<{ change: Change; atMs: number } | null>(null);
  /** counts what the planes had to wait for, a font or a picture: a thumbnail taken before is out of date */
  const [loaded, setLoaded] = useState(0);
  /** where the view stood when a hand took it; null when none has since the last rest */
  const turnFrom = useRef<Pose | null>(null);
  const turnRest = useRef(0);
  const pressed = useRef(false);
  const placedAt = useRef<string | null>(null);
  const wasHidden = useRef(true);
  const photographed = useRef(new Map<string, { view: SlideView; drawing: object; aspect: number; part: string; words: string }>());
  const deepOf = (slide: Slide): Deep[] => [...slide.pictures, ...slide.texts].filter((item) => isDeep(item, slide));
  const distanceAt = (slide: Slide, depth: number) => {
    const { size } = get();
    const part = setupRegion(slide) ?? WHOLE;
    const boxes = toBoxes(latest.current.components, latest.current.frames);
    const range = depthRange(poseOn(slide.view, boxes, (part.width * size.width) / (part.height * size.height)), boxes);
    return Math.max(SLIDE_CAMERA.near * 1.5, depthMm(range, depth));
  };
  const standWords = (words: PlacedWords[]) => {
    const { scene, gl, camera, size } = get();
    planes.current ??= new WordPlanes(scene, gl.domElement, () => {
      setLoaded((count) => count + 1);
      invalidate();
    });
    camera.updateMatrixWorld();
    planes.current.place(words, camera as PerspectiveCamera, size);
  };
  const wordsOf = (slide: Slide, items: Deep[], pages = 0): PlacedWords[] =>
    items.map((item) => ({ item, distanceMm: distanceAt(slide, item.depth!), shiftPx: pages * travelOf(item.depth) * get().size.width }));
  const latest = useRef({ components, frames, onTurned, onPhoto });
  useLayoutEffect(() => {
    latest.current = { components, frames, onTurned, onPhoto };
  });

  const place = (orbit: OrbitControlsImpl, { positionMm, targetMm }: Pose) => {
    const { camera } = get();
    // the point of the last turn by hand: the controls would take this placing for a turn about it, and shift the view
    pivotRef.current = null;
    camera.position.set(...positionMm);
    orbit.target.set(...targetMm);
    camera.lookAt(orbit.target);
    camera.updateMatrixWorld();
  };
  // The canvas always covers the slide. The camera looks through one part of it and the rest is cut
  // away, so a setup moves and shrinks into its half without the canvas ever changing size.
  const cutTo = ({ x, y, width: wide, height: high }: Region) => {
    get().gl.domElement.style.clipPath = wide === 1 && high === 1 ? "" : `inset(${y * 100}% ${(1 - x - wide) * 100}% ${(1 - y - high) * 100}% ${x * 100}%)`;
  };
  const lookThrough = (part: Region) => {
    regionNow.current = part;
    const { camera, size } = get();
    const lens = camera as PerspectiveCamera;
    lens.setViewOffset(part.width * size.width, part.height * size.height, -part.x * size.width, -part.y * size.height, size.width, size.height);
    cutTo(part);
  };
  const poseNow = (orbit: OrbitControlsImpl): Pose => ({ positionMm: get().camera.position.toArray(), targetMm: orbit.target.toArray() });

  const standShown = () => {
    if (!shownSlide) return standWords([]);
    // words in the scene may reach past the setup's half
    cutTo(deepOf(shownSlide).length || (change && deepOf(change.from).length) ? WHOLE : regionNow.current);
    if (!change) return standWords(wordsOf(shownSlide, deepOf(shownSlide)));
    if (changeStart.current?.change !== change) changeStart.current = { change, atMs: performance.now() };
    const t = Math.min(1, (performance.now() - changeStart.current.atMs) / CHANGE_MS);
    const k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
    const way = change.back ? -1 : 1;
    const { from } = change;
    const old = deepOf(from);
    const now = deepOf(shownSlide);
    standWords([
      ...wordsOf(shownSlide, pick(now, old, true)),
      ...wordsOf(from, pick(old, now, false), -way * k),
      ...wordsOf(shownSlide, pick(now, old, false), way * (1 - k)),
    ]);
    if (t < 1) invalidate();
  };
  const standing = useRef({ standShown, ids: "" });
  useLayoutEffect(() => {
    standing.current.standShown = standShown;
  });
  useLayoutEffect(() => invalidate(), [shownSlide, change, invalidate]);
  // after the flight has moved the camera, before the frame is drawn
  useFrame(() => {
    if (get().camera.userData.posing) return;
    standShown();
    const ids = planes.current?.standing() ?? "";
    if (ids === standing.current.ids) return;
    standing.current.ids = ids;
    onStanding(ids);
  }, -1);
  useEffect(() => {
    void document.fonts.load(`40px ${getComputedStyle(get().gl.domElement).getPropertyValue("--slide-font")}`).catch(() => {}).then(() => {
      setLoaded((count) => count + 1);
      planes.current?.forget();
      invalidate();
    });
  }, [invalidate, get, font]);

  useEffect(() => {
    if (!controls || !width || !height) return;
    const size = `${width}x${height}`;
    // nobody saw the way here, so the setup fades in where it belongs
    const unseen = wasHidden.current;
    wasHidden.current = hidden;
    if (hidden && placedAt.current === size) return;
    const aspect = (region.width * width) / (region.height * height);
    const boxes = toBoxes(latest.current.components, latest.current.frames);
    const to = poseOn(view ?? openingView(boxes, aspect), boxes, aspect);
    stopGliding(controls);
    turnFrom.current = null;
    window.clearTimeout(turnRest.current);

    const from = poseNow(controls);
    const jump = unseen || placedAt.current !== size || window.matchMedia("(prefers-reduced-motion: reduce)").matches || (samePose(from, to) && regionNow.current === region);
    placedAt.current = size;
    flight.current = jump ? null : { from, to, fromRegion: regionNow.current, toRegion: region, startMs: null };
    if (jump) {
      lookThrough(region);
      place(controls, to);
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- place and poseNow only read `get` and refs
  }, [view, hidden, region, returns, width, height, controls, get, invalidate]);

  // before the labels and the controls, so they follow the camera in the same frame
  useFrame(() => {
    if (!flight.current || !controls) return;
    const { from, to, fromRegion, toRegion } = flight.current;
    // counted from the first frame drawn, or a slow one would skip the start
    flight.current.startMs ??= performance.now();
    const t = (performance.now() - flight.current.startMs) / flightMs(from, to);
    if (fromRegion !== toRegion) {
      const s = Math.min(1, t);
      const k = s ** 3 * (10 - 15 * s + 6 * s * s);
      const mix = (key: keyof Region) => fromRegion[key] + (toRegion[key] - fromRegion[key]) * k;
      lookThrough(s === 1 ? toRegion : { x: mix("x"), y: mix("y"), width: mix("width"), height: mix("height") });
    }
    place(controls, flightPose(from, to, t));
    if (t >= 1) flight.current = null;
    else invalidate();
  }, -2);

  useEffect(() => {
    if (!controls) return;
    const view = (): SlideView => ({ ...poseNow(controls), aspect: (get().size.width * regionNow.current.width) / (get().size.height * regionNow.current.height) });
    const settle = () => {
      const from = turnFrom.current;
      if (!from) return;
      window.clearTimeout(turnRest.current);
      turnFrom.current = null;
      stopGliding(controls);
      if (!nudgedByTap(from, poseNow(controls))) latest.current.onTurned(view());
      else {
        place(controls, from);
        invalidate();
      }
    };
    const rest = () => {
      window.clearTimeout(turnRest.current);
      if (turnFrom.current && !pressed.current) turnRest.current = window.setTimeout(settle, TURN_REST_MS);
    };
    const start = () => {
      flight.current = null;
      pressed.current = true;
      turnFrom.current ??= poseNow(controls);
      window.clearTimeout(turnRest.current);
    };
    const end = () => {
      pressed.current = false;
      rest();
    };
    onReady({ view, settle });
    controls.addEventListener("start", start);
    controls.addEventListener("end", end);
    controls.addEventListener("change", rest);
    return () => {
      controls.removeEventListener("start", start);
      controls.removeEventListener("end", end);
      controls.removeEventListener("change", rest);
      window.clearTimeout(turnRest.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- place and poseNow only read `get` and refs
  }, [controls, get, invalidate, onReady]);

  useEffect(() => {
    if (!controls || presenting || !width || !height) return;
    const aspect = width / height;
    const wordsKey = (slide: Slide) => (deepOf(slide).length ? `${loaded} ${JSON.stringify(deepOf(slide))}` : "");
    const partOf = (slide: Slide) => Object.values(setupRegion(slide) ?? WHOLE).join();
    const isDue = (slide: Slide) => {
      const { id, view: slideView } = slide;
      const last = photographed.current.get(id);
      return !last || last.view !== slideView || last.drawing !== drawing || last.part !== partOf(slide) || last.words !== wordsKey(slide) || Math.abs(last.aspect - aspect) > 0.01;
    };
    const take = (slide: Slide) => {
      const { camera, gl, advance } = get();
      const before = poseNow(controls);
      const beforeRegion = regionNow.current;
      const part = setupRegion(slide) ?? WHOLE;
      const enabled = controls.enabled;
      // left on, the controls would steer the camera back
      controls.enabled = false;
      camera.userData.posing = true;
      try {
        lookThrough(part);
        place(controls, poseOn(slide.view, toBoxes(latest.current.components, latest.current.frames), aspect * (part.width / part.height)));
        standWords(wordsOf(slide, deepOf(slide)));
        advance(performance.now());
        const scale = PHOTO_MAX_PX / Math.max(gl.domElement.width, gl.domElement.height);
        const small = document.createElement("canvas");
        small.width = Math.round(gl.domElement.width * scale);
        small.height = Math.round(gl.domElement.height * scale);
        const { width: w, height: h } = gl.domElement;
        small.getContext("2d")!.drawImage(gl.domElement, part.x * w, part.y * h, part.width * w, part.height * h, part.x * small.width, part.y * small.height, part.width * small.width, part.height * small.height);
        latest.current.onPhoto(slide.id, small.toDataURL("image/webp", PHOTO_QUALITY));
        photographed.current.set(slide.id, { view: slide.view, drawing, aspect, part: partOf(slide), words: wordsKey(slide) });
      } finally {
        lookThrough(beforeRegion);
        place(controls, before);
        // the words of the slide on screen, or the other slide's would stay for a frame
        standing.current.standShown();
        advance(performance.now());
        camera.userData.posing = false;
        controls.enabled = enabled;
      }
    };
    let timer = 0;
    const next = () => {
      const slide = slides.find((slide) => setupRegion(slide) && isDue(slide));
      if (!slide) return;
      const busy = flight.current !== null || pressed.current || turnFrom.current !== null;
      if (!busy) take(slide);
      timer = window.setTimeout(next, busy ? PHOTO_DELAY_MS : PHOTO_GAP_MS);
    };
    timer = window.setTimeout(next, PHOTO_DELAY_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- place and poseNow only read `get` and refs
  }, [controls, presenting, slides, drawing, loaded, width, height, get]);

  return null;
}
