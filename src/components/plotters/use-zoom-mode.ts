"use client";

import { useState, useSyncExternalStore } from "react";
import type { ZoomMode } from "./box-zoom";

const query = "(pointer: coarse)";
function subscribe(onChange: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function useZoomMode() {
  const touch = useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
  const [picked, setPicked] = useState<ZoomMode | null>(null);
  return [picked ?? (touch ? "box" : "x"), setPicked] as const;
}
