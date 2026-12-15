"use client";

// The Tabletop's keys: shortcuts, Vim's keys when chosen, and the browser's copy, cut and paste.

import { type Dispatch, type RefObject, type SetStateAction, useEffect } from "react";

import { isTypingTarget } from "@/components/builder/typing-target";
import { finishDrawing, type DrawingStep } from "@/components/builder/frame-drawing";
import type { Action, createMatcher } from "@/components/builder/keymap";
import { canAim } from "@/components/builder/aim-settling";
import type { BuilderSceneApi } from "@/components/builder/use-builder-scene";
import type { EditMode } from "@/components/builder/scene-edit-state";
import {
  FINE_GRID_MM,
  GRID_SIZE_MM,
  translateCorners,
  type BuilderComponent,
  type Connection,
  type Frame,
} from "@/components/builder/types";

type SceneKeyOptions = {
  api: BuilderSceneApi;
  editMode: EditMode;
  setEditMode: Dispatch<SetStateAction<EditMode>>;
  endMode: () => void;
  selectedIds: string[];
  selectedComponents: BuilderComponent[];
  selectedFrame: Frame | null;
  selectedConnection: Connection | null;
  setSelection: Dispatch<SetStateAction<string[]>>;
  setSelectedBeamId: Dispatch<SetStateAction<string | null>>;
  setSelectedFrameId: Dispatch<SetStateAction<string | null>>;
  setSelectedConnectionId: Dispatch<SetStateAction<string | null>>;
  trayOpen: boolean;
  setTrayOpen: Dispatch<SetStateAction<boolean>>;
  vim: boolean;
  vimKeys: RefObject<ReturnType<typeof createMatcher>>;
  runKeyAction: (action: Action, count: number) => void;
  /** the picked parts as setup text, or null when nothing is picked */
  copySelected: () => string | null;
  deletePicked: () => void;
  pasteText: (text: string) => void;
  selectAllParts: () => void;
  groupSelected: () => void;
  finishGrouping: () => void;
  finishBeam: () => void;
  applyDrawing: (step: DrawingStep) => boolean;
  handleDeleteFrame: (id: string) => void;
  resetAllPanels: () => void;
  rotateSelected: (direction: 1 | -1) => void;
  duplicateSelected: () => void;
  deleteSelected: () => void;
};

