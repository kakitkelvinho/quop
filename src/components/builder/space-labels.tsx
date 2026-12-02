"use client";

import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Group, Vector3 } from "three";
import { layoutLabels, type LabelAnchor, type LabelRect } from "./label-layout";

type Entry = {
  group: Group;
  label: HTMLSpanElement;
  line: SVGPolylineElement;
  radiusMm: number;
  heightMm: number;
  topMm: number;
  priority: boolean;
};
const Labels = createContext<Map<string, Entry> | null>(null);

export function SpaceLabels({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const [entries] = useState(() => new Map<string, Entry>());
  const last = useRef("");
  const point = useRef(new Vector3());
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    const workspace = gl.domElement.closest(".builderWorkspace");
    if (!workspace || !enabled) return;
    const observer = new MutationObserver((changes) => {
      if (changes.some((change) => change.target instanceof Element && !change.target.closest(".builderCanvasHost"))) invalidate();
    });
    observer.observe(workspace, { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "class"] });
    return () => observer.disconnect();
  }, [gl, invalidate, enabled]);
  useFrame(({ camera, size }) => {
    if (!entries.size) { last.current = ""; return; }
    const anchors: LabelAnchor[] = [];
    for (const [id, entry] of entries) {
      entry.group.updateWorldMatrix(true, false);
      const project = (x: number, y: number, z: number) => {
        point.current.set(x, y, z).applyMatrix4(entry.group.matrixWorld).project(camera);
        return { x: (point.current.x + 1) * size.width / 2, y: (1 - point.current.y) * size.height / 2 };
      };
      const anchor = project(0, 0, 0);
      const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((z) => [-entry.heightMm, entry.topMm].map((y) => project(x * entry.radiusMm, y, z * entry.radiusMm))));
      const left = Math.min(...corners.map((p) => p.x));
      const top = Math.min(...corners.map((p) => p.y));
      // Unclipped text keeps edge truncation from shrinking later layouts.
      const style = getComputedStyle(entry.label);
      const paddingAndBorder = [style.paddingLeft, style.paddingRight, style.borderLeftWidth, style.borderRightWidth].reduce((sum, value) => sum + parseFloat(value), 0);
      const width = Math.ceil(entry.label.firstElementChild!.getBoundingClientRect().width + paddingAndBorder);
      anchors.push({ id, ...anchor, width, height: entry.label.offsetHeight, priority: entry.priority,
        obstacle: { x: left, y: top, width: Math.max(...corners.map((p) => p.x)) - left, height: Math.max(...corners.map((p) => p.y)) - top } });
    }
    const canvasRect = gl.domElement.getBoundingClientRect();
    const reserved: LabelRect[] = [];
    const workspace = gl.domElement.closest(".builderWorkspace");
    for (const element of workspace?.querySelectorAll<HTMLElement>(".builderIsland, .builderParts, .builderBrief, .builderStatusBar, .builderWhatsNew, .builderLabel:not(.is-callout)") ?? []) {
      const rect = element.getBoundingClientRect();
      if (rect.width && rect.height) reserved.push({ x: rect.left - canvasRect.left, y: rect.top - canvasRect.top, width: rect.width, height: rect.height });
    }
    const signature = JSON.stringify([size.width, size.height, anchors, reserved]);
    if (signature === last.current) return;
    last.current = signature;
    const visible = anchors.filter((anchor) => anchor.x >= 0 && anchor.x <= size.width && anchor.y >= 0 && anchor.y <= size.height);
    const placements = new Map(layoutLabels(visible, size, reserved).map((placement) => [placement.id, placement]));
    for (const anchor of anchors) {
      const entry = entries.get(anchor.id)!;
      const placement = placements.get(anchor.id);
      entry.label.parentElement!.style.visibility = placement && placement.width >= 20 ? "visible" : "hidden";
      if (!placement) continue;
      entry.label.style.maxWidth = `${placement.width}px`;
      entry.label.style.transform = `translate(${placement.x - anchor.x}px, ${placement.y - anchor.y}px)`;
      const dx = placement.lineX - anchor.x;
      const dy = placement.lineY - anchor.y;
      entry.line.setAttribute("points", `0,0 ${dx / 2},0 ${dx / 2},${dy} ${dx},${dy}`);
    }
  });
  return <Labels.Provider value={entries}>{children}</Labels.Provider>;
}

export function SpaceLabel({ id, heightMm, topMm, radiusMm, selected, hovered, faded, children }: {
  id: string; heightMm: number; topMm: number; radiusMm: number;
  selected: boolean; hovered: boolean; faded: boolean; children: ReactNode;
}) {
  const entries = useContext(Labels);
  const group = useRef<Group>(null);
  const [label, setLabel] = useState<HTMLSpanElement | null>(null);
  const line = useRef<SVGPolylineElement>(null);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    if (!entries || !group.current || !label || !line.current) return;
    entries.set(id, { group: group.current, label, line: line.current, radiusMm, heightMm, topMm, priority: selected || hovered });
    const observer = new ResizeObserver(() => invalidate());
    observer.observe(label);
    invalidate();
    return () => { observer.disconnect(); entries.delete(id); invalidate(); };
  }, [entries, id, radiusMm, heightMm, topMm, selected, hovered, invalidate, label]);
  return (
    <group ref={group} position={[0, heightMm, 0]}>
      <Html zIndexRange={selected || hovered ? [1, 1] : [0, 0]} className="builderHtmlLayer">
        <div className={`builderCallout${selected ? " is-selected" : ""}${hovered ? " is-hovered" : ""}${faded ? " is-faded" : ""}`}>
          <svg className="builderCallout__line" width="1" height="1" aria-hidden="true"><polyline ref={line} points="0,0 0,0" fill="none" /></svg>
          <span ref={setLabel} className={`builderLabel is-callout${selected ? " is-selected" : ""}${faded ? " is-faded" : ""}`}><span>{children}</span></span>
        </div>
      </Html>
    </group>
  );
}
