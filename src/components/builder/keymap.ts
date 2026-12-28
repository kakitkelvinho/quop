// Keyboard shortcuts that are a table, not an if-chain: a scheme is a list of
// bindings from a key or a short sequence of keys to an action name, and the
// matcher says whether a key press finished one, is partway through one, or is
// not in the scheme. Pure, so a scheme is tested without a browser. The
// builder runs the action; this file knows nothing of the table.
//
// ⌘C, ⌘X and ⌘V are not here: they are the browser's copy, cut and paste
// events, which also answer to the Edit menu and need no clipboard permission.

export type Direction = "left" | "down" | "up" | "right";

/** `nudge-*` moves the picked parts a grid step, `fine-*` a fine step. */
export type Action =
  | "copy"
  | "paste"
  | "cut"
  | "delete"
  | "undo"
  | "redo"
  | "select-all"
  | "fit"
  | `nudge-${Direction}`
  | `fine-${Direction}`;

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
  { keys: "V", action: "select-all" },
  { keys: "g g", action: "fit" },
  // down the screen is +z, as the arrow keys have it
  { keys: "h", action: "nudge-left" },
  { keys: "j", action: "nudge-down" },
  { keys: "k", action: "nudge-up" },
  { keys: "l", action: "nudge-right" },
  { keys: "H", action: "fine-left" },
  { keys: "J", action: "fine-down" },
  { keys: "K", action: "fine-up" },
  { keys: "L", action: "fine-right" },
];

/** The most a count may ask for: 3j is three steps, and a slip of the keys isn't a long way off the table. */
export const COUNT_MAX = 99;
/** How long a half-typed sequence waits for its next key, ms. Vim's own timeoutlen is 1000. */
export const SEQUENCE_TIMEOUT_MS = 1000;

type Press = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/** A key press as a binding writes it: "p", "ctrl+r"; Shift is part of the letter's case, so "P" is "P". */
export function keyName(press: Press): string {
  const mods = [press.ctrlKey && "ctrl", press.metaKey && "meta", press.altKey && "alt"].filter(Boolean);
  return [...mods, press.key].join("+");
}

const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);

/** `count` is the number typed before the key, 3 in 3j, and 1 when none was. */
export type Match = { kind: "action"; action: Action; count: number } | { kind: "pending" } | { kind: "none" };

/**
 * A matcher for one scheme. It remembers the keys of a sequence so far; a key
 * that continues no binding drops them and is tried again as a first key.
 */
export function createMatcher(bindings: Binding[]) {
  const table = bindings.map(({ keys, action }) => ({ keys: keys.split(" "), action }));
  let typed: string[] = [];
  let count = 0;
  let lastMs = 0;

  const look = (keys: string[]): Match | null => {
    const whole = table.find((binding) => binding.keys.join(" ") === keys.join(" "));
    if (whole) return { kind: "action", action: whole.action, count: 1 };
    const longer = table.some((binding) => binding.keys.length > keys.length && keys.every((key, i) => binding.keys[i] === key));
    return longer ? { kind: "pending" } : null;
  };

  return {
    press(press: Press & Pick<KeyboardEvent, "timeStamp">): Match {
      // Shift or Ctrl going down is not a key of the sequence
      if (MODIFIER_KEYS.has(press.key)) return typed.length ? { kind: "pending" } : { kind: "none" };
      // when the key went down, not when a busy page got round to it, or the 3 of a quick 3j is forgotten
      if (press.timeStamp - lastMs > SEQUENCE_TIMEOUT_MS) {
        typed = [];
        count = 0;
      }
      lastMs = press.timeStamp;
      const key = keyName(press);
      // a 0 only continues a count, as in Vim, where 0 alone is another motion
      if (typed.length === 0 && /^[0-9]$/.test(key) && (key !== "0" || count > 0)) {
        count = Math.min(count * 10 + Number(key), COUNT_MAX);
        return { kind: "pending" };
      }
      const found = look([...typed, key]) ?? (typed.length ? look([key]) : null);
      if (!found || found.kind === "action") {
        typed = [];
        const typedCount = count || 1;
        count = 0;
        return found?.kind === "action" ? { ...found, count: typedCount } : (found ?? { kind: "none" });
      }
      typed = typed.length && look([...typed, key]) ? [...typed, key] : [key];
      return found;
    },
    reset() {
      typed = [];
      count = 0;
    },
  };
}
