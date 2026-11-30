// Copy and paste of parts on the table. What is copied is a setup, the same
// JSON as Save, so it also pastes into the JSON panel, into another tab, or
// into a file. Paste is Import into this table (merge-setup.ts) with the parts
// loose and moved over: parts landing exactly where the copies stand would be
// read as the same parts and not added.

import { checkSceneText } from "./scene-text.ts";
import { selectionSubset } from "./groups.ts";
import { mergeSetup } from "./merge-setup.ts";
import { GRID_SIZE_MM, serializeScene, translateCorners, type BuilderSceneData } from "./types.ts";

export type Copied = { text: string; parts: number; frames: number };

/** The picked parts and frames as setup text; null when nothing is picked. */
export function copySelection(scene: BuilderSceneData, ids: string[]): Copied | null {
  const { scene: subset } = selectionSubset(scene, ids);
  if (subset.components.length + subset.frames.length === 0) return null;
  return { text: serializeScene(subset), parts: subset.components.length, frames: subset.frames.length };
}

export type Pasted =
  | { ok: true; scene: BuilderSceneData; ids: string[]; frameIds: string[]; summary: string }
  | { ok: false; reason: string };

/**
 * The clipboard's setup added to the table, loose, `nth` grid steps down and
 * right of where it was copied from, so a second paste doesn't hide the first.
 * The new parts and frames are listed so they can be picked.
 */
export function pasteSetup(table: BuilderSceneData, text: string, nth: number): Pasted {
  const check = checkSceneText(text);
  if (!check.ok) return { ok: false, reason: "The clipboard doesn't hold a setup." };
  const shift = GRID_SIZE_MM * nth;
  const moved: BuilderSceneData = {
    ...check.scene,
    components: check.scene.components.map((part) => ({
      ...part,
      position: [part.position[0] + shift, part.position[1], part.position[2] + shift],
    })),
    frames: check.scene.frames.map((frame) => ({ ...frame, corners: translateCorners(frame.corners, shift, shift) })),
  };
  const merged = mergeSetup(table, moved, { fileName: "Pasted", ungrouped: true });
  if (!merged.ok) return { ok: false, reason: merged.reason };
  const had = new Set([...table.components, ...table.frames].map(({ id }) => id));
  const ids = merged.scene.components.filter(({ id }) => !had.has(id)).map(({ id }) => id);
  const frameIds = merged.scene.frames.filter(({ id }) => !had.has(id)).map(({ id }) => id);
  return { ok: true, scene: merged.scene, ids, frameIds, summary: merged.summary.replace(/^Imported/, "Pasted") };
}
