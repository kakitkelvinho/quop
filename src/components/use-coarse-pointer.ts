"use client";

import { useSyncExternalStore } from "react";

const query = "(pointer: coarse)";
function subscribe(onChange: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** Whether the main pointer is a finger; false while the page is prerendered. */
export function useCoarsePointer() {
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
