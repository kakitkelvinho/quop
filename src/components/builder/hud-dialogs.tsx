"use client";

// The HUD's dialogs: import and share choices, and the setup brief.

import { useCallback, useEffect, useMemo } from "react";
import { Icon } from "@/components/builder/builder-icons";
import { setupBrief } from "@/components/builder/setup-brief";
import { PanelBar, PanelResize } from "@/components/builder/panel-frame";
import { usePanel } from "@/components/builder/use-panel-drag";

/**
 * Asked when an imported file brings a group the table already has: replace
 * it with the file's, add the file's as a copy, or cancel. Esc cancels.
 */
export function ImportChoiceDialog({
  names,
  onChoose,
}: {
  names: string[];
  onChoose: (choice: "replace" | "copy" | null) => void;
}) {
  useEscapeCloses(useCallback(() => onChoose(null), [onChoose]));
  const which = names.length === 1 ? names[0] : `${names.length} groups`;
  return (
    <div className="builderImportChoice__backdrop">
      <section
        className="builderIsland builderImportChoice"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="builderImportChoiceTitle"
        aria-describedby="builderImportChoiceText"
      >
        <h2 id="builderImportChoiceTitle" className="builderAbout__title">
          {names.length === 1 ? `${names[0]} is already on the table` : "These groups are already on the table"}
        </h2>
        <p id="builderImportChoiceText" className="builderAbout__description">
          {names.length === 1
            ? "Replace it with the file's, or add the file's beside it as a copy."
            : `${names.join(", ")}. Replace them with the file's, or add the file's beside them as copies.`}
        </p>
        <div className="builderBrief__actions">
          <button type="button" className="builderButton builderButton--primary" autoFocus onClick={() => onChoose("replace")}>
            Replace {which}
          </button>
          <button type="button" className="builderButton" onClick={() => onChoose("copy")}>
            Add as a copy
          </button>
          <button type="button" className="builderButton" onClick={() => onChoose(null)}>
            Cancel
          </button>
        </div>
      </section>
    </div>
  );
}

/**
 * Asked when a shared link arrives while the table holds work of its own:
 * open the shared setup in its place (one undo step), or keep the table. Esc keeps it.
 */
export function ShareChoiceDialog({ onChoose }: { onChoose: (open: boolean) => void }) {
  useEscapeCloses(useCallback(() => onChoose(false), [onChoose]));
  return (
    <div className="builderImportChoice__backdrop">
      <section
        className="builderIsland builderImportChoice"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="builderShareChoiceTitle"
        aria-describedby="builderShareChoiceText"
      >
        <h2 id="builderShareChoiceTitle" className="builderAbout__title">
          Open the shared setup?
        </h2>
        <p id="builderShareChoiceText" className="builderAbout__description">
          It replaces what is on your table. ⌘Z brings yours back.
        </p>
        <div className="builderBrief__actions">
          <button type="button" className="builderButton builderButton--primary" autoFocus onClick={() => onChoose(true)}>
            Open shared setup
          </button>
          <button type="button" className="builderButton" onClick={() => onChoose(false)}>
            Keep mine
          </button>
        </div>
      </section>
    </div>
  );
}

/**
 * Esc closes the panel. Capture, and stop, so this Esc closes only the panel:
 * the scene's Esc chain peels one layer per press and would otherwise also deselect.
 */
export function useEscapeCloses(onClose: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);
}

/** The setup brief, to copy into an AI assistant or save. */
export function BriefPanel({
  onCopy,
  onDownload,
  onClose,
}: {
  onCopy: () => void;
  onDownload: () => void;
  onClose: () => void;
}) {
  const brief = useMemo(() => setupBrief(), []);
  useEscapeCloses(onClose);
  const panel = usePanel("brief", { keepHeight: true, opensRestored: true });

  return (
    <aside
      {...panel.frame}
      className={`builderIsland builderAbout builderBrief builderBrief--right${panel.className}`}
      aria-labelledby="builder-brief-title"
    >
      {panel.moves ? (
        <PanelBar title="Setup brief" titleId="builder-brief-title" onClose={onClose} {...panel.bar} />
      ) : (
        <h2 id="builder-brief-title" className="builderAbout__title">
          Setup brief
        </h2>
      )}
      <p className="builderAbout__description">
        For an AI assistant. Open its reply in the Setup JSON panel: QUOP ▾, then .json.
      </p>
      <div className="builderBrief__actions">
        <button type="button" className="builderButton builderButton--primary" onClick={onCopy}>
          Copy
        </button>
        <button type="button" className="builderButton" onClick={onDownload}>
          Download .md
        </button>
      </div>
      <pre className="builderBrief__text" tabIndex={0} aria-label="The setup brief, in Markdown">
        {brief}
      </pre>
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