export function useSceneKeys({
  api,
  editMode,
  setEditMode,
  endMode,
  selectedIds,
  selectedComponents,
  selectedFrame,
  selectedConnection,
  setSelection,
  setSelectedBeamId,
  setSelectedFrameId,
  setSelectedConnectionId,
  trayOpen,
  setTrayOpen,
  vim,
  vimKeys,
  runKeyAction,
  copySelected,
  deletePicked,
  pasteText,
  selectAllParts,
  groupSelected,
  finishGrouping,
  finishBeam,
  applyDrawing,
  handleDeleteFrame,
  resetAllPanels,
  rotateSelected,
  duplicateSelected,
  deleteSelected,
}: SceneKeyOptions) {
  // ⌘C, ⌘X and ⌘V arrive as the browser's own events, so the Edit menu works too
  // and no clipboard permission is asked
  useEffect(() => {
    const own = (event: ClipboardEvent) =>
      !isTypingTarget(event.target) && !window.getSelection()?.toString();
    const onCopy = (event: ClipboardEvent) => {
      if (!own(event)) return;
      const text = copySelected();
      if (text === null) return;
      event.clipboardData?.setData("text/plain", text);
      event.preventDefault();
    };
    const onCut = (event: ClipboardEvent) => {
      if (!own(event)) return;
      const text = copySelected();
      if (text === null) return;
      event.clipboardData?.setData("text/plain", text);
      event.preventDefault();
      deletePicked();
    };
    const onPaste = (event: ClipboardEvent) => {
      if (isTypingTarget(event.target)) return;
      const text = event.clipboardData?.getData("text/plain");
      if (!text) return;
      event.preventDefault();
      pasteText(text);
    };
    document.addEventListener("copy", onCopy);
    document.addEventListener("cut", onCut);
    document.addEventListener("paste", onPaste);
    return () => {
      document.removeEventListener("copy", onCopy);
      document.removeEventListener("cut", onCut);
      document.removeEventListener("paste", onPaste);
    };
  }, [copySelected, deletePicked, pasteText]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target)) return;

      const meta = event.metaKey || event.ctrlKey;
      if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) api.redo();
        else api.undo();
        return;
      }

      if (meta && event.key.toLowerCase() === "g" && !event.shiftKey && !event.altKey) {
        // the browser's find-next would otherwise take it
        event.preventDefault();
        if (editMode.kind === "idle" || editMode.kind === "group-pick" || editMode.kind === "add-stops") groupSelected();
        return;
      }

      if (meta && event.key.toLowerCase() === "a" && editMode.kind !== "beam" && editMode.kind !== "frame") {
        event.preventDefault();
        selectAllParts();
        return;
      }

      // ⌥0: by the key's place, since Option turns the 0 into º on a Mac
      if (event.altKey && !meta && !event.shiftKey && event.code === "Digit0") {
        event.preventDefault();
        resetAllPanels();
        return;
      }

      if (event.key === "Escape") {
        vimKeys.current.reset();
        // stop placing first, so Esc mid-run keeps the panel for the next part
        if (editMode.kind === "place") endMode();
        else if (trayOpen) setTrayOpen(false);
        else if (editMode.kind !== "idle") endMode();
        else {
          setSelection([]);
          setSelectedBeamId(null);
          setSelectedFrameId(null);
          setSelectedConnectionId(null);
        }
        return;
      }

      if (editMode.kind === "group-pick" && event.key === "Enter") {
        event.preventDefault();
        finishGrouping();
        return;
      }

      if (editMode.kind === "beam" && event.key === "Enter") {
        event.preventDefault();
        finishBeam();
        return;
      }

      if (editMode.kind === "frame") {
        const drawing = editMode.drawing;
        if (event.key === "Enter") {
          event.preventDefault();
          applyDrawing(finishDrawing(drawing.corners));
        } else if (event.key === "Backspace" || event.key === "Delete") {
          event.preventDefault();
          setEditMode({ ...editMode, drawing: { ...drawing, corners: drawing.corners.slice(0, -1), refused: false } });
        }
        return;
      }

      if (editMode.kind === "add-stops" && event.key === "Enter") {
        event.preventDefault();
        endMode();
        return;
      }

      if (selectedConnection && (event.key === "Delete" || event.key === "Backspace")) {
        event.preventDefault();
        api.deleteConnection(selectedConnection.id);
        setSelectedConnectionId(null);
        return;
      }

      if (vim) {
        const match = vimKeys.current.press(event);
        if (match.kind !== "none") {
          event.preventDefault();
          if (match.kind === "action") runKeyAction(match.action, match.count);
          return;
        }
      }
      if (selectedFrame && selectedIds.length === 0) {
        const nudge = event.shiftKey ? FINE_GRID_MM : GRID_SIZE_MM;
        const by: Record<string, [number, number]> = {
          ArrowLeft: [-nudge, 0],
          ArrowRight: [nudge, 0],
          ArrowUp: [0, -nudge],
          ArrowDown: [0, nudge],
        };
        if (by[event.key]) {
          event.preventDefault();
          api.updateFrame(selectedFrame.id, { corners: translateCorners(selectedFrame.corners, ...by[event.key]) });
        } else if (event.key === "Delete" || event.key === "Backspace") {
          event.preventDefault();
          handleDeleteFrame(selectedFrame.id);
        }
        return;
      }

      if (selectedIds.length === 0) return;

      if ((event.key === "f" || event.key === "F") && selectedIds.length === 1) {
        const component = selectedComponents[0];
        if (component && canAim(component)) {
          event.preventDefault();
          api.flipAim(component.id);
          return;
        }
      }

      const step = event.shiftKey ? FINE_GRID_MM : GRID_SIZE_MM;
      switch (event.key) {
        case "ArrowLeft":
          event.preventDefault();
          api.nudgeComponents(selectedIds, -step, 0);
          break;
        case "ArrowRight":
          event.preventDefault();
          api.nudgeComponents(selectedIds, step, 0);
          break;
        case "ArrowUp":
          event.preventDefault();
          api.nudgeComponents(selectedIds, 0, -step);
          break;
        case "ArrowDown":
          event.preventDefault();
          api.nudgeComponents(selectedIds, 0, step);
          break;
        case "Delete":
        case "Backspace":
          event.preventDefault();
          deleteSelected();
          break;
        case "r":
        case "R":
          rotateSelected(event.shiftKey ? -1 : 1);
          break;
        case "d":
        case "D":
          if (meta) return;
          duplicateSelected();
          break;
        default:
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    api,
    applyDrawing,
    deleteSelected,
    duplicateSelected,
    editMode,
    endMode,
    finishBeam,
    finishGrouping,
    groupSelected,
    handleDeleteFrame,
    resetAllPanels,
    rotateSelected,
    runKeyAction,
    selectedConnection,
    selectedFrame,
    selectedIds,
    selectedComponents,
    selectAllParts,
    setEditMode,
    setSelectedBeamId,
    setSelectedConnectionId,
    setSelectedFrameId,
    setSelection,
    setTrayOpen,
    trayOpen,
    vim,
    vimKeys,
  ]);
}
