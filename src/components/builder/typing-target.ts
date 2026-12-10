/** Whether a key press belongs to a text field, so the builder's own keys leave it alone. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  // a slider or colour picker has no text to edit, so builder keys still apply
  if (target instanceof HTMLInputElement && ["range", "color", "checkbox"].includes(target.type)) {
    return false;
  }
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}
