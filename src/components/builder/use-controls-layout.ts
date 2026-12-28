"use client";

import { useSyncExternalStore } from "react";

export type ControlsLayout = "computer" | "tablet" | "phone";

const TOUCH_QUERY = "(pointer: coarse)";
/** A touch screen as narrow as a phone upright, or as low as one on its side. A narrow window with a mouse is not one. */
export const PHONE_QUERY = "(pointer: coarse) and (max-width: 640px), (pointer: coarse) and (max-height: 500px)";

function subscribe(listener: () => void) {
  const queries = [TOUCH_QUERY, PHONE_QUERY].map((query) => window.matchMedia(query));
  for (const query of queries) query.addEventListener("change", listener);
  return () => {
    for (const query of queries) query.removeEventListener("change", listener);
  };
}

function current(): ControlsLayout {
  if (window.matchMedia(PHONE_QUERY).matches) return "phone";
  return window.matchMedia(TOUCH_QUERY).matches ? "tablet" : "computer";
}

/** Whose controls the Tabletop shows: a phone's (phone-hud.tsx), a tablet's (tablet-hud.tsx) or the computer's (builder-hud.tsx). */
export function useControlsLayout(): ControlsLayout {
  return useSyncExternalStore(subscribe, current, () => "computer");
}
