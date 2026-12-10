"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Icon } from "@/components/builder/builder-icons";
import { search, type Entry } from "@/components/builder/spotlight";

const KIND: Record<Entry["kind"], string> = {
  part: "Part",
  add: "Add",
  beam: "Beam",
  frame: "Frame",
  group: "Group",
  command: "Do",
  show: "Show",
};

/**
 * The search box: a modal over the table, near the top, as Spotlight is.
 * Type a name, a synonym or a near miss; ↑↓ choose, Enter or a click runs it,
 * Esc or a click outside closes it.
 */
export function SpotlightDialog({ open, entries, onGo, onClose }: { open: boolean; entries: Entry[]; onGo: (entry: Entry) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="builderSpotlight"
      aria-label="Search"
      data-testid="spotlight"
      onClose={onClose}
      // Esc closes the dialog only: the scene's Esc would also deselect
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {open ? <Body entries={entries} onGo={onGo} /> : null}
    </dialog>
  );
}

function Body({ entries, onGo }: { entries: Entry[]; onGo: (entry: Entry) => void }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const found = useMemo(() => search(entries, query), [entries, query]);
  const active = Math.min(index, Math.max(0, found.length - 1));
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    listRef.current?.querySelector("[data-active]")?.scrollIntoView({ block: "nearest" });
  }, [active]);
  const go = (entry: Entry) => {
    if (!entry.disabled) onGo(entry);
  };
  return (
    <div className="builderSpotlight__body">
      <div className="builderSpotlight__field">
        <Icon name="search" />
        <input
          autoFocus
          className="builderSpotlight__input"
          type="search"
          placeholder="Find a part, a beam, or what to do: mirror, lens, ruler, png…"
          aria-label="Search"
          role="combobox"
          aria-expanded={found.length > 0}
          aria-controls="builder-spotlight-results"
          aria-activedescendant={found.length ? `builder-spotlight-${found[active].id}` : undefined}
          value={query}
          data-testid="spotlight-input"
          onChange={(event) => {
            setQuery(event.target.value);
            setIndex(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setIndex(Math.min(active + 1, found.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setIndex(Math.max(active - 1, 0));
            } else if (event.key === "Enter" && found.length) {
              event.preventDefault();
              go(found[active]);
            }
          }}
        />
        <kbd className="builderSpotlight__esc">Esc</kbd>
      </div>
      {query.trim() ? (
        <ul ref={listRef} id="builder-spotlight-results" className="builderSpotlight__results" role="listbox" aria-label="Results">
          {found.map((entry, i) => (
            <li
              key={entry.id}
              id={`builder-spotlight-${entry.id}`}
              role="option"
              aria-selected={i === active}
              aria-disabled={entry.disabled}
              data-active={i === active || undefined}
            >
              <button type="button" className="builderSpotlight__result" tabIndex={-1} disabled={entry.disabled} onClick={() => go(entry)} onMouseMove={() => setIndex(i)}>
                <span className="builderSpotlight__kind" data-kind={entry.kind}>{KIND[entry.kind]}</span>
                <span className="builderSpotlight__title">{entry.title}</span>
                <span className="builderSpotlight__where">{entry.where}</span>
              </button>
            </li>
          ))}
          {!found.length ? <li className="builderSpotlight__none">Nothing by that name. Try “mirror”, “grid” or “link”.</li> : null}
        </ul>
      ) : (
        <p className="builderSpotlight__hint">Parts on the table, parts to add, beams, frames, groups and commands. <kbd>↑</kbd><kbd>↓</kbd> choose, <kbd>↵</kbd> go.</p>
      )}
    </div>
  );
}
