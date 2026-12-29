import { cross, dot, length, normalize, rotate, scale, canonical, compose, fromYawDeg, type Quat, type Vec3 } from "./quaternion.ts";
import { legThrough } from "./monitor.ts";
import { dichroicReflects } from "./surface.ts";
import { traceScene, type TraceResult, type TraceSegment } from "./trace-scene.ts";
import {
  COMPONENT_SPECS, type BuilderComponent, type BuilderSceneData, delayLineYaw, lightLeavesFrom, nextPeriscopeTurn, periscopeAimTurn,
  periscopeFacingYaw, periscopeTurnDeg, referencePoint, yawOf,
} from "./types.ts";

export type AimStatus = { kind: "aimed" | "snapped" | "free" | "waiting"; previousId?: string; reason?: string };

const REDIRECTORS = new Set(["mirror-mount", "d-mirror", "dichroic-mirror", "beam-splitter", "periscope"]);
const MAX_PASSES = 8;
const EPS = 1e-8;

export function canAim(component: BuilderComponent): boolean {
  return REDIRECTORS.has(component.type);
}

/**
 * A part after a hand turn: an aimed Mirror or Beam cube lets go of its aim
 * and keeps the turn. A periscope keeps its aim, which sets only its output,
 * and stops facing the light it takes in.
 */
export function turnedByHand(component: BuilderComponent): BuilderComponent {
  if (!canAim(component)) return component;
  return component.type === "periscope" ? { ...component, free: true } : { ...component, aim: undefined, free: true };
}

