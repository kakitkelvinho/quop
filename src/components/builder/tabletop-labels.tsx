"use client";

import { Html } from "@react-three/drei";
import { useFrame, useThree, type RootState } from "@react-three/fiber";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { Group, Plane, Raycaster, Vector2, Vector3, type Mesh } from "three";
import { pressSlopPx } from "./canvas-table";
import { PartPress } from "./part-press";
import { labelRings, layoutLabels, placeHeld, placeManual, spotOf, type LabelAnchor, type LabelPlacement, type LabelPoint, type LabelRect, type LabelSegment, type LabelSpot, type LabelStyle } from "./label-layout";
import { measureLabelFoot } from "./label-foot";
import type { SiteTheme } from "@/components/site-theme";

type Entry = {
  group: Group;
  label: HTMLSpanElement;
  shape: SVGSVGElement;
  path: SVGPathElement;
  radiusMm: number;
  meshes: Mesh[];
  priority: boolean;
  style: LabelStyle;
  /** The camera zoom its label was last drawn at. */
  drawnZoom?: number;
};
type HeldLabel = LabelSpot & { zoom: number; style: LabelStyle };
type Foot = { id: string; xMm: number; yMm: number; zMm: number; radiusMm: number };
type LabelRegistry = {
  entries: Map<string, Entry>;
  offsets: Map<string, { xMm: number; zMm: number }>;
  /** polylines in world mm that automatic labels keep off: drawn and traced Beams, fibres and cables */
  paths: Map<string, readonly Vector3[]>;
  markChanged: () => void;
  /** The default view draws every Theme's labels as callouts. */
  callouts: boolean;
};
const Labels = createContext<LabelRegistry | null>(null);

/** How long the view and the setup must be still before the labels are laid out again. */
const SETTLE_MS = 150;
/** A view gliding to a stop by less than this counts as still. */
const STILL_PX = 3;

const settlers = new WeakMap<HTMLCanvasElement, () => void>();
/** Lays the labels out now if a layout is due, so a PNG saved mid-move has the same labels as the view once still. */
export function settleLabels(canvas: HTMLCanvasElement) {
  settlers.get(canvas)?.();
}

const footOnScreen = ({ x, y }: LabelPoint, size: { width: number; height: number }) => x >= 0 && x <= size.width && y >= 0 && y <= size.height;

function drawLabel(entry: Entry, foot: LabelPoint, placement: LabelPlacement, manual: boolean) {
  const transform = `translate(${placement.x - foot.x}px, ${placement.y - foot.y}px)`;
  entry.label.parentElement!.style.visibility = "visible";
  entry.label.dataset.placement = manual ? "manual" : "auto";
  entry.label.style.width = `${placement.width}px`;
  entry.label.style.transform = transform;
  entry.shape.style.transform = transform;
  entry.shape.setAttribute("width", String(placement.width));
  entry.shape.setAttribute("height", String(placement.height));
  entry.shape.dataset.corner = placement.corner;
  entry.shape.dataset.longLeader = String(placement.longLeader);
  entry.shape.dataset.tipX = String(placement.tip.x);
  entry.shape.dataset.tipY = String(placement.tip.y);
  entry.label.parentElement!.dataset.corner = placement.corner;
  entry.path.setAttribute("d", placement.path);
  entry.shape.querySelector(".builderCallout__marker")?.setAttribute("d", placement.markerPath ?? "");
  entry.shape.querySelector(".builderCallout__arrow")?.setAttribute("d", placement.arrowPath ?? "");
  entry.shape.querySelector(".builderCallout__leader")?.setAttribute("d", placement.leaderPath ?? "");
}

/** The words' own width: text that wraps leaves its box wider than its longest line, and an underline that long looks loose. */
function wordsWidth(label: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(label.firstElementChild!);
  return Math.min(range.getBoundingClientRect().width, label.firstElementChild!.getBoundingClientRect().width);
}

