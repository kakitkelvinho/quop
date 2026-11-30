// Which set of keys the Tabletop answers to. Vim's keys are opt-in because they
// take over letters the default keys use (D duplicates; in Vim `dd` cuts).
// `?keys=vim` turns it on and is remembered; `?keys=default` turns it off.

export type KeyScheme = "default" | "vim";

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
