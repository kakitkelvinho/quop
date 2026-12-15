"use client";

// The JSON panel: the setup file as text, edited live.

import { useState, useEffect, useDeferredValue, useMemo, useCallback, useRef } from "react";
import { Icon } from "@/components/builder/builder-icons";
import { checkSceneText, SCENE_TEXT_MAX_BYTES } from "@/components/builder/scene-text";
import { PanelBar, PanelResize } from "@/components/builder/panel-frame";
import { usePanel } from "@/components/builder/use-panel-drag";
import { JsonPanelFiles } from "@/components/builder/json-panel-files";
import { type BuilderSceneData, serializeScene } from "@/components/builder/types";
import { type JsonDraft, jsonPanelView, editJson } from "@/components/builder/json-panel-text";
import type { BuilderHudProps } from "@/components/builder/builder-hud-props";
import { useEscapeCloses } from "@/components/builder/hud-dialogs";

/** How long the table must be still before the JSON panel writes it out again, ms. */
const JSON_SETTLE_MS = 120;

/**
 * The setup as JSON, to read, tweak, copy, paste over or fill from a file,
 * in the parts panel's place. The box follows the table until the author
 * edits it; then it holds their draft (see json-panel-text). Typed or pasted
 * edits reach the table through Apply; opening a valid file replaces it at once.
 * Both paths take only text checkSceneText passed:
 * within its size, valid JSON, a setup's shape and counts, colours and labels
 * made safe by parseScene.
 */
export function JsonPanel({
  scene,
  emptyClicks,
  onApply,
  onClose,
  onSave,
  onImport,
}: {
  scene: BuilderSceneData;
  emptyClicks: number;
  onApply: (scene: BuilderSceneData, summary: string) => void;
  onClose: () => void;
  onSave: () => void;
  onImport: BuilderHudProps["onImport"];
}) {
  // A drag previews a new scene on every pointer move, so the box writes the
  // table out once it has been still for a moment, not on every frame.
  const [live, setLive] = useState(() => serializeScene(scene));
  useEffect(() => {
    const timer = window.setTimeout(() => setLive(serializeScene(scene)), JSON_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [scene]);
  const [draft, setDraft] = useState<JsonDraft | null>(null);
  const view = jsonPanelView(live, draft);
  const { text, edited } = view;
  const [note, setNote] = useState<string | null>(null);
  // a large paste is checked once typing settles, not on every keystroke
  const settled = useDeferredValue(text);
  const check = useMemo(() => checkSceneText(settled), [settled]);
  const edit = (next: string) => setDraft(editJson(live, draft, next));
  // an open dialog (open a .json, or a group already on the table) takes its own Esc
  useEscapeCloses(
    useCallback(() => {
      if (!document.querySelector('[role="alertdialog"]')) onClose();
    }, [onClose]),
  );
  // a click on empty table closes the panel, unless it holds edits not yet applied
  const seenClicks = useRef(emptyClicks);
  useEffect(() => {
    if (emptyClicks === seenClicks.current) return;
    seenClicks.current = emptyClicks;
    if (!edited) onClose();
  }, [emptyClicks, edited, onClose]);

  const copy = async () => {
    try {
      // the table as it is this moment, even mid-settle, unless there's a draft
      await navigator.clipboard.writeText(draft ? draft.text : serializeScene(scene));
      setNote("Copied.");
    } catch {
      setNote("Copy blocked: use ⌘C.");
    }
  };
  const paste = async () => {
    try {
      const pasted = await navigator.clipboard.readText();
      if (pasted.length > SCENE_TEXT_MAX_BYTES) setNote("Too long.");
      else {
        edit(pasted);
        setNote("Pasted.");
      }
    } catch {
      setNote("Paste blocked: use ⌘V.");
    }
  };
  // the folder's Replace applies a checked file in one undo step
  const replaceFrom = async (file: File) => {
    if (file.size > SCENE_TEXT_MAX_BYTES) {
      setNote(`${file.name} is over ${SCENE_TEXT_MAX_BYTES / 1_000_000} MB.`);
      return;
    }
    const fileText = await file.text();
    const opened = checkSceneText(fileText);
    if (!opened.ok) {
      edit(fileText);
      setNote(`Couldn't open ${file.name}: ${opened.error}`);
      return;
    }
    setLive(serializeScene(opened.scene));
    setDraft(null);
    setNote(`Opened ${file.name}.`);
    onApply(opened.scene, opened.summary);
  };
  // the folder's Add: merged into the table as it stands (merge-setup)
  const addFrom = async (file: File) => {
    if (file.size > SCENE_TEXT_MAX_BYTES) {
      onImport(null, file.name);
      return;
    }
    onImport(await file.text(), file.name);
  };
  const panel = usePanel("json", { keepHeight: true, opensRestored: true });

  return (
    <aside
      {...panel.frame}
      className={`builderIsland builderAbout builderBrief builderJson${panel.className}`}
      aria-labelledby="builder-json-title"
    >
      {panel.moves ? (
        <PanelBar title="Setup JSON" titleId="builder-json-title" onClose={onClose} {...panel.bar} />
      ) : (
        <h2 id="builder-json-title" className="builderAbout__title">
          Setup JSON
        </h2>
      )}
      <div className="builderBrief__actions">
        <button
          type="button"
          className="builderButton builderButton--primary"
          disabled={!check.ok || !edited || settled !== text}
          onClick={() => {
            if (!check.ok) return;
            onApply(check.scene, check.summary);
            // follow the table again, from the setup just applied rather than
            // the one it replaced
            setLive(serializeScene(check.scene));
            setDraft(null);
          }}
        >
          Apply
        </button>
        <JsonPanelFiles
          onCopy={() => void copy()}
          onPaste={() => void paste()}
          onSave={onSave}
          onReplace={(file) => void replaceFrom(file)}
          onAdd={(file) => void addFrom(file)}
        />
      </div>
      <textarea
        className="builderBrief__text builderJson__text"
        value={text}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        aria-label="The setup, as JSON"
        aria-describedby="builder-json-check"
        aria-invalid={!check.ok}
        onChange={(event) => {
          edit(event.target.value);
          setNote(null);
        }}
      />
      <p id="builder-json-check" className={`builderJson__check${check.ok ? "" : " is-error"}`} role="status">
        {check.ok
          ? `${edited ? "Edited, not on the table yet" : "Live"}: ${check.summary}.${check.skipped ? ` ${check.skipped} skipped.` : ""}`
          : check.error}
      </p>
      {view.behind ? (
        <p className="builderJson__note">The table has changed since you began editing; Revert shows it as it is now.</p>
      ) : null}
      {note ? <p className="builderJson__note">{note}</p> : null}
      {edited ? (
        <button type="button" className="builderJson__revert" onClick={() => setDraft(null)}>
          Revert
        </button>
      ) : null}
      {panel.moves ? null : (
        <button
          type="button"
          className="builderHud__close"
          aria-label="Close panel"
          title="Close (Esc)"
          onClick={onClose}
        >
          <Icon name="close" size={16} />
        </button>
      )}
      {panel.resize ? <PanelResize {...panel.resize} /> : null}
    </aside>
  );
}
