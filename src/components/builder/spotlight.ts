// The search box (⌘K / Ctrl K, or /): every part on the table, every kind of
// part to add, every beam, frame and group, and every command, by name, by a
// synonym or by a near miss. Pure: builder-hud.tsx draws the box and runs what
// an entry names. Its scoring is levtrap's search box (#141 there), so the two
// tools answer the same words the same way.

import type { ControlsLayout } from "./use-controls-layout.ts";
import {
  BLOCK_SYMBOL_LABELS,
  BLOCK_SYMBOLS,
  COMPONENT_SPECS,
  PART_CATEGORIES,
  beamDisplayName,
  componentDisplayName,
  type Beam,
  type BlockSymbol,
  type BuilderComponent,
  type ComponentType,
  type Frame,
  type Group,
} from "./types.ts";

export type EntryKind = "part" | "add" | "beam" | "frame" | "group" | "command" | "show";

export type Command =
  | "draw-beam"
  | "draw-frame"
  | "connect"
  | "group"
  | "parts-panel"
  | "fit"
  | "top"
  | "iso"
  | "undo"
  | "redo"
  | "json"
  | "png"
  | "share"
  | "download"
  | "example"
  | "clear"
  | "home"
  | "guide"
  | "keys"
  | "brief"
  | "day-night"
  | "reset-panels";

export type ShowToggle = "grid" | "labels" | "posts" | "monitors" | "distances" | "shadows" | "light-graphics";

/** What an entry does when it is picked. */
export type Go =
  | { kind: "select-part"; id: string }
  | { kind: "place"; type: ComponentType; symbol?: BlockSymbol }
  | { kind: "select-beam"; id: string }
  | { kind: "select-frame"; id: string }
  | { kind: "select-group"; id: string }
  | { kind: "command"; command: Command }
  | { kind: "show"; toggle: ShowToggle };

export type Entry = {
  id: string;
  title: string;
  kind: EntryKind;
  /** a line beside the title: where it is, or what it is */
  where: string;
  /** names it is also known by, misspellings included */
  words: string[];
  go: Go;
  /** greyed out, with `where` saying why */
  disabled?: boolean;
};

/** The table as the search box sees it. */
export type SpotlightState = {
  components: BuilderComponent[];
  beams: Beam[];
  frames: Frame[];
  groups: Group[];
  show: Record<ShowToggle, boolean>;
  canUndo: boolean;
  canRedo: boolean;
  /** whether keys are worth naming (useKeyHints): without them there is no cheat sheet to open */
  keyHints: boolean;
  layout: ControlsLayout;
};

const COMMANDS: { command: Command; title: string; where: string; words: string[]; needsTwoParts?: boolean }[] = [
  { command: "parts-panel", title: "Open the parts panel", where: "Add", words: ["add a part", "new part", "library", "catalogue", "catalog"] },
  { command: "draw-beam", title: "Draw a beam", where: "Add", words: ["new beam", "light path", "route", "ray"], needsTwoParts: true },
  { command: "draw-frame", title: "Draw a frame", where: "Add", words: ["new frame", "box", "area", "enclosure", "outline"] },
  { command: "connect", title: "Connect with a cable", where: "Add", words: ["cable", "fibre", "fiber", "wire", "connection", "coax"], needsTwoParts: true },
  { command: "group", title: "Group parts", where: "Groups", words: ["new group", "group selection", "bundle"], needsTwoParts: true },
  { command: "fit", title: "Fit the setup in view", where: "Camera", words: ["zoom to fit", "fit", "frame all", "centre", "center", "recentre", "reset view"] },
  { command: "top", title: "Top view", where: "Camera", words: ["plan view", "from above", "2d", "bird's eye"] },
  { command: "iso", title: "Isometric view", where: "Camera", words: ["3d", "perspective", "angled view", "iso"] },
  { command: "undo", title: "Undo", where: "⌘Z", words: ["go back", "revert"] },
  { command: "redo", title: "Redo", where: "⇧⌘Z", words: ["again"] },
  { command: "json", title: "Setup as JSON", where: "File", words: ["save", "load", "open", "import", "edit json", "setup file", "json"] },
  { command: "png", title: "Export the view as PNG", where: "File", words: ["picture", "image", "screenshot", "export", "png"] },
  { command: "share", title: "Copy a share link", where: "Share", words: ["link", "url", "send", "share"] },
  { command: "download", title: "Download the setup file", where: "Share", words: ["save", "export setup", "json file", "download"] },
  { command: "example", title: "Load the example", where: "File", words: ["demo", "sample setup", "reset"] },
  { command: "clear", title: "Clear the table", where: "File", words: ["empty", "delete all", "new", "start over", "wipe"] },
  { command: "home", title: "Back to the QUOP site", where: "File", words: ["home", "quit", "exit", "leave"] },
  { command: "guide", title: "Guide: tag every control", where: "Help", words: ["help", "tutorial", "tour", "what does this do", "coach"] },
  { command: "keys", title: "Keyboard shortcuts", where: "Help", words: ["keys", "cheat sheet", "shortcuts", "hotkeys", "keybindings"] },
  { command: "brief", title: "AI brief", where: "Help", words: ["prompt", "assistant", "chatgpt", "claude", "llm", "markdown"] },
  { command: "day-night", title: "Day / night", where: "Theme", words: ["dark mode", "light mode", "theme", "night mode"] },
  { command: "reset-panels", title: "Reset panels", where: "⌥0", words: ["panel layout", "move panels back", "windows"] },
];

