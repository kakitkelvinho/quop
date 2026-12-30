// Which set of keys the Tabletop answers to. Vim's keys are opt-in because they
// take over letters the default keys use (D duplicates; in Vim `dd` cuts).
// The status bar's Keys menu picks it and it is remembered; `?keys=vim` or
// `?keys=default` in the address picks it for that visit and is remembered too.

import type { IconName } from "@/components/builder/builder-icons";

export type KeyScheme = "default" | "vim";

// Vim has no icon, so the status bar spells it out: its keys do other things than a visitor expects.
export const KEY_SCHEME_OPTIONS: { value: KeyScheme; label: string; icon?: IconName }[] = [
  { value: "default", label: "Normal", icon: "keyboard" },
  { value: "vim", label: "Vim" },
];

const KEY_SCHEME_KEY = "quop:builder:key-scheme";

export function resolveKeyScheme(search: string, stored: string | null = null): KeyScheme {
  const requested = new URLSearchParams(search).get("keys");
  if (requested === "vim" || requested === "default") return requested;
  return stored === "vim" ? "vim" : "default";
}

export function readKeyScheme(): KeyScheme {
  if (typeof window === "undefined") return "default";
  try {
    const scheme = resolveKeyScheme(window.location.search, window.localStorage.getItem(KEY_SCHEME_KEY));
    // an explicit ?keys= sticks, so the link needn't be kept
    if (new URLSearchParams(window.location.search).has("keys")) window.localStorage.setItem(KEY_SCHEME_KEY, scheme);
    return scheme;
  } catch {
    return resolveKeyScheme(window.location.search);
  }
}

export function storeKeyScheme(scheme: KeyScheme): void {
  try { window.localStorage.setItem(KEY_SCHEME_KEY, scheme); } catch { /* storage can be unavailable */ }
}
