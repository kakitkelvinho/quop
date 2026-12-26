"use client";

// The search field at the top centre that opens the search box.

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/builder/builder-icons";
import { useKeyHints } from "@/components/builder/use-key-hints";

/** ⌘ on a Mac, Ctrl elsewhere, read on the client only: the export is built without a navigator. */
function useCommandKeyLabel() {
  return useSyncExternalStore(
    noSubscription,
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"),
    () => "Ctrl K",
  );
}

function noSubscription() {
  return () => {};
}

/**
 * The search field, top centre: a button dressed as a text field, which opens
 * the Spotlight dialog as ⌘K and / do. Below 640 px it is the magnifier alone.
 */
export function SearchField({ onOpen }: { onOpen: () => void }) {
  const shortcut = useCommandKeyLabel();
  const keys = useKeyHints();
  return (
    <div className="builderIsland builderHud__search" data-guide="search">
      <button type="button" className="builderSearchField" aria-label="Search" title={keys ? `Search (${shortcut})` : "Search"} onClick={onOpen}>
        <Icon name="search" size={16} />
        <span className="builderSearchField__text" aria-hidden="true">Search</span>
        {keys ? <kbd className="builderSearchField__key" aria-hidden="true">{shortcut}</kbd> : null}
      </button>
    </div>
  );
}
