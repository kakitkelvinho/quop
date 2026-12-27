"use client";

import { useCallback, useEffect, useState } from "react";

const TURN_HINT_KEY = "quop:builder:turn-hint";
const SIDEWAYS_QUERY = "(orientation: landscape)";

function readDone(): boolean {
  try {
    return window.localStorage.getItem(TURN_HINT_KEY) === "done";
  } catch {
    return false;
  }
}

/**
 * Whether to suggest turning the phone, which gives the table more width, and how to stop. A hint
 * and not a button: Safari on an iPhone lets no page turn the screen. Dismissing it or turning
 * the phone once ends it for good.
 */
export function useTurnHint(): [shown: boolean, dismiss: () => void] {
  const [done, setDone] = useState(() => window.matchMedia(SIDEWAYS_QUERY).matches || readDone());
  const dismiss = useCallback(() => {
    setDone(true);
    try {
      window.localStorage.setItem(TURN_HINT_KEY, "done");
    } catch {
      // it may show again next time
    }
  }, []);
  useEffect(() => {
    if (done) return;
    const sideways = window.matchMedia(SIDEWAYS_QUERY);
    const onTurn = () => {
      if (sideways.matches) dismiss();
    };
    sideways.addEventListener("change", onTurn);
    return () => sideways.removeEventListener("change", onTurn);
  }, [done, dismiss]);
  return [!done, dismiss];
}
