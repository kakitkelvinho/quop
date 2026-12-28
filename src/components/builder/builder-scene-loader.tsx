"use client";

import { useEffect, useSyncExternalStore } from "react";

import BuilderScene from "@/components/builder/builder-scene";

const subscribe = () => () => {};

/** Keeps the page and its scripts on the device for the next visit: public/tabletop-worker.js. */
function useSavedFiles() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const page = new URL(".", window.location.href);
    // without it, or where the browser refuses it, the page loads from the network as any other
    navigator.serviceWorker.register(new URL("../../tabletop-worker.js", page), { scope: page.pathname }).catch(() => {});
  }, []);
}

/**
 * The scene needs WebGL, so the static page holds an empty table and the scene replaces it once React runs.
 * A plain import, not next/dynamic: the page then names the scene's scripts itself, so they download at once
 * rather than after the page's own, and React adds no wait (it keeps a Suspense placeholder up for 300 ms).
 */
export default function BuilderSceneLoader() {
  useSavedFiles();
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return inBrowser ? <BuilderScene /> : <div className="builderCanvasHost" />;
}
