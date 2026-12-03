"use client";

import { Tex, type Oscillator } from "./parts";
import { Pressable, type Press } from "./press";

type SwitchProps = { label: string; color: string; checked: boolean; onChange: () => void };

function TermSwitch({ label, color, checked, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="hoSwitch"
      style={{ color: `var(${color})` }}
      onClick={onChange}
    >
      <span className="hoSwitch__track">
        <span className="hoSwitch__knob" />
      </span>
      {label}
    </button>
  );
}

export function Equation({ osc, press }: { osc: Oscillator; press: Press }) {
  const { spring, damping, drive } = osc.terms;
  const shared = { open: press.open, setOpen: press.setOpen, osc };
  return (
    <section className="hoEq" aria-label="Equation of motion">
      <div className="hoEq__switches" role="group" aria-label="Terms in the equation">
        <TermSwitch label="spring" color="--t-spring" checked={spring} onChange={() => osc.toggleTerm("spring")} />
        <TermSwitch label="damping" color="--t-damp" checked={damping} onChange={() => osc.toggleTerm("damping")} />
        <TermSwitch label="drive" color="--t-drive" checked={drive} onChange={() => osc.toggleTerm("drive")} />
      </div>

      <div className="hoEq__line">
        <Pressable id="mass" knobs={["mass"]} color="--t-mass" {...shared}>
          <Tex source={String.raw`m\ddot{x}`} />
        </Pressable>
        <span className={`hoEq__op ${damping ? "" : "hoEq__op--off"}`}>+</span>
        <Pressable id="damping" knobs={["damping"]} color="--t-damp" on={damping} {...shared}>
          <Tex source={String.raw`b\dot{x}`} />
        </Pressable>
        <span className={`hoEq__op ${spring ? "" : "hoEq__op--off"}`}>+</span>
        <Pressable id="stiffness" knobs={["stiffness"]} color="--t-spring" on={spring} {...shared}>
          <Tex source="kx" />
        </Pressable>
        <span className="hoEq__op">=</span>
        <Pressable id="drive" knobs={["drive", "driveOmega"]} color="--t-drive" on={drive} {...shared}>
          <Tex source={String.raw`F\cos\Omega t`} />
        </Pressable>
      </div>
      <p className="hoEq__hint">Press a term to change it. Switch the spring, damping and drive on and off.</p>
    </section>
  );
}
