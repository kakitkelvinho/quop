"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef } from "react";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

import { itemBoxes } from "@/components/builder/canvas-camera";
import {
  type Box, FLIGHT_MS, flightPose, openingView, type Pose, poseOn, samePose, SLIDE_FOV_DEG,
} from "@/components/builder/slide-view";
import type { BuilderComponent, Frame, Slide, SlideView } from "@/components/builder/types";

export const SLIDE_CAMERA = { fov: SLIDE_FOV_DEG, near: 20, far: 40000, position: [1400, 1150, 1400] as [number, number, number] };

const PHOTO_MAX_PX = 320;
const PHOTO_QUALITY = 0.75;
/** Thumbnails are taken once the slides have been still for this long, ms, and then one at a time. */
const PHOTO_DELAY_MS = 500;
const PHOTO_GAP_MS = 60;

export type SlideCameraProps = {
  /** the slide on screen; null on a setup without slides */
  view: SlideView | null;
  /** counts the presses that ask to go back to the slide's view */
  returns: number;
  /** the pointer may turn the view: off while presenting */
  steerable: boolean;
  /** whether the view was turned away from the slide's by hand */
  onSteered: (steered: boolean) => void;
  /** the slides to take thumbnails of */
  slides: Slide[];
  onPhoto: (slideId: string, url: string) => void;
  onReady: (camera: { view: () => SlideView }) => void;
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
export function SlideCamera({ view, returns, steerable, onSteered, slides, onPhoto, onReady, components, frames, drawing }: SlideCameraProps) {
  const get = useThree((state) => state.get);
  const invalidate = useThree((state) => state.invalidate);
  const controls = useThree((state) => state.controls) as OrbitControlsImpl | null;
  const width = useThree((state) => state.size.width);
  const height = useThree((state) => state.size.height);
  const flight = useRef<{ from: Pose; to: Pose; startMs: number } | null>(null);
  const steering = useRef(false);
  const pressed = useRef(false);
  const placedAt = useRef<string | null>(null);
  const photographed = useRef(new Map<string, { view: SlideView; drawing: object; aspect: number }>());
  const latest = useRef({ components, frames, onSteered, onPhoto });
  useLayoutEffect(() => {
    latest.current = { components, frames, onSteered, onPhoto };
  });

  const place = (orbit: OrbitControlsImpl, { positionMm, targetMm }: Pose) => {
    const { camera } = get();
    camera.position.set(...positionMm);
    orbit.target.set(...targetMm);
    camera.lookAt(orbit.target);
    camera.updateMatrixWorld();
  };
  const poseNow = (orbit: OrbitControlsImpl): Pose => ({ positionMm: get().camera.position.toArray(), targetMm: orbit.target.toArray() });

  useEffect(() => {
    if (!controls || !width || !height) return;
    const aspect = width / height;
    const boxes = toBoxes(latest.current.components, latest.current.frames);
    const to = poseOn(view ?? openingView(boxes, aspect), boxes, aspect);
    stopGliding(controls);
    steering.current = false;
    latest.current.onSteered(false);

    const from = poseNow(controls);
    const size = `${width}x${height}`;
    const jump = placedAt.current !== size || window.matchMedia("(prefers-reduced-motion: reduce)").matches || samePose(from, to);
    placedAt.current = size;
    flight.current = jump ? null : { from, to, startMs: performance.now() };
    if (jump) place(controls, to);
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- place and poseNow only read `get`
  }, [view, returns, width, height, controls, get, invalidate]);

  // before the labels and the controls, so they follow the camera in the same frame
  useFrame(() => {
    if (!flight.current || !controls) return;
    const { from, to, startMs } = flight.current;
    const t = (performance.now() - startMs) / FLIGHT_MS;
    place(controls, flightPose(from, to, t));
    if (t >= 1) flight.current = null;
    else invalidate();
  }, -2);

  useEffect(() => {
    if (!controls) return;
    const start = () => {
      flight.current = null;
      steering.current = true;
      pressed.current = true;
    };
    const end = () => {
      pressed.current = false;
    };
    const change = () => {
      if (steering.current) latest.current.onSteered(true);
    };
    controls.addEventListener("start", start);
    controls.addEventListener("end", end);
    controls.addEventListener("change", change);
    return () => {
      controls.removeEventListener("start", start);
      controls.removeEventListener("end", end);
      controls.removeEventListener("change", change);
    };
  }, [controls]);

  useEffect(() => {
    if (!controls) return;
    onReady({
      view: () => ({ positionMm: get().camera.position.toArray(), targetMm: controls.target.toArray(), aspect: get().size.width / get().size.height }),
    });
  }, [controls, get, onReady]);

  useEffect(() => {
    if (!controls || !steerable || !width || !height) return;
    const aspect = width / height;
    const isDue = ({ id, view: slideView }: Slide) => {
      const last = photographed.current.get(id);
      return !last || last.view !== slideView || last.drawing !== drawing || Math.abs(last.aspect - aspect) > 0.01;
    };
    const take = (slide: Slide) => {
      const { camera, gl, advance } = get();
      const before = poseNow(controls);
      const enabled = controls.enabled;
      // left on, the controls would steer the camera back
      controls.enabled = false;
      camera.userData.posing = true;
      try {
        place(controls, poseOn(slide.view, toBoxes(latest.current.components, latest.current.frames), aspect));
        advance(performance.now());
        const scale = PHOTO_MAX_PX / Math.max(gl.domElement.width, gl.domElement.height);
        const small = document.createElement("canvas");
        small.width = Math.round(gl.domElement.width * scale);
        small.height = Math.round(gl.domElement.height * scale);
        small.getContext("2d")!.drawImage(gl.domElement, 0, 0, small.width, small.height);
        latest.current.onPhoto(slide.id, small.toDataURL("image/jpeg", PHOTO_QUALITY));
        photographed.current.set(slide.id, { view: slide.view, drawing, aspect });
      } finally {
        place(controls, before);
        advance(performance.now());
        camera.userData.posing = false;
        controls.enabled = enabled;
      }
    };
    let timer = 0;
    const next = () => {
      const slide = slides.find(isDue);
      if (!slide) return;
      const busy = flight.current !== null || pressed.current;
      if (!busy) take(slide);
      timer = window.setTimeout(next, busy ? PHOTO_DELAY_MS : PHOTO_GAP_MS);
    };
    timer = window.setTimeout(next, PHOTO_DELAY_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- place and poseNow only read `get`
  }, [controls, steerable, slides, drawing, width, height, get]);

  return null;
}