export function TabletopLabels({ callouts, children }: { callouts: boolean; children: ReactNode }) {
  const revision = useRef(0);
  const [registry] = useState<Omit<LabelRegistry, "callouts">>(() => ({ entries: new Map(), offsets: new Map(), paths: new Map(), markChanged: () => { revision.current++; } }));
  const { entries, offsets, paths } = registry;
  const shared = useMemo(() => ({ ...registry, callouts }), [registry, callouts]);
  const last = useRef("");
  const circles = useRef({ signature: "", points: new Map<string, ReturnType<typeof labelRings>>() });
  const point = useRef(new Vector3());
  const held = useRef(new Map<string, HeldLabel>());
  const fits = useRef<unknown>(undefined);
  /** Set from the first change until the layout that answers it. */
  const timer = useRef<number | undefined>(undefined);
  const due = useRef(false);
  const pressed = useRef(new Set<number>());
  /** What the present wait began from. */
  const waited = useRef<{ content: string; screen: LabelPoint[] }>({ content: "", screen: [] });
  const gl = useThree((state) => state.gl);
  const get = useThree((state) => state.get);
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
  const projector = ({ camera, size }: RootState) => (x: number, y: number, z: number) => {
    point.current.set(x, y, z).project(camera);
    return { x: (point.current.x + 1) * size.width / 2, y: (1 - point.current.y) * size.height / 2 };
  };
  const readFeet = (): Foot[] => [...entries].map(([id, entry]) => {
    entry.group.updateWorldMatrix(true, false);
    point.current.setFromMatrixPosition(entry.group.matrixWorld);
    return { id, xMm: point.current.x, yMm: point.current.y, zMm: point.current.z, radiusMm: entry.radiusMm };
  }).sort((a, b) => a.id.localeCompare(b.id));
  /** The label's foot and its size as the page draws it, without what only the layout needs. */
  const measure = (foot: Foot, project: ReturnType<typeof projector>): LabelAnchor => {
    const entry = entries.get(foot.id)!;
    const style = getComputedStyle(entry.label);
    const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const offset = offsets.get(foot.id);
    return {
      id: foot.id, foot: project(foot.xMm, foot.yMm, foot.zMm),
      // The text box, not the plate, whose width the layout sets: wrapped text is at most its max-width.
      width: Math.ceil((entry.style === "callout" ? wordsWidth(entry.label) : entry.label.firstElementChild!.getBoundingClientRect().width) + padding),
      height: Math.ceil(entry.label.getBoundingClientRect().height), arrowPx: Math.max(7, parseFloat(style.fontSize) * 0.85),
      manual: offset ? project(foot.xMm + offset.xMm, foot.yMm, foot.zMm + offset.zMm) : undefined,
      priority: entry.priority, style: entry.style, obstacles: [], candidates: [],
    };
  };
  /** The spot a label has, moved out or in with the zoom as its part is. */
  const heldSpot = (id: string, zoom: number): LabelSpot | undefined => {
    const spot = held.current.get(id);
    if (!spot || spot.style !== entries.get(id)!.style) return undefined;
    return { xPx: spot.xPx * zoom / spot.zoom, yPx: spot.yPx * zoom / spot.zoom, corner: spot.corner, outside: spot.outside };
  };
  /** Carries every label along with its part. A pan or an orbit needs no drawing: Html moves the foot, and the label with it. */
  const carry = (feet: Foot[], state: RootState) => {
    const project = projector(state);
    const { zoom } = state.camera;
    const stale = feet.filter(({ id }) => offsets.has(id) || (entries.get(id)!.drawnZoom !== zoom && heldSpot(id, zoom)));
    for (const anchor of stale.map((foot) => measure(foot, project))) {
      const entry = entries.get(anchor.id)!;
      if (anchor.manual && !footOnScreen(anchor.foot, state.size)) { entry.label.parentElement!.style.visibility = "hidden"; continue; }
      drawLabel(entry, anchor.foot, anchor.manual ? placeManual(anchor, anchor.manual, state.size) : placeHeld(anchor, heldSpot(anchor.id, zoom)!), !!anchor.manual);
      entry.drawnZoom = zoom;
    }
  };
  const settle = (state: RootState) => {
    window.clearTimeout(timer.current);
    timer.current = undefined;
    due.current = false;
    const { camera, size } = state;
    const project = projector(state);
    // A fit starts the view afresh, so the same setup fitted twice gets the same labels whatever was done in between.
    if (camera.userData.fits !== fits.current) { fits.current = camera.userData.fits; held.current.clear(); }
    const feet = readFeet();
    const circleSignature = JSON.stringify(feet);
    if (circles.current.signature !== circleSignature) {
      circles.current = { signature: circleSignature, points: new Map(feet.map((foot) => [foot.id, labelRings(foot, feet.filter((other) => other.id !== foot.id))])) };
    }
    const anchors = feet.map((foot): LabelAnchor => {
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
      return {
        ...measure(foot, project), obstacles, held: heldSpot(foot.id, camera.zoom),
        candidates: circles.current.points.get(foot.id)!.map((candidate) => ({ ...project(candidate.xMm, foot.yMm, candidate.zMm), clearanceMm: candidate.clearanceMm, ringMm: candidate.ringMm })),
      };
    });
    const canvasRect = gl.domElement.getBoundingClientRect();
    const reserved: LabelRect[] = [];
    const workspace = gl.domElement.closest(".builderWorkspace");
    for (const element of workspace?.querySelectorAll<HTMLElement>(".builderIsland, .builderShowStatus, .builderParts, .builderBrief, .builderStatusBar > *, .phoneBar, .touchTop, .tabletMode, .builderWhatsNew, .builderLabel:not(.is-callout)") ?? []) {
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
    const before = held.current;
    held.current = new Map();
    for (const anchor of anchors) {
      const entry = entries.get(anchor.id)!;
      const placement = placements.get(anchor.id);
      if (!placement) { entry.label.parentElement!.style.visibility = "hidden"; continue; }
      drawLabel(entry, anchor.foot, placement, !!anchor.manual);
      entry.drawnZoom = camera.zoom;
      if (anchor.manual) continue;
      const spot = spotOf(placement, anchor.foot);
      held.current.set(anchor.id, { ...spot, zoom: camera.zoom, style: entry.style });
      const moved = !before.has(anchor.id) || !anchor.held || Math.hypot(spot.xPx - anchor.held.xPx, spot.yPx - anchor.held.yPx) > STILL_PX;
      if (moved) entry.label.parentElement!.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "ease-out" });
    }
  };
  const settleSoon = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      // a held finger or button may move again, so its release starts the wait over
      if (pressed.current.size) return;
      due.current = true;
      invalidate();
    }, SETTLE_MS);
  }, [invalidate]);
  useEffect(() => {
    const canvas = gl.domElement;
    const down = (event: PointerEvent) => { pressed.current.add(event.pointerId); };
    const up = (event: PointerEvent) => { if (pressed.current.delete(event.pointerId) && timer.current !== undefined) settleSoon(); };
    canvas.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.clearTimeout(timer.current);
      canvas.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, [gl, settleSoon]);
  useEffect(() => {
    settlers.set(gl.domElement, () => { if (timer.current !== undefined && entries.size) settle(get()); });
  });
  useFrame((state) => {
    if (!entries.size) { last.current = ""; return; }
    const { camera, size } = state;
    if (camera.userData.posing) return;
    const feet = readFeet();
    const content = JSON.stringify([revision.current, size.width, size.height, camera.userData.fits,
      feet.map((foot) => [foot, entries.get(foot.id)!.group.matrixWorld.elements]), [...offsets]]);
    const signature = JSON.stringify([content, camera.matrixWorld.elements, camera.projectionMatrix.elements]);
    if (signature !== last.current) {
      last.current = signature;
      carry(feet, state);
      const project = projector(state);
      const screen = feet.map((foot) => project(foot.xMm, foot.yMm, foot.zMm));
      const { content: waitedContent, screen: waitedScreen } = waited.current;
      if (content !== waitedContent || screen.some((foot, index) => Math.hypot(foot.x - waitedScreen[index].x, foot.y - waitedScreen[index].y) > STILL_PX)) {
        waited.current = { content, screen };
        // on a slow device a frame can take longer than the wait, with the view still moving
        due.current = false;
        settleSoon();
      }
    }
    if (due.current) settle(state);
  });
  return <Labels.Provider value={shared}>{children}</Labels.Provider>;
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

export function TabletopLabel({ id, theme, geometryToken, selected, hovered, faded, children }: {
  id: string; theme: SiteTheme; geometryToken: string; selected: boolean; hovered: boolean; faded: boolean; children: ReactNode;
}) {
  const registry = useContext(Labels);
  const entries = registry?.entries;
  const style: LabelStyle = registry?.callouts ? "callout" : theme;
  const group = useRef<Group>(null);
  const [label, setLabel] = useState<HTMLSpanElement | null>(null);
  const shape = useRef<SVGSVGElement>(null);
  const path = useRef<SVGPathElement>(null);
  const gradientId = useId();
  const invalidate = useThree((state) => state.invalidate);
  const get = useThree((state) => state.get);
  const pressPart = useContext(PartPress);
  const drag = useRef<{ pointerId: number; xPx: number; yPx: number; leftPx: number; topPx: number; travelled: boolean; controls: { enabled: boolean } | null; controlsEnabled: boolean; previous: { xMm: number; zMm: number } | undefined } | null>(null);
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
    drag.current = { pointerId: event.pointerId, xPx: event.clientX, yPx: event.clientY, leftPx: rect.left - canvasRect.left, topPx: rect.top - canvasRect.top, travelled: false,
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
    active.travelled ||= Math.hypot(event.clientX - active.xPx, event.clientY - active.yPx) > pressSlopPx(event.pointerType);
    if (active.travelled) moveLabel(active.leftPx + event.clientX - active.xPx, active.topPx + event.clientY - active.yPx);
  };
  const resetLabel = () => { registry?.offsets.delete(id); invalidate(); };
  const onKeyDown = (event: ReactKeyboardEvent<HTMLSpanElement>) => {
    if (event.key === "Enter") { event.stopPropagation(); event.preventDefault(); pressPart(id); return; }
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
    // a Theme draws its parts from its own meshes, so the foot is measured again though the label's style stays a callout
  }, [registry, entries, id, theme, style, geometryToken, invalidate, label]);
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
            <path className="builderCallout__leader" d="" fill="none" />
          </svg>
          <span ref={setLabel} data-part-id={id} role="button" tabIndex={0} aria-label={`Move ${typeof children === "string" ? children : "Component"} label`}
            // the full name, as a long one is cut short after two lines
            title={`${typeof children === "string" ? `${children}\n` : ""}Click to select · Drag to move · Double-click to reset · Arrow keys to nudge`}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove}
            onPointerUp={(event) => {
              event.stopPropagation();
              const pressed = drag.current?.travelled === false;
              endDrag(false);
              if (pressed) pressPart(id);
            }}
            onPointerCancel={() => endDrag(true)} onLostPointerCapture={() => endDrag(true)}
            onClick={(event) => event.stopPropagation()}
            onDoubleClick={(event) => { event.stopPropagation(); resetLabel(); }} onKeyDown={onKeyDown}
            className={`builderLabel is-callout${selected ? " is-selected" : ""}${faded ? " is-faded" : ""}`}><span>{children}</span></span>
        </div>
      </Html>
    </group>
  );
}
