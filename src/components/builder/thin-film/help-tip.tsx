"use client";

import { useId, useState } from "react";

import { Icon } from "@/components/builder/builder-icons";

/** The page's (i): how to use the tool, on hover, keyboard focus or press. */
export function HelpTip() {
  const [pinned, setPinned] = useState(false);
  const id = useId();
  return (
    <span className="thinFilmHelp" data-pinned={pinned || undefined}>
      <button
        type="button"
        className="builderIconBtn"
        aria-label="How to use this tool"
        aria-describedby={id}
        aria-expanded={pinned}
        onClick={() => setPinned(!pinned)}
        onBlur={() => setPinned(false)}
        onKeyDown={(event) => event.key === "Escape" && setPinned(false)}
      >
        <Icon name="info" />
      </button>
      <span role="tooltip" id={id} className="thinFilmHelp__tip">
        <span><kbd>Drag</kbd> orbit</span>
        <span><kbd>Right-drag</kbd> pan</span>
        <span><kbd>Scroll</kbd> zoom</span>
        <span><kbd>Click</kbd> the sample to edit its layers</span>
        <span><kbd>Drag</kbd> across the spectrum to zoom in</span>
      </span>
    </span>
  );
}
