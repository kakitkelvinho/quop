"use client";

import { useSyncExternalStore } from "react";

/** A touch screen as narrow as a phone upright, or as low as one on its side. A narrow window with a mouse is not one. */
export const PHONE_QUERY = "(pointer: coarse) and (max-width: 640px), (pointer: coarse) and (max-height: 500px)";

function subscribe(listener: () => void) {
  const query = window.matchMedia(PHONE_QUERY);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}

/** Whether the Tabletop shows its phone controls (phone-hud.tsx) in place of the computer's. */
export function usePhoneLayout(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(PHONE_QUERY).matches, () => false);
}
