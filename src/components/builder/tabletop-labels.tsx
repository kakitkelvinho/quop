"use client";

import { Html } from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Group, Plane, Raycaster, Vector2, Vector3, type Mesh } from "three";
import { labelRings, layoutLabels, type LabelAnchor, type LabelRect, type LabelSegment, type LabelStyle } from "./label-layout";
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
type LabelRegistry = {
  entries: Map<string, Entry>;
  offsets: Map<string, { xMm: number; zMm: number }>;
  /** polylines in world mm that automatic labels keep off: drawn and traced Beams, fibres and cables */
  paths: Map<string, readonly Vector3[]>;
  markChanged: () => void;
};
const Labels = createContext<LabelRegistry | null>(null);

export function TabletopLabels({ children }: { children: ReactNode }) {
  const revision = useRef(0);
  const [registry] = useState<LabelRegistry>(() => ({ entries: new Map(), offsets: new Map(), paths: new Map(), markChanged: () => { revision.current++; } }));
  const { entries, offsets, paths } = registry;
  const last = useRef("");
  const circles = useRef({ signature: "", points: new Map<string, ReturnType<typeof labelRings>>() });
  const point = useRef(new Vector3());
  const gl = useThree((state) => state.gl);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    const workspace = gl.domElement.closest(".builderWorkspace");
    if (!workspace) return;
    const observer = new MutationObserver((changes) => {
      if (changes.some((change) => change.target instanceof Element &&
        (!change.target.closest(".builderCanvasHost") || change.target.matches(".builderCanvasHost")))) {
        registry.markChanged();
        invalidate();
      }
    });
    observer.observe(workspace, { subtree: true, childList: true, attributes: true, attributeFilter: ["style", "class"] });
    return () => observer.disconnect();
  }, [gl, invalidate, registry]);
  useFrame(({ camera, size }) => {
    if (!entries.size) { last.current = ""; return; }
    const project = (x: number, y: number, z: number) => {
      point.current.set(x, y, z).project(camera);
      return { x: (point.current.x + 1) * size.width / 2, y: (1 - point.current.y) * size.height / 2 };
    };
    const feet = [...entries].map(([id, entry]) => {
      entry.group.updateWorldMatrix(true, false);
      point.current.setFromMatrixPosition(entry.group.matrixWorld);
      return { id, xMm: point.current.x, yMm: point.current.y, zMm: point.current.z, radiusMm: entry.radiusMm };
    }).sort((a, b) => a.id.localeCompare(b.id));
    const signature = JSON.stringify([revision.current, size.width, size.height,
      camera.matrixWorld.elements, camera.projectionMatrix.elements,
      feet.map((foot) => [foot, entries.get(foot.id)!.group.matrixWorld.elements]), [...offsets]]);
    if (signature === last.current) return;
    last.current = signature;
    const circleSignature = JSON.stringify(feet);
    if (circles.current.signature !== circleSignature) {
      circles.current = { signature: circleSignature, points: new Map(feet.map((foot) => [foot.id, labelRings(foot, feet.filter((other) => other.id !== foot.id))])) };
    }
    const anchors: LabelAnchor[] = [];
    for (const foot of feet) {
      const entry = entries.get(foot.id)!;
      entry.group.parent!.updateWorldMatrix(true, true);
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
      // The text box, not the plate, whose width the layout sets: wrapped text is at most its max-width.
      const width = Math.ceil(entry.label.firstElementChild!.getBoundingClientRect().width + padding);
      const offset = offsets.get(foot.id);
      anchors.push({
        id: foot.id, foot: project(foot.xMm, foot.yMm, foot.zMm), width,
        height: Math.ceil(entry.label.getBoundingClientRect().height), arrowPx: Math.max(7, parseFloat(style.fontSize) * 0.85),
        manual: offset ? project(foot.xMm + offset.xMm, foot.yMm, foot.zMm + offset.zMm) : undefined,
        priority: entry.priority, style: entry.style, obstacles,
        candidates: circles.current.points.get(foot.id)!.map((candidate) => ({ ...project(candidate.xMm, foot.yMm, candidate.zMm), clearanceMm: candidate.clearanceMm, ringMm: candidate.ringMm })),
      });
    }
    const canvasRect = gl.domElement.getBoundingClientRect();
    const reserved: LabelRect[] = [];
    const workspace = gl.domElement.closest(".builderWorkspace");
    for (const element of workspace?.querySelectorAll<HTMLElement>(".builderIsland, .builderShowStatus, .builderParts, .builderBrief, .builderStatusBar, .builderWhatsNew, .builderLabel:not(.is-callout)") ?? []) {
      const rect = element.getBoundingClientRect();
      if (rect.width && rect.height) reserved.push({ x: rect.left - canvasRect.left, y: rect.top - canvasRect.top, width: rect.width, height: rect.height });
    }
    const beams: LabelSegment[] = [];
    for (const line of paths.values()) {
      let from = project(line[0].x, line[0].y, line[0].z);
      for (const next of line.slice(1)) {
        const to = project(next.x, next.y, next.z);
        beams.push({ from, to });
        from = to;
      }
    }
    const placements = new Map(layoutLabels(anchors, size, reserved, beams).map((placement) => [placement.id, placement]));
    for (const anchor of anchors) {
      const entry = entries.get(anchor.id)!;
      const placement = placements.get(anchor.id);
      entry.label.parentElement!.style.visibility = placement ? "visible" : "hidden";
      if (!placement) continue;
      const transform = `translate(${placement.x - anchor.foot.x}px, ${placement.y - anchor.foot.y}px)`;
      entry.label.dataset.placement = anchor.manual ? "manual" : "auto";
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
      entry.shape.querySelector(".builderCallout__leader")?.setAttribute("d", placement.leaderPath ?? "");
    }
  });
  return <Labels.Provider value={registry}>{children}</Labels.Provider>;
}

