"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useRef } from "react";
import { OrthographicCamera, type Vector3 } from "three";

import { fitCamera, type Insets } from "@/components/builder/canvas-camera";
import { PICTURE_ID, PICTURE_KEY, SCENE_KEY, type SavedPicture } from "@/components/builder/opening-picture-script";
import type { BuilderComponent, Frame } from "@/components/builder/types";

/** Sharp enough for the moment it shows, and small enough to read at once and to keep beside the setup. */
const PICTURE_MAX_PX = 1600;
const JPEG_QUALITY = 0.7;

function readPicture(): SavedPicture | null {
  try {
    return JSON.parse(window.localStorage.getItem(PICTURE_KEY) ?? "null") as SavedPicture | null;
  } catch {
    return null;
  }
}

function toJpeg(canvas: HTMLCanvasElement): string {
  const scale = Math.min(1, PICTURE_MAX_PX / Math.max(canvas.width, canvas.height));
  const small = document.createElement("canvas");
  small.width = Math.round(canvas.width * scale);
  small.height = Math.round(canvas.height * scale);
  small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL("image/jpeg", JPEG_QUALITY);
}

/**
 * The next visit starts with a picture of the table, shown by the page before any of the builder's scripts run
 * (opening-picture-script.ts). This takes the picture away once the live table is drawn, and takes the next one
 * as the page is left: the view it will open with, whatever the view is now.
 */
export function OpeningPicture({ components, frames, touchInsets }: { components: BuilderComponent[]; frames: Frame[]; touchInsets?: Insets }) {
  const get = useThree((state) => state.get);
  const shown = useRef(false);
  const latest = useRef({ components, frames, touchInsets });
  useLayoutEffect(() => {
    latest.current = { components, frames, touchInsets };
  });

  useFrame(() => {
    if (shown.current) return;
    shown.current = true;
    // this frame is drawn after its callbacks, so the picture goes just before the next
    requestAnimationFrame(() => {
      const picture = document.getElementById(PICTURE_ID);
      if (picture) picture.hidden = true;
    });
  });

  useEffect(() => {
    const takePicture = () => {
      if (document.visibilityState !== "hidden" || window.location.search || !shown.current) return;
      const { camera, controls, gl, size, advance } = get();
      if (!(camera instanceof OrthographicCamera)) return;
      const { theme, mode } = document.documentElement.dataset;
      const about = { scene: window.localStorage.getItem(SCENE_KEY), theme, mode, widthPx: window.innerWidth, heightPx: window.innerHeight };
      const last = readPicture();
      if (last && (Object.keys(about) as (keyof typeof about)[]).every((key) => last[key] === about[key])) return;

      const { position, quaternion, zoom } = camera.clone();
      const orbit = controls as unknown as { enabled: boolean; target: Vector3 } | null;
      const enabled = orbit?.enabled ?? false;
      // left on, the controls would steer the camera back to the point they orbit
      if (orbit) orbit.enabled = false;
      camera.userData.posing = true;
      try {
        fitCamera(camera, size, { view: "iso", ...latest.current });
        advance(performance.now());
        window.localStorage.setItem(PICTURE_KEY, JSON.stringify({ ...about, image: toJpeg(gl.domElement) } satisfies SavedPicture));
      } catch {
        // full or blocked storage: the next visit opens on the empty table
      } finally {
        camera.position.copy(position);
        camera.quaternion.copy(quaternion);
        camera.zoom = zoom;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        advance(performance.now());
        camera.userData.posing = false;
        if (orbit) orbit.enabled = enabled;
      }
    };
    // on window, which the event reaches after the document, where the autosave writes the setup this compares
    window.addEventListener("visibilitychange", takePicture);
    return () => window.removeEventListener("visibilitychange", takePicture);
  }, [get]);

  return null;
}
