"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PerspectiveCamera, Vector3 } from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

import { beside, offSlide, type Region, sameRegion, secondRegion, setupRegion, WHOLE } from "@/components/builder/slide-halves";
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
  /** the setup in the other half, seen from a second place */
  second: { view: SlideView; region: Region } | null;
  /** draws on the canvas that keeps the second view's picture, or hides it */
  onSecond: (draw: ((canvas: HTMLCanvasElement) => void) | null) => void;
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

type Flight = { from: Pose; to: Pose; fromRegion: Region; toRegion: Region; ms: number; startMs: number | null };
type Flown = { pose: Pose; region: Region; over: boolean };

/** How far a flight is by now, counted from the first frame drawn, or a slow one would skip the start. */
function flownBy(flight: Flight): Flown {
  flight.startMs ??= performance.now();
  const t = Math.min(1, (performance.now() - flight.startMs) / flight.ms);
  const k = t ** 3 * (10 - 15 * t + 6 * t * t);
  const { fromRegion: a, toRegion: b } = flight;
  const mix = (key: keyof Region) => a[key] + (b[key] - a[key]) * k;
  return { pose: flightPose(flight.from, flight.to, t), region: t === 1 ? b : { x: mix("x"), y: mix("y"), width: mix("width"), height: mix("height") }, over: t === 1 };
}

const wantsLessMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Stands the camera where the slide says, flies it from one slide to the next, and photographs each for its thumbnail. */
export function SlideCamera({ view, hidden, region, slide: shownSlide, font, change, second, onSecond, returns, presenting, onTurned, slides, onPhoto, onReady, onStanding, components, frames, drawing, pivotRef }: Omit<SlideCameraProps, "steerable"> & { pivotRef: RefObject<Vector3 | null> }) {
  const get = useThree((state) => state.get);
  const invalidate = useThree((state) => state.invalidate);
  const controls = useThree((state) => state.controls) as OrbitControlsImpl | null;
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  const flight = useRef<Flight | null>(null);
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
  const photographed = useRef(new Map<string, { view: SlideView; drawing: object; aspect: number; part: string; words: string; second: SlideView | undefined }>());
  /** where the second view stands; its picture is drawn by the same camera, and kept until something in it changes */
  const other = useRef<{ pose: Pose; region: Region; flight: Flight | null; leaves: boolean } | null>(null);
  const otherDue = useRef(false);
  const mainWas = useRef<Pose | null>(null);
  const swapped = useRef(false);
  const viewsWere = useRef<{ view: SlideView | null; second: SlideView | null }>({ view: null, second: null });
  const deepOf = (slide: Slide): Deep[] => [...slide.pictures, ...slide.texts].filter((item) => isDeep(item, slide));
  const distanceAt = (slide: Slide, depth: number, fromSecond: boolean) => {
    const { size } = get();
    const secondPart = fromSecond ? secondRegion(slide) : null;
    const part = secondPart ?? setupRegion(slide) ?? WHOLE;
    const boxes = toBoxes(latest.current.components, latest.current.frames);
    const range = depthRange(poseOn(secondPart ? slide.secondView! : slide.view, boxes, (part.width * size.width) / (part.height * size.height)), boxes);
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
  const wordsOf = (slide: Slide, items: Deep[], pages = 0, fromSecond = false): PlacedWords[] =>
    items.map((item) => ({ item, distanceMm: distanceAt(slide, item.depth!, fromSecond), shiftPx: pages * travelOf(item.depth) * get().size.width }));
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

  const standShown = (fromSecond = false) => {
    if (!shownSlide) return standWords([]);
    if (!fromSecond) {
      // words in the scene may reach past the setup's half, up to where the second view draws them
      const areDeep = deepOf(shownSlide).length || (change && deepOf(change.from).length);
      cutTo(!areDeep ? regionNow.current : other.current ? beside(other.current.region) : WHOLE);
    }
    if (!change) return standWords(wordsOf(shownSlide, deepOf(shownSlide), 0, fromSecond));
    if (changeStart.current?.change !== change) changeStart.current = { change, atMs: performance.now() };
    const t = Math.min(1, (performance.now() - changeStart.current.atMs) / CHANGE_MS);
    const k = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
    const way = change.back ? -1 : 1;
    const { from } = change;
    const old = deepOf(from);
    const now = deepOf(shownSlide);
    standWords([
      ...wordsOf(shownSlide, pick(now, old, true), 0, fromSecond),
      ...wordsOf(from, pick(old, now, false), -way * k, fromSecond),
      ...wordsOf(shownSlide, pick(now, old, false), way * (1 - k), fromSecond),
    ]);
    if (t < 1) invalidate();
  };
  const standing = useRef({ standShown, ids: "" });
  useLayoutEffect(() => {
    standing.current.standShown = standShown;
  });
  useLayoutEffect(() => {
    otherDue.current = true;
    invalidate();
  }, [shownSlide, change, drawing, loaded, invalidate]);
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

  // before the first view's flight is set up, since both start from where the cameras are now
  useEffect(() => {
    if (!controls || !width || !height) return;
    const was = other.current;
    const were = viewsWere.current;
    viewsWere.current = { view, second: second?.view ?? null };
    const seen = placedAt.current === `${width}x${height}` && !wasHidden.current && !wantsLessMotion();
    swapped.current = false;
    otherDue.current = true;
    invalidate();
    if (!second) {
      // on a slide of words both views fade where they are
      if (hidden) other.current = null;
      else if (was && seen) {
        const { pose, region } = was;
        other.current = { pose, region, leaves: true, flight: { from: pose, to: pose, fromRegion: region, toRegion: offSlide(region), ms: flightMs(pose, pose), startMs: null } };
      } else {
        other.current = null;
        onSecond(null);
      }
      return;
    }
    const to = poseOn(second.view, toBoxes(latest.current.components, latest.current.frames), (second.region.width * width) / (second.region.height * height));
    const main = poseNow(controls);
    // the hand took the other half: the two views trade places, and nothing on the slide moves
    const tradePlaces = were.view === second.view && were.second === view;
    swapped.current = was !== null && (tradePlaces || (samePose(main, to) && sameRegion(regionNow.current, second.region)));
    const from = was?.pose ?? main;
    const fromRegion = was?.region ?? offSlide(second.region);
    const jump = swapped.current || !seen || (samePose(from, to) && sameRegion(fromRegion, second.region));
    other.current = jump ? { pose: to, region: second.region, leaves: false, flight: null }
      : { pose: from, region: fromRegion, leaves: false, flight: { from, to, fromRegion, toRegion: second.region, ms: flightMs(from, to), startMs: null } };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- poseNow only reads `get` and refs
  }, [second, view, hidden, width, height, controls, get, invalidate, onSecond]);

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
    // a press that took the other half is already turning it
    turnFrom.current = swapped.current && pressed.current ? to : null;
    window.clearTimeout(turnRest.current);

    const from = poseNow(controls);
    const jump = swapped.current || unseen || placedAt.current !== size || wantsLessMotion() || (samePose(from, to) && sameRegion(regionNow.current, region));
    placedAt.current = size;
    flight.current = jump ? null : { from, to, fromRegion: regionNow.current, toRegion: region, ms: flightMs(from, to), startMs: null };
    // both halves move together
    if (flight.current && other.current?.flight) {
      const ms = Math.max(flight.current.ms, other.current.flight.ms);
      flight.current.ms = ms;
      other.current = { ...other.current, flight: { ...other.current.flight, ms } };
    }
    if (jump) {
      lookThrough(region);
      place(controls, to);
    }
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- place and poseNow only read `get` and refs
  }, [view, hidden, region, returns, width, height, controls, get, invalidate]);

  const drawSecond = () => {
    const { pose, region: part } = other.current!;
    const { camera, gl, advance } = get();
    const orbit = get().controls as OrbitControlsImpl;
    const before = poseNow(orbit);
    const beforeRegion = regionNow.current;
    const { enabled } = orbit;
    const pivot = pivotRef.current;
    orbit.enabled = false;
    camera.userData.posing = true;
    try {
      lookThrough(part);
      place(orbit, pose);
      standShown(true);
      advance(performance.now());
      const { width: w, height: h } = gl.domElement;
      const left = Math.max(0, Math.round(part.x * w));
      const top = Math.max(0, Math.round(part.y * h));
      const wide = Math.min(w, Math.round((part.x + part.width) * w)) - left;
      const high = Math.min(h, Math.round((part.y + part.height) * h)) - top;
      onSecond((canvas) => {
        if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
        const pen = canvas.getContext("2d")!;
        pen.clearRect(0, 0, w, h);
        if (wide > 0 && high > 0) pen.drawImage(gl.domElement, left, top, wide, high, left, top, wide, high);
      });
    } finally {
      lookThrough(beforeRegion);
      place(orbit, before);
      pivotRef.current = pivot;
      camera.userData.posing = false;
      orbit.enabled = enabled;
    }
  };
  // before the first view is drawn, which then stays on the canvas
  useFrame(() => {
    const now = other.current;
    if (!controls || !now || get().camera.userData.posing) return;
    const going = now.flight;
    if (going) {
      const flown = flownBy(going);
      Object.assign(now, { pose: flown.pose, region: flown.region });
      if (flown.over) now.flight = null;
      else invalidate();
      if (flown.over && now.leaves) {
        other.current = null;
        onSecond(null);
        return;
      }
    }
    // A second drawing costs as much as the first, so it is left out while only the first view moves. Any other
    // frame was asked for by something in the scene, a model that has loaded for one.
    const main = poseNow(controls);
    const onlyMainMoves = flight.current !== null || pressed.current || !mainWas.current || !samePose(main, mainWas.current);
    mainWas.current = main;
    const wordsMove = change !== null && shownSlide !== null && deepOf(shownSlide).length + deepOf(change.from).length > 0;
    if (onlyMainMoves && !going && !otherDue.current && !wordsMove) return;
    otherDue.current = false;
    drawSecond();
  }, -3);

  // before the labels and the controls, so they follow the camera in the same frame
  useFrame(() => {
    if (!flight.current || !controls || get().camera.userData.posing) return;
    const { pose, region: part, over } = flownBy(flight.current);
    lookThrough(part);
    place(controls, pose);
    if (over) flight.current = null;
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
      return !last || last.view !== slideView || last.drawing !== drawing || last.part !== partOf(slide) || last.words !== wordsKey(slide) || last.second !== slide.secondView || Math.abs(last.aspect - aspect) > 0.01;
    };
    const take = (slide: Slide) => {
      const { camera, gl, advance } = get();
      const before = poseNow(controls);
      const beforeRegion = regionNow.current;
      const enabled = controls.enabled;
      // left on, the controls would steer the camera back
      controls.enabled = false;
      camera.userData.posing = true;
      try {
        const { width: w, height: h } = gl.domElement;
        const scale = PHOTO_MAX_PX / Math.max(w, h);
        const small = document.createElement("canvas");
        small.width = Math.round(w * scale);
        small.height = Math.round(h * scale);
        const pen = small.getContext("2d")!;
        const shoot = (view: SlideView, part: Region, fromSecond: boolean) => {
          lookThrough(part);
          place(controls, poseOn(view, toBoxes(latest.current.components, latest.current.frames), aspect * (part.width / part.height)));
          standWords(wordsOf(slide, deepOf(slide), 0, fromSecond));
          advance(performance.now());
          pen.drawImage(gl.domElement, part.x * w, part.y * h, part.width * w, part.height * h, part.x * small.width, part.y * small.height, part.width * small.width, part.height * small.height);
        };
        shoot(slide.view, setupRegion(slide) ?? WHOLE, false);
        const secondPart = secondRegion(slide);
        if (secondPart) shoot(slide.secondView!, secondPart, true);
        latest.current.onPhoto(slide.id, small.toDataURL("image/webp", PHOTO_QUALITY));
        photographed.current.set(slide.id, { view: slide.view, drawing, aspect, part: partOf(slide), words: wordsKey(slide), second: slide.secondView });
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
      const busy = flight.current !== null || Boolean(other.current?.flight) || pressed.current || turnFrom.current !== null;
      if (!busy) take(slide);
      timer = window.setTimeout(next, busy ? PHOTO_DELAY_MS : PHOTO_GAP_MS);
    };
    timer = window.setTimeout(next, PHOTO_DELAY_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- place and poseNow only read `get` and refs
  }, [controls, presenting, slides, drawing, loaded, width, height, get]);

  return null;
}
