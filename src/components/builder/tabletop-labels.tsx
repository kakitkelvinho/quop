"use client";

import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Group, Vector3, type Mesh } from "three";
import { labelCircle, layoutLabels, type LabelAnchor, type LabelRect, type LabelStyle } from "./label-layout";
import { measureLabelFoot } from "./label-foot";

type Entry = {
  group: Group;
  label: HTMLSpanElement;
  shape: SVGSVGElement;
  path: SVGPathElement;
  radiusMm: number;
  meshes: Mesh[];
  priority: boolean;
  style: LabelStyle;
};
const Labels = createContext<Map<string, Entry> | null>(null);

export function TabletopLabels({ children }: { children: ReactNode }) {
  const [entries] = useState(() => new Map<string, Entry>());
  const last = useRef("");
  const circles = useRef({ signature: "", points: new Map<string, ReturnType<typeof labelCircle>>() });
  const point = useRef(new Vector3());
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    const workspace = gl.domElement.closest(".builderWorkspace");
    if (!workspace) return;
    const observer = new MutationObserver((changes) => {
      if (changes.some((change) => change.target instanceof Element && !change.target.closest(".builderCanvasHost"))) invalidate();
    });
    observer.observe(workspace, { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "class"] });
    return () => observer.disconnect();
  }, [gl, invalidate]);
  useFrame(({ camera, size }) => {
    if (!entries.size) { last.current = ""; return; }
    const project = (x: number, y: number, z: number) => {
      point.current.set(x, y, z).project(camera);
      return { x: (point.current.x + 1) * size.width / 2, y: (1 - point.current.y) * size.height / 2 };
    };
    const feet = [...entries].map(([id, entry]) => {
      entry.group.parent!.updateWorldMatrix(true, true);
      entry.group.getWorldPosition(point.current);
      return { id, xMm: point.current.x, yMm: point.current.y, zMm: point.current.z, radiusMm: entry.radiusMm };
    }).sort((a, b) => a.id.localeCompare(b.id));
    const circleSignature = JSON.stringify(feet);
    if (circles.current.signature !== circleSignature) {
      circles.current = { signature: circleSignature, points: new Map(feet.map((foot) => [foot.id, labelCircle(foot, feet.filter((other) => other.id !== foot.id))])) };
    }
    const anchors: LabelAnchor[] = [];
    for (const foot of feet) {
      const entry = entries.get(foot.id)!;
      const obstacles: LabelRect[] = [];
      for (const mesh of entry.meshes) {
        const box = mesh.geometry.boundingBox!;
        const corners = [box.min.x, box.max.x].flatMap((x) => [box.min.y, box.max.y].flatMap((y) => [box.min.z, box.max.z].map((z) => {
          point.current.set(x, y, z).applyMatrix4(mesh.matrixWorld).project(camera);
          return { x: (point.current.x + 1) * size.width / 2, y: (1 - point.current.y) * size.height / 2 };
        })));
        const left = Math.min(...corners.map((p) => p.x));
        const top = Math.min(...corners.map((p) => p.y));
        obstacles.push({ x: left, y: top, width: Math.max(...corners.map((p) => p.x)) - left, height: Math.max(...corners.map((p) => p.y)) - top });
      }
      const style = getComputedStyle(entry.label);
      const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      const width = Math.ceil(entry.label.firstElementChild!.getBoundingClientRect().width + padding);
      anchors.push({
        id: foot.id, foot: project(foot.xMm, foot.yMm, foot.zMm), width,
        height: Math.ceil(entry.label.getBoundingClientRect().height), arrowPx: Math.max(7, parseFloat(style.fontSize) * 0.85),
        priority: entry.priority, style: entry.style, obstacles,
        candidates: circles.current.points.get(foot.id)!.map((candidate) => ({ ...project(candidate.xMm, foot.yMm, candidate.zMm), clearanceMm: candidate.clearanceMm })),
      });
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
    const placements = new Map(layoutLabels(anchors, size, reserved).map((placement) => [placement.id, placement]));
    for (const anchor of anchors) {
      const entry = entries.get(anchor.id)!;
      const placement = placements.get(anchor.id);
      entry.label.parentElement!.style.visibility = placement ? "visible" : "hidden";
      if (!placement) continue;
      const transform = `translate(${placement.x - anchor.foot.x}px, ${placement.y - anchor.foot.y}px)`;
      entry.label.style.width = `${placement.width}px`;
      entry.label.style.transform = transform;
      entry.shape.style.transform = transform;
      entry.shape.setAttribute("width", String(placement.width));
      entry.shape.setAttribute("height", String(placement.height));
      entry.shape.dataset.corner = placement.corner;
      entry.shape.dataset.tipX = String(placement.tip.x);
      entry.shape.dataset.tipY = String(placement.tip.y);
      entry.label.parentElement!.dataset.corner = placement.corner;
      entry.path.setAttribute("d", placement.path);
      entry.shape.querySelector(".builderCallout__marker")?.setAttribute("d", placement.markerPath ?? "");
      entry.shape.querySelector(".builderCallout__arrow")?.setAttribute("d", placement.arrowPath ?? "");
    }
  });
  return <Labels.Provider value={entries}>{children}</Labels.Provider>;
}

export function TabletopLabel({ id, style, geometryToken, selected, hovered, faded, children }: {
  id: string; style: LabelStyle; geometryToken: string; selected: boolean; hovered: boolean; faded: boolean; children: ReactNode;
}) {
  const entries = useContext(Labels);
  const group = useRef<Group>(null);
  const [label, setLabel] = useState<HTMLSpanElement | null>(null);
  const shape = useRef<SVGSVGElement>(null);
  const path = useRef<SVGPathElement>(null);
  const gradientId = useId();
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    if (!entries || !group.current || !label || !shape.current || !path.current) return;
    const foot = measureLabelFoot(group.current.parent!);
    group.current.position.set(foot.xMm, foot.yMm, foot.zMm);
    entries.set(id, { group: group.current, label, shape: shape.current, path: path.current, radiusMm: foot.radiusMm, meshes: foot.meshes, priority: selected || hovered, style });
    const observer = new ResizeObserver(() => invalidate());
    observer.observe(label);
    invalidate();
    return () => { observer.disconnect(); entries.delete(id); invalidate(); };
  }, [entries, id, style, geometryToken, selected, hovered, invalidate, label]);
  return (
    <group ref={group}>
      <Html zIndexRange={selected || hovered ? [1, 1] : [0, 0]} className="builderHtmlLayer">
        <div data-style={style} className={`builderCallout${selected ? " is-selected" : ""}${hovered ? " is-hovered" : ""}${faded ? " is-faded" : ""}`}>
          <svg ref={shape} className="builderCallout__shape" width="1" height="1" aria-hidden="true">
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" style={{ stopColor: "var(--callout-start)" }} />
                <stop offset="0.55" style={{ stopColor: "var(--callout-mid)" }} />
                <stop offset="1" style={{ stopColor: "var(--callout-end)" }} />
              </linearGradient>
            </defs>
            <path ref={path} d="" fill={style === "space" ? `url(#${gradientId})` : style === "station" ? "var(--callout-start)" : "none"} />
            {style === "station" ? <>
              <path className="builderCallout__marker" d="" fill="none" />
              <path className="builderCallout__arrow" d="" fill="none" />
            </> : null}
          </svg>
          <span ref={setLabel} className={`builderLabel is-callout${selected ? " is-selected" : ""}${faded ? " is-faded" : ""}`}><span>{children}</span></span>
        </div>
      </Html>
    </group>
  );
}
