"use client";

import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { fromYawDeg } from "./quaternion";
import { newComponent, SCENE_VERSION, type BuilderSceneData } from "./types";
import { AOM_DEFLECTION_DEG, AOM_SPLIT_X_MM, AOM_SIDE_X_MM } from "./aom-assembly.prototype";

// Three assembly treatments on the real Tabletop route; this branch is a throwaway prototype.
const variants = ["A", "B", "C"] as const;
type Variant = typeof variants[number];
const names = { A: "Enclosed module", B: "Cutaway housing", C: "Open assembly" };
const Appearance = createContext<Variant>("C");
const subscribe = () => () => {};
export const useAomAppearance = () => useContext(Appearance);

export function isAomPrototype(): boolean {
  return typeof window !== "undefined" && process.env.NODE_ENV !== "production" && new URLSearchParams(window.location.search).get("aom") === "1";
}

export function aomPrototypeSetup(): BuilderSceneData {
  const single = newComponent("aom-single-pass", "single-pass", 0, -180, { label: "Single pass" });
  const double = newComponent("aom-double-pass", "double-pass", 0, 180, { label: "Double pass" });
  const singleLaser = newComponent("laser-source", "single-laser", -260, -180);
  const doubleLaser = newComponent("laser-source", "double-laser", -260, 180);
  const straight = newComponent("photodiode", "straight-output", 420, -180, { label: "Zero order" });
  const angled = newComponent("photodiode", "angled-output", 420, -180 + (420 - AOM_SPLIT_X_MM) * Math.tan(AOM_DEFLECTION_DEG * Math.PI / 180), { label: "First order" });
  angled.orientation = fromYawDeg(AOM_DEFLECTION_DEG);
  const side = newComponent("photodiode", "side-output", AOM_SIDE_X_MM, 460, { label: "Side output · rotated polarization" });
  side.orientation = fromYawDeg(90);
  return {
    version: SCENE_VERSION,
    components: [singleLaser, single, straight, angled, doubleLaser, double, side],
    beams: [
      { id: "straight", path: [singleLaser.id, single.id, straight.id], color: "#ff9d5c", label: "Single pass · straight" },
      { id: "angled", parentId: "straight", path: [singleLaser.id, single.id, angled.id], color: "#22b8cf", label: "Single pass · angled" },
      { id: "side", path: [doubleLaser.id, double.id, side.id], color: "#d946ef", label: "Double pass · side output" },
    ],
    connections: [], frames: [], groups: [],
  };
}

export function AomAppearancePrototype({ children }: { children: ReactNode }) {
  const router = useRouter();
  const enabled = useSyncExternalStore(subscribe, isAomPrototype, () => false);
  const [variant, setVariant] = useState<Variant>(() => {
    if (typeof window === "undefined") return "C";
    const requested = new URLSearchParams(window.location.search).get("variant");
    return variants.find(value => value === requested) ?? "C";
  });
  useEffect(() => {
    if (!enabled) return;
    const cycle = (step: number) => {
      const next = variants[(variants.indexOf(variant) + step + variants.length) % variants.length];
      setVariant(next);
      const url = new URL(window.location.href);
      url.searchParams.set("variant", next);
      router.replace(url.pathname + url.search + url.hash, { scroll: false });
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable=true]")) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault(); event.stopImmediatePropagation();
        cycle(event.key === "ArrowRight" ? 1 : -1);
      }
    };
    const onCycle = (event: Event) => cycle((event as CustomEvent<number>).detail);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("aom-prototype-cycle", onCycle);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("aom-prototype-cycle", onCycle);
    };
  }, [enabled, router, variant]);
  return <Appearance.Provider value={variant}>
    {children}
    {enabled && process.env.NODE_ENV !== "production" ? <aside aria-label="AOM appearance prototype" style={{ position: "fixed", bottom: 20, left: "50%", transform: "translateX(-50%)", zIndex: 100, background: "#17272d", color: "#e5f3ee", border: "1px solid #77b7aa", borderRadius: 30, padding: "10px 16px", display: "flex", alignItems: "center", gap: 16, boxShadow: "0 4px 22px #0008" }}>
      <button type="button" aria-label="Previous AOM appearance" onClick={() => window.dispatchEvent(new CustomEvent("aom-prototype-cycle", { detail: -1 }))}>←</button>
      <span><strong>AOM prototype · {variant}</strong> · {names[variant]}<small style={{ display: "block", opacity: .7 }}>Single: two outputs · Double: side output, rotated polarization · edits stay in memory</small></span>
      <button type="button" aria-label="Next AOM appearance" onClick={() => window.dispatchEvent(new CustomEvent("aom-prototype-cycle", { detail: 1 }))}>→</button>
    </aside> : null}
  </Appearance.Provider>;
}
