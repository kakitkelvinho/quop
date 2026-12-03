"use client";

import type { ReactNode } from "react";

import { Tex, type Oscillator } from "./parts";
import { Pressable, type Press } from "./press";
import { gamma, omega0, qualityFactor } from "./physics";

/** The quantity whose meaning is being shown on the plots. */
export type Highlight = "omega0" | "gamma" | "Q" | "Omega" | null;

const two = (v: number) => v.toFixed(2);

type RowProps = {
  id: Exclude<Highlight, null>;
  on: boolean;
  setHover: (h: Highlight) => void;
  tex: string;
  value: string;
  name: string;
  children: ReactNode;
  press?: ReactNode;
};

function Row({ id, on, setHover, tex, value, name, children, press }: RowProps) {
  const enter = () => on && setHover(id);
  return (
    <div
      className={`hoConst ${on ? "" : "hoConst--off"}`}
      onPointerEnter={enter}
      onPointerLeave={() => setHover(null)}
      onFocus={enter}
      onBlur={() => setHover(null)}
    >
      <div className="hoConst__symbol">
        {press ?? (
          <span className="hoConst__static">
            <Tex source={tex} /> <span className="hoEq__value">= {value}</span>
          </span>
        )}
      </div>
      <p>
        <strong>{name}.</strong> {children}
      </p>
    </div>
  );
}

export function Constants({ osc, press, setHover }: { osc: Oscillator; press: Press; setHover: (h: Highlight) => void }) {
  const p = osc.params;
  const { spring, damping, drive } = osc.terms;
  const shared = { open: press.open, setOpen: press.setOpen, osc, className: "hoTerm--derived" };
  return (
    <section className="hoConsts" aria-label="Quantities">
      <Row
        id="omega0"
        on={spring}
        setHover={setHover}
        tex=""
        value=""
        name="Resonance frequency"
        press={
          <Pressable id="c-omega0" knobs={["omega0"]} on={spring} {...shared}>
            <Tex source={String.raw`\omega_0=\sqrt{k/m}`} /> <span className="hoEq__value">= {two(omega0(p))}</span>
          </Pressable>
        }
      >
        How fast it swings if left alone. The response peaks here.
      </Row>
      <Row
        id="gamma"
        on={damping}
        setHover={setHover}
        tex=""
        value=""
        name="Damping"
        press={
          <Pressable id="c-gamma" knobs={["gamma"]} on={damping} {...shared}>
            <Tex source={String.raw`\gamma=b/2m`} /> <span className="hoEq__value">= {two(gamma(p))}</span>
          </Pressable>
        }
      >
        How fast the swings die away, as <Tex source={String.raw`e^{-\gamma t}`} />. Also the half-width of the peak.
      </Row>
      <Row
        id="Q"
        on={spring && damping}
        setHover={setHover}
        tex={String.raw`Q=\omega_0/2\gamma`}
        value={spring && damping ? qualityFactor(p).toFixed(1) : spring ? "∞" : "–"}
        name="Quality factor"
      >
        <Tex source={String.raw`\omega_0`} /> over the peak&rsquo;s full width <Tex source={String.raw`2\gamma`} />. High Q: sharp peak, long ring.
      </Row>
      <Row
        id="Omega"
        on={drive}
        setHover={setHover}
        tex=""
        value=""
        name="Drive frequency"
        press={
          <Pressable id="c-Omega" knobs={["driveOmega"]} on={drive} {...shared}>
            <Tex source={String.raw`\Omega`} /> <span className="hoEq__value">= {two(p.driveOmega)}</span>
          </Pressable>
        }
      >
        How fast the force pushes: the orange dot. Drag across a plot to move it.
      </Row>
      <p className="hoEq__hint hoConsts__hint">Hover a quantity to see it on the plots below.</p>
    </section>
  );
}
