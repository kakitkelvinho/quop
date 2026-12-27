"use client";

import { useSyncExternalStore } from "react";

import { isTypingTarget } from "@/components/builder/typing-target";

const query = "(pointer: coarse)";
let keyboardSeen = false;
const listeners = new Set<() => void>();

function changed() {
  for (const listener of listeners) listener();
}

// An on-screen keyboard types only into a text field, so a key pressed anywhere else is a real one.
function onKeyDown(event: KeyboardEvent) {
  if (keyboardSeen || isTypingTarget(event.target)) return;
  keyboardSeen = true;
  changed();
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    window.addEventListener("keydown", onKeyDown, true);
    window.matchMedia(query).addEventListener("change", changed);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    window.removeEventListener("keydown", onKeyDown, true);
    window.matchMedia(query).removeEventListener("change", changed);
  };
}

/** Whether to name keys and mouse presses: not on a touch screen, until a keyboard attached to it is used. */
export function useKeyHints(): boolean {
  return useSyncExternalStore(subscribe, () => keyboardSeen || !window.matchMedia(query).matches, () => true);
}
