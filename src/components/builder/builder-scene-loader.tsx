"use client";

import { useSyncExternalStore } from "react";

import BuilderScene from "@/components/builder/builder-scene";

const subscribe = () => () => {};

/**
 * The scene needs WebGL, so the static page holds an empty table and the scene replaces it once React runs.
 * A plain import, not next/dynamic: the page then names the scene's scripts itself, so they download at once
 * rather than after the page's own, and React adds no wait (it keeps a Suspense placeholder up for 300 ms).
 */
export default function BuilderSceneLoader() {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return inBrowser ? <BuilderScene /> : <div className="builderCanvasHost" />;
}
