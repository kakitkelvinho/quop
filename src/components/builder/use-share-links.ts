"use client";

// Share links: what the address brought when the page opened, and links pasted in later.

import { type RefObject, useCallback, useEffect, useState } from "react";
import { readStoredScene } from "@/components/builder/use-builder-scene";
import { isShareHash, hashToScene, hasWork, sceneToHash } from "@/components/builder/share-link";
import type { BuilderSceneData } from "@/components/builder/types";
import { upgradeNotice } from "@/components/builder/setup-upgrade";

const SHARE_FAILED = "Couldn't open shared setup.";

/** What a share link in the address brought when the page opened. */
export type Arrival = {
  /** a setup the table opens with, as nothing on it would be lost */
  open: BuilderSceneData | null;
  /** a setup to ask about first, as the table holds work of its own */
  ask: BuilderSceneData | null;
  /** a share link that couldn't be read */
  failed: boolean;
};

export function arrive(): Arrival {
  const hash = window.location.hash;
  if (!isShareHash(hash)) return { open: null, ask: null, failed: false };
  const shared = hashToScene(hash);
  if (!shared) return { open: null, ask: null, failed: true };
  const stored = readStoredScene();
  return stored && hasWork(stored) ? { open: null, ask: shared, failed: false } : { open: shared, ask: null, failed: false };
}

/** Drop a share link from the address, so a reload keeps the table's own edits. */
function clearShareHash() {
  const { pathname, search } = window.location;
  window.history.replaceState(null, "", pathname + search);
}

/** The address of this page with `scene` in its hash. */
function shareUrl(scene: BuilderSceneData): string {
  const { origin, pathname, search } = window.location;
  return origin + pathname + search + sceneToHash(scene);
}

type ShareLinkOptions = {
  arrival: Arrival;
  /** the setup the table opened with, for its upgrade notice */
  openingScene: BuilderSceneData;
  /** the newest setup, read when a link is made or a pasted one arrives */
  sceneRef: RefObject<BuilderSceneData>;
  announce: (message: string) => void;
  /** replaces the table with a setup, as one undo step */
  applyScene: (scene: BuilderSceneData, message: string) => void;
};

export function useShareLinks({ arrival, openingScene, sceneRef, announce, applyScene }: ShareLinkOptions) {
  /** a shared setup waiting on whether to replace the work on the table */
  const [pendingShare, setPendingShare] = useState<BuilderSceneData | null>(arrival.ask);

  // the link has done its job once read: a reload keeps the table's own edits
  useEffect(() => {
    if (isShareHash(window.location.hash)) clearShareHash();
    const message = upgradeNotice(openingScene);
    const opening = message ?? (arrival.failed ? SHARE_FAILED : arrival.open ? "Opened a shared setup." : null);
    if (!opening) return;
    const timer = window.setTimeout(() => announce(opening));
    return () => window.clearTimeout(timer);
  }, [announce, arrival, openingScene]);

  // a link pasted into the address of an open Tabletop or Slides opens too
  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash;
      if (!isShareHash(hash)) return;
      clearShareHash();
      const shared = hashToScene(hash);
      if (!shared) announce(SHARE_FAILED);
      else if (hasWork(sceneRef.current)) setPendingShare(shared);
      else applyScene(shared, "Opened a shared setup. ⌘Z undoes.");
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [announce, applyScene, sceneRef]);

  const handleShareChoice = useCallback(
    (open: boolean) => {
      const shared = pendingShare;
      setPendingShare(null);
      if (!shared) return;
      if (open) applyScene(shared, "Opened the shared setup. ⌘Z undoes.");
      else announce("Kept your setup.");
    },
    [announce, applyScene, pendingShare],
  );

  const getShareUrl = useCallback(() => shareUrl(sceneRef.current), [sceneRef]);

  const handleCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(getShareUrl());
      announce("Link copied.");
    } catch {
      announce("Copy blocked. Use Download .json.");
    }
  }, [announce, getShareUrl]);

  return { pendingShare, handleShareChoice, getShareUrl, handleCopyLink };
}
