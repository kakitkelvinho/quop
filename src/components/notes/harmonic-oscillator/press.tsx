"use client";

import { useEffect, useState, type ReactNode } from "react";

import { parseNumberDraft } from "@/components/use-number-draft";

import { KNOBS, type KnobId } from "./knobs";
import { Tex, type Oscillator } from "./parts";
import { amplitude, gamma, omega0, phaseLag } from "./physics";

const two = (v: number) => v.toFixed(2);

function NumberField({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="hoPop__number"
      type="text"
      inputMode="decimal"
      value={draft ?? two(value)}
      aria-label="value"
      onChange={(e) => {
        setDraft(e.target.value);
        const n = parseNumberDraft(e.target.value);
        if (n !== null) onCommit(n);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

function popNote(id: KnobId, osc: Oscillator): ReactNode {
  const p = osc.params;
  const t = osc.terms;
  switch (id) {
    case "mass":
    case "stiffness":
      return (
        <>
          <Tex source={String.raw`\omega_0=\sqrt{k/m}`} /> = {two(omega0(p))}
          {t.damping ? <>, <Tex source={String.raw`\gamma=b/2m`} /> = {two(gamma(p))}</> : null}
        </>
      );
    case "damping":
      return (
        <>
          <Tex source={String.raw`\gamma=b/2m`} /> = {two(gamma(p))}; the amplitude dies away in 1/<Tex source={String.raw`\gamma`} /> = {two(1 / gamma(p))}
        </>
      );
    case "drive":
    case "driveOmega":
      return (
        <>
          steady <Tex source="A" /> = {two(amplitude(p, t, p.driveOmega))}, lag <Tex source={String.raw`\varphi`} /> = {Math.round((phaseLag(p, t, p.driveOmega) * 180) / Math.PI)}°
        </>
      );
    case "omega0":
      return <>changes <Tex source="k" /> and keeps <Tex source="m" />: <Tex source="k" /> = {two(p.stiffness)}</>;
    case "gamma":
      return (
        <>
          changes <Tex source="b" /> and keeps <Tex source="m" />: amplitude decay time 1/<Tex source={String.raw`\gamma`} /> = {two(1 / gamma(p))}; the energy decays twice as fast, in 1/2<Tex source={String.raw`\gamma`} /> = {two(1 / (2 * gamma(p)))}
        </>
      );
  }
}

export type PressProps = {
  id: string;
  knobs: KnobId[];
  color?: string;
  on?: boolean;
  open: string | null;
  setOpen: (id: string | null) => void;
  osc: Oscillator;
  children: ReactNode;
  className?: string;
};

export function Pressable({ id, knobs, color, on = true, open, setOpen, osc, children, className = "" }: PressProps) {
  const isOpen = open === id;
  return (
    <span className="hoPress" data-ho-pop>
      <button
        type="button"
        className={`hoTerm ${on ? "" : "hoTerm--off"} ${isOpen ? "hoTerm--open" : ""} ${className}`}
        style={color ? { color: `var(${color})` } : undefined}
        disabled={!on}
        aria-expanded={isOpen}
        onClick={() => setOpen(isOpen ? null : id)}
      >
        {children}
      </button>
      {isOpen ? (
        <div className="hoPop" role="dialog">
          {knobs.map((kid) => {
            const knob = KNOBS[kid];
            const value = knob.get(osc.params);
            const commit = (v: number) => osc.set(knob.set(osc.params, Math.max(knob.min, Math.min(knob.max, v))));
            return (
              <label className="hoPop__row" key={kid}>
                <span className="hoPop__name">
                  <Tex source={knob.tex} /> <small>{knob.name}</small>
                </span>
                <NumberField value={value} onCommit={commit} />
                <input
                  type="range"
                  min={knob.min}
                  max={knob.max}
                  step={knob.step}
                  value={Math.max(knob.min, Math.min(knob.max, value))}
                  onChange={(e) => commit(Number(e.target.value))}
                />
              </label>
            );
          })}
          <p className="hoPop__note">{popNote(knobs[0], osc)}</p>
        </div>
      ) : null}
    </span>
  );
}

/** Which term's popover is open; a press elsewhere or Esc closes it. */
export function usePress() {
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest("[data-ho-pop]")) setOpen(null);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  return { open, setOpen };
}

export type Press = ReturnType<typeof usePress>;