/** Keeps automatic labels off a Beam or cable; `points` in world mm, or null while it should not count. */
export function useLabelObstaclePath(points: readonly Vector3[] | null) {
  const registry = useContext(Labels);
  const key = useId();
  const invalidate = useThree((state) => state.invalidate);
  // Callers rebuild their point arrays every render; only a moved path should re-run the layout.
  const signature = points && points.length >= 2 ? points.map((point) => `${point.x},${point.y},${point.z}`).join(";") : "";
  useLayoutEffect(() => {
    if (!registry || !signature) return;
    registry.paths.set(key, signature.split(";").map((point) => {
      const [x, y, z] = point.split(",").map(Number);
      return new Vector3(x, y, z);
    }));
    registry.markChanged();
    invalidate();
    return () => { registry.paths.delete(key); registry.markChanged(); invalidate(); };
  }, [registry, key, signature, invalidate]);
}

export function TabletopLabel({ id, style, geometryToken, selected, hovered, faded, children }: {
  id: string; style: LabelStyle; geometryToken: string; selected: boolean; hovered: boolean; faded: boolean; children: ReactNode;
}) {
  const registry = useContext(Labels);
  const entries = registry?.entries;
  const group = useRef<Group>(null);
  const [label, setLabel] = useState<HTMLSpanElement | null>(null);
  const shape = useRef<SVGSVGElement>(null);
  const path = useRef<SVGPathElement>(null);
  const gradientId = useId();
  const invalidate = useThree((state) => state.invalidate);
  const get = useThree((state) => state.get);
  const drag = useRef<{ pointerId: number; xPx: number; yPx: number; leftPx: number; topPx: number; controls: { enabled: boolean } | null; controlsEnabled: boolean; previous: { xMm: number; zMm: number } | undefined } | null>(null);
  const moveLabel = (leftPx: number, topPx: number) => {
    if (!registry || !group.current) return;
    const { gl, camera } = get();
    const rect = gl.domElement.getBoundingClientRect();
    const foot = group.current.getWorldPosition(new Vector3());
    const raycaster = new Raycaster();
    raycaster.setFromCamera(new Vector2(leftPx / rect.width * 2 - 1, 1 - topPx / rect.height * 2), camera);
    const position = raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -foot.y), new Vector3());
    if (!position) return;
    registry.offsets.set(id, { xMm: position.x - foot.x, zMm: position.z - foot.z });
    invalidate();
  };
  const endDrag = (cancelled: boolean) => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    if (active.controls) active.controls.enabled = active.controlsEnabled;
    if (cancelled && registry) {
      if (active.previous) registry.offsets.set(id, active.previous);
      else registry.offsets.delete(id);
    }
    if (label?.hasPointerCapture(active.pointerId)) label.releasePointerCapture(active.pointerId);
    label?.removeAttribute("data-dragging");
    invalidate();
  };
  useLayoutEffect(() => () => {
    const active = drag.current;
    if (active?.controls) active.controls.enabled = active.controlsEnabled;
  }, []);
  const onPointerDown = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0 || !registry || drag.current) return;
    event.stopPropagation(); event.preventDefault();
    const { gl, controls } = get();
    const canvasRect = gl.domElement.getBoundingClientRect();
    const rect = event.currentTarget.getBoundingClientRect();
    const cameraControls = controls as { enabled: boolean } | null;
    drag.current = { pointerId: event.pointerId, xPx: event.clientX, yPx: event.clientY, leftPx: rect.left - canvasRect.left, topPx: rect.top - canvasRect.top,
      controls: cameraControls, controlsEnabled: cameraControls?.enabled ?? false, previous: registry.offsets.get(id) };
    if (cameraControls) cameraControls.enabled = false;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.dataset.dragging = "true";
    event.currentTarget.focus({ preventScroll: true });
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLSpanElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.stopPropagation(); event.preventDefault();
    moveLabel(active.leftPx + event.clientX - active.xPx, active.topPx + event.clientY - active.yPx);
  };
  const resetLabel = () => { registry?.offsets.delete(id); invalidate(); };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLSpanElement>) => {
    if (event.key === "Escape") { event.stopPropagation(); if (drag.current) endDrag(true); else resetLabel(); return; }
    const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = directions[event.key];
    if (!direction) return;
    event.stopPropagation(); event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const origin = get().gl.domElement.getBoundingClientRect();
    const stepPx = event.shiftKey ? 20 : 5;
    moveLabel(rect.left - origin.left + direction[0] * stepPx, rect.top - origin.top + direction[1] * stepPx);
  };
  useLayoutEffect(() => {
    if (!registry || !entries || !group.current || !label || !shape.current || !path.current) return;
    const foot = measureLabelFoot(group.current.parent!);
    group.current.position.set(foot.xMm, foot.yMm, foot.zMm);
    entries.set(id, { group: group.current, label, shape: shape.current, path: path.current, radiusMm: foot.radiusMm, meshes: foot.meshes, priority: false, style });
    registry.markChanged();
    const observer = new ResizeObserver(() => { registry.markChanged(); invalidate(); });
    observer.observe(label);
    observer.observe(label.firstElementChild!);
    invalidate();
    return () => { observer.disconnect(); entries.delete(id); registry.markChanged(); invalidate(); };
  }, [registry, entries, id, style, geometryToken, invalidate, label]);
  useLayoutEffect(() => {
    const entry = entries?.get(id);
    if (!entry || !registry) return;
    entry.priority = selected || hovered;
    registry.markChanged();
    invalidate();
  }, [registry, entries, id, selected, hovered, style, geometryToken, label, invalidate]);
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
            {style === "blueprint" ? null : <path className="builderCallout__leader" d="" fill="none" />}
          </svg>
          <span ref={setLabel} role="button" tabIndex={0} aria-label={`Move ${typeof children === "string" ? children : "Component"} label`}
            // the full name, as a long one is cut short after two lines
            title={`${typeof children === "string" ? `${children}\n` : ""}Drag to move · Double-click to reset · Arrow keys to nudge`}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove}
            onPointerUp={(event) => { event.stopPropagation(); endDrag(false); }}
            onPointerCancel={() => endDrag(true)} onLostPointerCapture={() => endDrag(true)}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => { event.stopPropagation(); resetLabel(); }} onKeyDown={onKeyDown}
            className={`builderLabel is-callout${selected ? " is-selected" : ""}${faded ? " is-faded" : ""}`}><span>{children}</span></span>
        </div>
      </Html>
    </group>
  );
}