function minus(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function unitBetween(from: Vec3, to: Vec3): Vec3 | null {
  const delta = minus(to, from);
  return length(delta) < EPS ? null : normalize(delta);
}

function normalFor(dIn: Vec3, dOut: Vec3): Vec3 | null {
  const difference = minus(dOut, dIn);
  return length(difference) < EPS ? null : normalize(difference);
}

export function orientationForNormal(normal: Vec3): Quat {
  const n = normalize(normal);
  if (n[0] < -1 + EPS) return [0, 1, 0, 0];
  return canonical([0, -n[2], n[1], 1 + n[0]]);
}

function foldDirection(dIn: Vec3, fold: 1 | -1): Vec3 {
  const side = cross(dIn, [0, 1, 0]);
  const across = length(side) < EPS ? cross(dIn, [0, 0, 1]) : side;
  return scale(normalize(across), fold);
}

function reflectsLight(dichroic: BuilderComponent, segment: TraceSegment): boolean {
  const rule = COMPONENT_SPECS[dichroic.type].surfaces?.(dichroic)[0]?.rule;
  return rule?.kind === "dichroic" && dichroicReflects(rule, segment.gaussian);
}

function sameOrientation(a: Quat, b: Quat): boolean {
  return a.every((value, index) => Math.abs(value - b[index]) < 1e-10);
}

/**
 * What each Component's light arrives from first. A dichroic turns to the light it reflects, so light it
 * passes counts only when there is no other; `reflecting` names those that found some.
 */
function arrivals(trace: TraceResult, byId: Map<string, BuilderComponent>): { first: Map<string, string>; reflecting: Set<string> } {
  const first = new Map<string, string>();
  const reflecting = new Set<string>();
  for (const tree of trace.trees) {
    for (const segment of tree.segments) {
      if (!segment.toId || !segment.fromId) continue;
      const component = byId.get(segment.toId);
      const reflects = component?.type === "dichroic-mirror" && reflectsLight(component, segment);
      if (!first.has(segment.toId) || reflects && !reflecting.has(segment.toId)) first.set(segment.toId, segment.fromId);
      if (reflects) reflecting.add(segment.toId);
    }
  }
  return { first, reflecting };
}

/** The direction of the first light to reach each Component. */
function arrivingDirections(trace: TraceResult): Map<string, Vec3> {
  const first = new Map<string, Vec3>();
  for (const { toId, direction } of trace.trees.flatMap((tree) => tree.segments)) {
    if (toId && direction && !first.has(toId)) first.set(toId, direction);
  }
  return first;
}

/**
 * A hand-turned Mirror with light on its back turns half round, so its glass is what the light
 * meets. The turn is about its own upright axis, which reverses the normal exactly: the same
 * plane reflects the light the same way, tilted or not.
 */
function facingLight(component: BuilderComponent, direction: Vec3 | undefined): BuilderComponent {
  if (!direction) return component;
  const along = dot(rotate(component.orientation, [1, 0, 0]), direction);
  // light that only grazes the glass must not turn it back and forth
  if (along < 1e-6) return component;
  return { ...component, orientation: canonical(compose(component.orientation, fromYawDeg(180))) };
}

function preceding(scene: BuilderSceneData, { first: reachedFrom, reflecting }: ReturnType<typeof arrivals>): Map<string, string> {
  const rank = new Map<string, number>();
  scene.beams.forEach((beam, index) => beam.path.forEach((id) => {
    if (!rank.has(id)) rank.set(id, index);
  }));
  const byTarget = new Map<string, BuilderComponent[]>();
  for (const component of scene.components) {
    if (!canAim(component) || !component.aim) continue;
    const aimers = byTarget.get(component.aim) ?? [];
    aimers.push(component);
    byTarget.set(component.aim, aimers);
  }
  const result = new Map(reachedFrom);
  for (const [id, aimers] of byTarget) {
    if (reflecting.has(id)) continue;
    aimers.sort((a, b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
    result.set(id, aimers[0].id);
  }
  return result;
}

function onePass(scene: BuilderSceneData): { scene: BuilderSceneData; statuses: Map<string, AimStatus>; changed: boolean } {
  const byId = new Map(scene.components.map((component) => [component.id, component]));
  const trace = traceScene(scene, { settling: true });
  const before = preceding(scene, arrivals(trace, byId));
  const arriving = arrivingDirections(trace);
  const statuses = new Map<string, AimStatus>();
  let changed = false;
  const components = scene.components.map((component) => {
    if (component.type === "periscope") {
      const previousId = before.get(component.id);
      const previous = previousId ? byId.get(previousId) : undefined;
      const target = component.aim ? byId.get(component.aim) : undefined;
      if (component.aim && !target) statuses.set(component.id, { kind: "waiting", previousId, reason: "aim target is missing" });
      else if (component.free) statuses.set(component.id, { kind: "free", previousId });
      else if (!previous) statuses.set(component.id, { kind: "waiting", reason: "waiting for light or a Component before it" });
      else statuses.set(component.id, { kind: target ? "aimed" : "snapped", previousId });
      // Its post stays upright: only its yaw turns, its lower mirror facing the light it takes in.
      const yaw = !component.free && previous ? periscopeFacingYaw(component.position, lightLeavesFrom(previous)) : undefined;
      const orientation = yaw === undefined ? component.orientation : fromYawDeg(yaw);
      const faced = sameOrientation(component.orientation, orientation) ? component : { ...component, orientation };
      const turn = target ? periscopeAimTurn(faced, referencePoint(target)) : undefined;
      const next = turn === undefined || turn === periscopeTurnDeg(faced) ? faced : { ...faced, turnDeg: turn };
      if (next !== component) changed = true;
      return next;
    }
    if (component.type === "monitor") {
      // Square to the light it sits on; with none it keeps its orientation.
      const leg = legThrough(trace, component.position);
      const orientation = leg?.segment.direction && orientationForNormal(leg.segment.direction);
      if (!orientation || sameOrientation(component.orientation, orientation)) return component;
      changed = true;
      return { ...component, orientation };
    }
    if (component.type === "beam-block") {
      const previous = byId.get(before.get(component.id) ?? "");
      const dIn = previous && unitBetween(lightLeavesFrom(previous), referencePoint(component));
      if (!dIn) return component;
      // The wide absorbing face is local −x, opposite the incoming direction of travel.
      const orientation = orientationForNormal(dIn);
      if (sameOrientation(component.orientation, orientation)) return component;
      changed = true;
      return { ...component, orientation };
    }
    if (component.type === "delay-line") {
      // It stands across the line from its preceding Component; with none it keeps its orientation (#360).
      const previous = byId.get(before.get(component.id) ?? "");
      const yaw = previous && delayLineYaw(component.position, lightLeavesFrom(previous), component.position, yawOf(component));
      if (yaw === undefined) return component;
      const orientation = fromYawDeg(yaw);
      if (sameOrientation(component.orientation, orientation)) return component;
      changed = true;
      return { ...component, orientation };
    }
    if (!canAim(component)) return component;
    if (component.free && !component.aim) {
      statuses.set(component.id, { kind: "free" });
      const faced = component.type === "mirror-mount" ? facingLight(component, arriving.get(component.id)) : component;
      if (faced !== component) changed = true;
      return faced;
    }
    const previousId = before.get(component.id);
    const previous = previousId && byId.get(previousId);
    if (!previous) {
      statuses.set(component.id, { kind: "waiting", reason: "waiting for light or a Component before it" });
      return component;
    }
    const dIn = unitBetween(lightLeavesFrom(previous), referencePoint(component));
    if (!dIn) {
      statuses.set(component.id, { kind: "waiting", previousId, reason: "on top of the Component before it" });
      return component;
    }
    const target = component.aim ? byId.get(component.aim) : undefined;
    if (component.aim && !target) {
      statuses.set(component.id, { kind: "waiting", previousId, reason: "aim target is missing" });
      return component;
    }
    const dOut = target ? unitBetween(referencePoint(component), referencePoint(target)) : foldDirection(dIn, component.fold ?? 1);
    const normal = dOut && normalFor(dIn, dOut);
    if (!normal) {
      statuses.set(component.id, { kind: "waiting", previousId, reason: "no reflection points toward the target" });
      return component;
    }
    statuses.set(component.id, { kind: target ? "aimed" : "snapped", previousId });
    // A Beam cube's reflective surface is diagonal to its body axis.
    const orientation = component.type === "beam-splitter"
      ? compose(orientationForNormal(normal), fromYawDeg(-45))
      : orientationForNormal(normal);
    if (sameOrientation(component.orientation, orientation)) return component;
    changed = true;
    return { ...component, orientation };
  });
  return { scene: changed ? { ...scene, components } : scene, statuses, changed };
}

export function settleAims(scene: BuilderSceneData): { scene: BuilderSceneData; statuses: Map<string, AimStatus>; passes: number } {
  let current = scene;
  let statuses = new Map<string, AimStatus>();
  let passes = 0;
  for (; passes < MAX_PASSES; passes++) {
    const next = onePass(current);
    current = next.scene;
    statuses = next.statuses;
    if (!next.changed) return { scene: current, statuses, passes: passes + 1 };
  }
  return { scene: current, statuses, passes };
}

/** F: a Mirror or Beam cube folds to its other side; a periscope steps its turn (nextPeriscopeTurn). Either lets go of its aim. */
export function flipFold(scene: BuilderSceneData, id: string): BuilderSceneData {
  return { ...scene, components: scene.components.map((component) => {
    if (component.id !== id || !canAim(component)) return component;
    if (component.type === "periscope") return { ...component, aim: undefined, turnDeg: nextPeriscopeTurn(periscopeTurnDeg(component)) };
    const fold = component.fold === -1 ? 1 : -1;
    // A D mirror's straight edge stays on the side its reflected light leaves clear.
    return { ...component, aim: undefined, free: undefined, fold, ...(component.type === "d-mirror" ? { edgeSide: fold } : {}) };
  }) };
}

export function aimAt(scene: BuilderSceneData, id: string, targetId: string): BuilderSceneData {
  // A Monitor has no surface to reflect onto: aiming at one would send light past it to nothing.
  if (id === targetId || !scene.components.some((component) => component.id === targetId && component.type !== "monitor")) return scene;
  return { ...scene, components: scene.components.map((component) => {
    if (component.id !== id || !canAim(component)) return component;
    // A periscope's free yaw is about its input; the aim turns only its output.
    return component.type === "periscope" ? { ...component, aim: targetId } : { ...component, aim: targetId, free: undefined };
  }) };
}

/**
 * On placing or releasing `releasedId`: an unaimed Mirror or Beam cube takes as its aim what its
 * reflected light lands on, when either it or that target is the released Component. Others
 * keep their state, so an F flip elsewhere is not undone (#390). A periscope is
 * aimed only by hand: until then its Turn says where its light goes.
 */
export function catchAims(scene: BuilderSceneData, releasedId: string): BuilderSceneData {
  const byId = new Map(scene.components.map((component) => [component.id, component]));
  const caught = new Map<string, string>();
  for (const tree of traceScene(scene).trees) {
    for (const segment of tree.segments) {
      const from = segment.fromId && byId.get(segment.fromId);
      const target = segment.toId && byId.get(segment.toId);
      const released = from && target && (from.id === releasedId || target.id === releasedId);
      if (released && canAim(from) && from.type !== "periscope" && !from.aim && !from.free && target.type !== "laser-source" && segment.arm === "reflected" && !caught.has(from.id)) {
        caught.set(from.id, target.id);
      }
    }
  }
  if (!caught.size) return scene;
  return { ...scene, components: scene.components.map((component) =>
    caught.has(component.id) ? { ...component, aim: caught.get(component.id) } : component,
  ) };
}

export function insertIntoAimedPath(scene: BuilderSceneData, insertedId: string): BuilderSceneData {
  const redirected = new Set(traceScene(scene, { settling: true }).trees.flatMap((tree) => tree.segments)
    .filter((segment) => segment.toId === insertedId && segment.fromId !== insertedId && segment.arm === "reflected")
    .map((segment) => segment.fromId));
  return { ...scene, components: scene.components.map((component) =>
    redirected.has(component.id) && canAim(component) && component.aim && component.aim !== insertedId
      ? { ...component, aim: insertedId }
      : component,
  ) };
}