const SHOWS: { toggle: ShowToggle; title: string; words: string[] }[] = [
  { toggle: "grid", title: "Grid holes", words: ["grid", "breadboard", "holes", "snap grid"] },
  { toggle: "labels", title: "Labels", words: ["names", "tags", "text"] },
  { toggle: "posts", title: "Posts", words: ["post", "mounts", "pedestal", "stands"] },
  { toggle: "monitors", title: "Monitors", words: ["monitor", "screen", "card", "profiler", "readout"] },
  { toggle: "distances", title: "Distances between Components", words: ["distances", "ruler", "measure", "spacing", "dimensions"] },
  { toggle: "shadows", title: "Shadows", words: ["shadow", "lighting"] },
  { toggle: "light-graphics", title: "Light graphics", words: ["performance", "fast", "slow", "quality", "lag"] },
];

const typeWords = (type: ComponentType) => {
  const spec = COMPONENT_SPECS[type];
  return [spec.tag, ...(spec.aliases ?? [])];
};

const categoryOf = (type: ComponentType) => PART_CATEGORIES.find((c) => c.types.includes(type))?.name ?? "Parts";

/** Every entry for this table: its parts, beams, frames and groups first, then the kinds of part to add, then the commands. */
export function spotlightEntries(state: SpotlightState): Entry[] {
  const out: Entry[] = [];
  const twoParts = state.components.length >= 2;

  for (const component of state.components) {
    const spec = COMPONENT_SPECS[component.type];
    const symbolLabel = component.symbol ? BLOCK_SYMBOL_LABELS[component.symbol] : null;
    const kind = symbolLabel ?? spec.label;
    const name = componentDisplayName(component);
    out.push({
      id: `part:${component.id}`,
      title: name,
      kind: "part",
      where: name === kind ? "On the table" : kind,
      words: [kind, ...typeWords(component.type), ...(component.symbol ? [component.symbol] : [])],
      go: { kind: "select-part", id: component.id },
    });
  }
  for (const beam of state.beams)
    out.push({ id: `beam:${beam.id}`, title: beamDisplayName(beam), kind: "beam", where: "Beams", words: ["beam", "light"], go: { kind: "select-beam", id: beam.id } });
  for (const frame of state.frames)
    out.push({ id: `frame:${frame.id}`, title: frame.label?.trim() || "Frame", kind: "frame", where: "Frames", words: ["frame", "box"], go: { kind: "select-frame", id: frame.id } });
  for (const group of state.groups)
    out.push({ id: `group:${group.id}`, title: group.name, kind: "group", where: "Groups", words: ["group"], go: { kind: "select-group", id: group.id } });

  for (const category of PART_CATEGORIES)
    for (const type of category.types) {
      if (type === "block") continue;
      const spec = COMPONENT_SPECS[type];
      out.push({ id: `add:${type}`, title: `Add ${spec.label}`, kind: "add", where: category.name, words: [spec.label, ...typeWords(type)], go: { kind: "place", type } });
    }
  out.push({ id: "add:block", title: `Add ${COMPONENT_SPECS.block.label}`, kind: "add", where: categoryOf("block"), words: [COMPONENT_SPECS.block.label, ...typeWords("block")], go: { kind: "place", type: "block" } });
  for (const symbol of BLOCK_SYMBOLS)
    out.push({ id: `add:block:${symbol}`, title: `Add ${BLOCK_SYMBOL_LABELS[symbol]}`, kind: "add", where: "Electronics", words: [BLOCK_SYMBOL_LABELS[symbol], symbol, "electronics"], go: { kind: "place", type: "block", symbol } });

  for (const { command, title, where, words, needsTwoParts } of COMMANDS) {
    if (command === "keys" && !state.keyHints) continue;
    // a tablet's parts are always open, and no panel moves on a touch screen
    if (command === "parts-panel" && state.layout === "tablet") continue;
    if (command === "reset-panels" && state.layout !== "computer") continue;
    const off = (needsTwoParts && !twoParts) || (command === "undo" && !state.canUndo) || (command === "redo" && !state.canRedo);
    out.push({
      id: `command:${command}`,
      title,
      kind: "command",
      where: off ? (needsTwoParts ? "Needs two parts" : "Nothing to do") : where,
      words,
      go: { kind: "command", command },
      disabled: off || undefined,
    });
  }
  for (const { toggle, title, words } of SHOWS)
    out.push({ id: `show:${toggle}`, title: `${state.show[toggle] ? "Hide" : "Show"} ${title.toLowerCase()}`, kind: "show", where: state.show[toggle] ? "On" : "Off", words: [title, ...words], go: { kind: "show", toggle } });
  return out;
}

