"use client";

/** A part's on/off switch: beside its name, which the switch's own label repeats for a screen reader. */
export function OnOffSwitch({ name, on, onToggle }: { name: string; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${name} on`}
      title={on ? `Switch ${name} off` : `Switch ${name} on`}
      className="builderSwitch"
      onClick={onToggle}
    ><span /></button>
  );
}
