// Keyboard shortcuts that are a table, not an if-chain: a scheme is a list of
// bindings from a key or a short sequence of keys to an action name, and the
// matcher says whether a key press finished one, is partway through one, or is
// not in the scheme. Pure, so a scheme is tested without a browser. The
// builder runs the action; this file knows nothing of the table.
//
// ⌘C, ⌘X and ⌘V are not here: they are the browser's copy, cut and paste
// events, which also answer to the Edit menu and need no clipboard permission.

export type Action = "copy" | "paste" | "cut" | "delete" | "undo" | "redo";

/** One key as written in a binding: "p", or "ctrl+r"; a sequence is keys joined by a space: "y y". */
export type Binding = { keys: string; action: Action };

/** Vim's normal mode, the part that fits a table of parts: yank, put, delete, undo. */
export const VIM_BINDINGS: Binding[] = [
  { keys: "y y", action: "copy" },
  { keys: "p", action: "paste" },
  { keys: "d d", action: "cut" },
  { keys: "x", action: "delete" },
  { keys: "u", action: "undo" },
  { keys: "ctrl+r", action: "redo" },
];

/** Vim's motions as the arrow keys that already nudge a selection. */
export const VIM_ARROWS: Record<string, string> = { h: "ArrowLeft", j: "ArrowDown", k: "ArrowUp", l: "ArrowRight" };

/** How long a half-typed sequence waits for its next key, ms. Vim's own timeoutlen is 1000. */
export const SEQUENCE_TIMEOUT_MS = 1000;

type Press = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/** A key press as a binding writes it: "p", "ctrl+r"; Shift is part of the letter's case, so "P" is "P". */
export function keyName(press: Press): string {
  const mods = [press.ctrlKey && "ctrl", press.metaKey && "meta", press.altKey && "alt"].filter(Boolean);
  return [...mods, press.key].join("+");
}

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);

export type Match = { kind: "action"; action: Action } | { kind: "pending" } | { kind: "none" };

/**
 * A matcher for one scheme. It remembers the keys of a sequence so far; a key
 * that continues no binding drops them and is tried again as a first key.
 */
export function createMatcher(bindings: Binding[], now: () => number = Date.now) {
  const table = bindings.map(({ keys, action }) => ({ keys: keys.split(" "), action }));
  let typed: string[] = [];
  let last = 0;

  const look = (keys: string[]): Match | null => {
    const whole = table.find((binding) => binding.keys.join(" ") === keys.join(" "));
    if (whole) return { kind: "action", action: whole.action };
    const longer = table.some((binding) => binding.keys.length > keys.length && keys.every((key, i) => binding.keys[i] === key));
    return longer ? { kind: "pending" } : null;
  };

  return {
    press(press: Press): Match {
      // Shift or Ctrl going down is not a key of the sequence
      if (MODIFIER_KEYS.has(press.key)) return typed.length ? { kind: "pending" } : { kind: "none" };
      if (now() - last > SEQUENCE_TIMEOUT_MS) typed = [];
      last = now();
      const key = keyName(press);
      const found = look([...typed, key]) ?? (typed.length ? look([key]) : null);
      if (!found || found.kind === "action") {
        typed = [];
        return found ?? { kind: "none" };
      }
      typed = typed.length && look([...typed, key]) ? [...typed, key] : [key];
      return found;
    },
    reset() {
      typed = [];
    },
  };
}
