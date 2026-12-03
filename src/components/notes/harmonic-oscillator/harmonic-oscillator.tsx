"use client";

import { Constants, type Highlight } from "./constants";
import { Equation } from "./equation";
import { Derivation } from "./derivation";
import { Playback, ResponsePlot, SpringView, useOscillator } from "./parts";
import { usePress } from "./press";
import { useState } from "react";

const OPEN_TO_HIGHLIGHT: Record<string, Highlight> = { "c-omega0": "omega0", "c-gamma": "gamma", "c-Omega": "Omega" };

export function HarmonicOscillator({ derivationHtml }: { derivationHtml: string }) {
  const osc = useOscillator();
  const press = usePress();
  const [hover, setHover] = useState<Highlight>(null);
  const highlight = hover ?? (press.open ? (OPEN_TO_HIGHLIGHT[press.open] ?? null) : null);
  return (
    <div className="ho">
      <h1>Harmonic oscillator</h1>
      <div className="ho__top">
        <Equation osc={osc} press={press} />
        <section className="ho__stage">
          <SpringView osc={osc} />
          <Playback osc={osc} />
        </section>
      </div>
      <Constants osc={osc} press={press} setHover={setHover} />
      <div className={`ho__plots ${osc.terms.drive ? "" : "ho__plots--off"}`}>
        <ResponsePlot kind="amplitude" osc={osc} highlight={highlight} />
        <ResponsePlot kind="phase" osc={osc} highlight={highlight} />
      </div>
      {osc.terms.drive ? null : <p className="hoEq__hint">No drive, no response: these plots show how the oscillator answers a drive.</p>}
      <Derivation html={derivationHtml} />
    </div>
  );
}
