// What is selected on the table: parts, or one beam, frame or connection, and never two kinds at once.

export type Selection =
  | { kind: "none" }
  /** in the order they were picked; the last is the primary */
  | { kind: "parts"; ids: string[] }
  /** `id` is a saved beam's, or a traced branch's (see branchSelectionId) */
  | { kind: "beam" | "frame" | "connection"; id: string };

export type SingleKind = Exclude<Selection["kind"], "none" | "parts">;

export const NOTHING: Selection = { kind: "none" };

const NO_IDS: string[] = [];

export function selectParts(ids: string[]): Selection {
  return ids.length ? { kind: "parts", ids } : NOTHING;
}

/** What a group or a paste holds: its parts, or its first frame when it has no parts. */
export function selectPartsOrFrame(ids: string[], frameId: string | undefined): Selection {
  return ids.length === 0 && frameId ? { kind: "frame", id: frameId } : selectParts(ids);
}

export function selectedPartIds(selection: Selection): string[] {
  return selection.kind === "parts" ? selection.ids : NO_IDS;
}

export function selectedId(selection: Selection, kind: SingleKind): string | null {
  return selection.kind === kind ? selection.id : null;
}

export function addParts(selection: Selection, ids: string[]): Selection {
  return selectParts([...new Set([...selectedPartIds(selection), ...ids])]);
}

export function removePart(selection: Selection, id: string): Selection {
  return selection.kind === "parts" ? selectParts(selection.ids.filter((entry) => entry !== id)) : selection;
}

export function togglePart(selection: Selection, id: string): Selection {
  return selectedPartIds(selection).includes(id) ? removePart(selection, id) : addParts(selection, [id]);
}

/** Lets go of a beam, frame or connection that is going away; any other selection stays. */
export function dropSingle(selection: Selection, kind: SingleKind, id: string): Selection {
  return selectedId(selection, kind) === id ? NOTHING : selection;
}

export function toggleSingle(selection: Selection, kind: SingleKind, id: string): Selection {
  return selectedId(selection, kind) === id ? NOTHING : { kind, id };
}