/** Lower case, no accents, λ by name, single spaces. */
export function normalise(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/λ/g, "lambda")
    .replace(/[^a-z0-9/ ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Whether `a` is `b` with at most one letter changed, added, dropped or two swapped. */
function nearly(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  if (a.length === b.length) {
    const diff = [...a].flatMap((c, i) => (c === b[i] ? [] : [i]));
    return diff.length <= 1 || (diff.length === 2 && diff[1] === diff[0] + 1 && a[diff[0]] === b[diff[1]] && a[diff[1]] === b[diff[0]]);
  }
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  for (let i = 0; i < l.length; i += 1) if (l.slice(0, i) + l.slice(i + 1) === s) return true;
  return false;
}

/** How well `query` names `entry`: 0 not at all; more is better. A synonym counts for less than the title. */
export function score(entry: Entry, query: string): number {
  const q = normalise(query);
  if (!q) return 0;
  const names = [entry.title, ...entry.words].map(normalise);
  let best = 0;
  for (const [i, name] of names.entries()) {
    const weight = i === 0 ? 1 : 0.8;
    if (name === q) best = Math.max(best, 100 * weight);
    else if (name.startsWith(q)) best = Math.max(best, 80 * weight);
    else if (name.split(" ").some((w) => w.startsWith(q))) best = Math.max(best, 60 * weight);
    else if (name.includes(q)) best = Math.max(best, 40 * weight);
    else if (q.length >= 4 && name.split(" ").some((w) => w.length >= 4 && nearly(w, q))) best = Math.max(best, 30 * weight);
  }
  if (!best && q.includes(" ")) {
    const all = names.join(" ");
    if (q.split(" ").every((w) => all.includes(w))) best = 20;
  }
  // "Add Mirror" and the mirror on the table both answer "mirror": the one on the table comes first
  if (best && entry.kind !== "add" && entry.kind !== "command" && entry.kind !== "show") best += 5;
  if (entry.disabled) best -= 10;
  return Math.max(best, 0);
}

/** The entries `query` names, best first, at most `limit`. An empty query lists nothing. */
export function search(entries: readonly Entry[], query: string, limit = 12): Entry[] {
  return entries
    .map((e, i) => ({ e, s: score(e, query), i }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .slice(0, limit)
    .map((x) => x.e);
}
