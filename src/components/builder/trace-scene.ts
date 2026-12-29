import { add, dot, length, rotate, scale, type Vec3 } from "./quaternion.ts";
import { OPTIC_DIAMETER_MM } from "./model-dimensions.ts";
import { fractionPastEdge, fractionThroughCircle, gaussianFromLaser, propagate, radiusAfterMm, radiusMm, type GaussianBeam } from "./gaussian-beam.ts";
import { D_MIRROR_EDGE_MM } from "./component-surfaces.ts";
import { legThrough } from "./monitor.ts";
import { applyRule, dichroicReflects, edgeClearance, intersect, placeSurface, type Surface, type TracedBeam } from "./surface.ts";
import { sourceField, type Field } from "./polarization.ts";
import {
  AIMED_DETECTORS, COMPONENT_SPECS, componentRadius, fieldValue, laserBeam, referencePoint,
  type BuilderComponent, type BuilderSceneData,
} from "./types.ts";

export type TraceSegment = {
  routeId?: string;
  fromMm: Vec3;
  toMm: Vec3;
  direction?: Vec3;
  fromId: string | null;
  toId: string | null;
  path: string[];
  power: number;
  field?: Field;
  /** the beam's size and curvature at `fromMm`; `radiusAfterMm` gives its radius further along */
  gaussian?: GaussianBeam;
  /** the laser or nonlinear crystal this light's colour comes from; missing means the tree's laser */
  lightFromId?: string;
  /** how many times the laser's frequency this light has; missing means once */
  harmonic?: number;
  /** path length from the laser to `toMm`, including any extra path inside the part it ends in */
  pathLengthMm: number;
  /** path length from the laser to `fromMm` */
  startPathLengthMm: number;
  arm: "through" | "reflected";
};

export type BeamTree = { laserId: string; segments: TraceSegment[] };

export type TraceLoss = { laserId: string; componentId: string; routeId: string; power: number };

export type TraceCheck = {
  routeId?: string;
  kind: "blocked" | "missed-aperture" | "wrong-height" | "waiting-for-light" | "clipped" | "segment-limit" | "path-mismatch";
  componentId: string;
  message: string;
};

/** darkBeamIds: saved Beams from a laser that is off, which neither match nor differ from the trace (#463) */
export type TraceResult = { trees: BeamTree[]; checks: TraceCheck[]; matchedDrawnBeamIds: string[]; darkBeamIds?: string[]; losses?: TraceLoss[] };

/** The beam's 1/e² radius at a segment's start or end, mm; undefined for a segment with no Gaussian beam. */
export function segmentRadiusMm(segment: TraceSegment, at: "start" | "end"): number | undefined {
  if (!segment.gaussian) return undefined;
  return radiusAfterMm(segment.gaussian, at === "start" ? 0 : length(add(segment.toMm, scale(segment.fromMm, -1))));
}

export function tracePathContains(actual: string[], expected: string[]): boolean {
  if (expected.length === 0) return true;
  for (let start = 0; start <= actual.length - expected.length; start++) {
    if (expected.every((id, index) => actual[start + index] === id)) return true;
  }
  return false;
}

export function tracedBeamLengthMm(trace: TraceResult, beam: { id: string; path: string[]; harmonic?: number }): number | undefined {
  if (!trace.matchedDrawnBeamIds.includes(beam.id)) return undefined;
  return trace.trees.flatMap((tree) => tree.segments).findLast((segment) =>
    segment.toId === beam.path.at(-1) && segment.harmonic === beam.harmonic && tracePathContains(segment.path, beam.path),
  )?.pathLengthMm;
}

export type TraceOptions = { maxSegmentsPerLaser?: number; maxBounces?: number; settling?: boolean };

type LocatedSurface = { component: BuilderComponent; surface: Surface };
type TraceState = {
  routeId: string;
  beam: TracedBeam;
  fromId: string;
  path: string[];
  pathLengthMm: number;
  bounces: number;
  depth: number;
  lightFromId?: string;
  harmonic?: number;
  arm: "through" | "reflected";
};

const OPEN_BEAM_MM = 500;
// Below this share of power through an optic's aperture the beam counts as clipped: 1% is about a 1.5 beam radii to the edge.
const CLIP_LOSS_LIMIT = 0.01;
// While settling, these catch light passing near their Reference point whichever way they face, so they can be turned toward it.
const SETTLED_TYPES = new Set<BuilderComponent["type"]>(["mirror-mount", "d-mirror", "dichroic-mirror", "beam-splitter", "delay-line", "beam-block", "periscope"]);
// A D mirror settling must not catch the neighbouring light it is there to let by: at a 45° fold its edge stands this far from its centre.
const D_MIRROR_CATCH_MM = D_MIRROR_EDGE_MM * Math.SQRT1_2;
const HIT_EPSILON_MM = 1e-7;

function placedSurfaces(components: BuilderComponent[], settling: boolean): LocatedSurface[] {
  return components.flatMap((component) => {
    const pose = { positionMm: referencePoint(component), orientation: component.orientation };
    const declared = COMPONENT_SPECS[component.type].surfaces?.(component) ?? [];
    const local = !settling ? declared
      : component.type === "beam-splitter" ? declared.slice(-1)
      : component.type === "delay-line" ? declared.slice(0, 1)
      : declared;
    return local.map((surface) => ({
      component, surface: placeSurface(surface, pose),
    }));
  });
}

function nearestHit(surfaces: LocatedSurface[], beam: TracedBeam, settling: boolean): { located: LocatedSurface; hitMm: Vec3; distanceMm: number } | null {
  let nearest: { located: LocatedSurface; hitMm: Vec3; distanceMm: number } | null = null;
  for (const located of surfaces) {
    let hitMm: Vec3 | null = null;
    if (settling && SETTLED_TYPES.has(located.component.type)) {
      const toCentre = add(located.surface.positionMm, scale(beam.originMm, -1));
      const travelMm = dot(toCentre, beam.direction);
      const closest = add(beam.originMm, scale(beam.direction, travelMm));
      if (travelMm > HIT_EPSILON_MM && length(add(closest, scale(located.surface.positionMm, -1))) <= (located.component.type === "d-mirror" ? D_MIRROR_CATCH_MM : OPTIC_DIAMETER_MM / 2)) hitMm = closest;
    } else hitMm = intersect(located.surface, beam);
    if (!hitMm) continue;
    const distanceMm = length(add(hitMm, scale(beam.originMm, -1)));
    if (!nearest || distanceMm < nearest.distanceMm - HIT_EPSILON_MM) nearest = { located, hitMm, distanceMm };
  }
  return nearest;
}

function missedAperture(surfaces: LocatedSurface[], beam: TracedBeam, beforeMm: number): BuilderComponent | null {
  let missed: { component: BuilderComponent; distanceMm: number } | null = null;
  for (const { component, surface } of surfaces) {
    const along = dot(beam.direction, surface.normal);
    if (Math.abs(along) < 1e-12) continue;
    const delta = add(surface.positionMm, scale(beam.originMm, -1));
    const distanceMm = dot(delta, surface.normal) / along;
    if (distanceMm <= HIT_EPSILON_MM || distanceMm >= beforeMm || intersect(surface, beam)) continue;
    // Passing a D mirror's straight edge is what it is for, not a miss.
    if ((edgeClearance(surface, beam)?.clearanceMm ?? 0) < 0) continue;
    const point = add(beam.originMm, scale(beam.direction, distanceMm));
    const gap = length(add(point, scale(surface.positionMm, -1)));
    if (gap > componentRadius(component) || (missed && missed.distanceMm <= distanceMm)) continue;
    missed = { component, distanceMm };
  }
  return missed?.component ?? null;
}

/**
 * The share of a Gaussian beam's power an aperture lets through, taking the aperture as a circle of its
 * smaller half-width and the beam's footprint stretched by 1/cos of its angle to the normal. Both are a little
 * pessimistic: a square or a tilted optic clips less than this says.
 */
function apertureTransmission(surface: Surface, beam: TracedBeam, arrived: GaussianBeam, hitMm: Vec3): number {
  const { aperture } = surface;
  if (aperture.kind === "half-disc") {
    const clearance = edgeClearance(surface, { ...beam, originMm: add(hitMm, scale(beam.direction, -1)) });
    const discCentreMm = add(surface.positionMm, scale(aperture.edgeAxis, aperture.edgeMm));
    const toRimMm = aperture.radiusMm - length(add(hitMm, scale(discCentreMm, -1)));
    const tilt = Math.abs(dot(beam.direction, surface.normal));
    return fractionPastEdge(radiusMm(arrived), clearance?.clearanceMm ?? 0) * fractionPastEdge(radiusMm(arrived), toRimMm * tilt);
  }
  const halfWidthMm = aperture.kind === "circle" ? aperture.radiusMm : Math.min(aperture.widthMm, aperture.heightMm) / 2;
  const footprintMm = radiusMm(arrived) / Math.max(Math.abs(dot(beam.direction, surface.normal)), 0.1);
  return fractionThroughCircle(footprintMm, halfWidthMm);
}

/** The share of a beam's power that gets by each D mirror whose straight edge it passes before `beforeMm`. */
function passedEdges(surfaces: LocatedSurface[], beam: TracedBeam, beforeMm: number): { component: BuilderComponent; share: number }[] {
  const { gaussian } = beam;
  if (!gaussian) return [];
  return surfaces.flatMap(({ component, surface }) => {
    const passing = edgeClearance(surface, beam);
    if (!passing || passing.clearanceMm >= 0 || passing.travelMm >= beforeMm) return [];
    return [{ component, share: fractionPastEdge(radiusAfterMm(gaussian, passing.travelMm), -passing.clearanceMm) }];
  });
}

function checkKey(check: TraceCheck): string {
  return `${check.kind}:${check.componentId}:${check.routeId ?? ""}`;
}

function wrongHeight(segments: TraceSegment[], fromId: string, target: BuilderComponent, surfaces: LocatedSurface[]): boolean {
  const targetSurface = surfaces.find((located) => located.component.id === target.id)?.surface;
  if (!targetSurface) return false;
  const aperture = targetSurface.aperture;
  const tolerance = aperture.kind === "rect" ? aperture.heightMm / 2 : aperture.radiusMm;
  for (const segment of segments.filter((candidate) => candidate.fromId === fromId)) {
    const direction = add(segment.toMm, scale(segment.fromMm, -1));
    const flatLengthSquared = direction[0] ** 2 + direction[2] ** 2;
    if (flatLengthSquared < 1e-12) continue;
    const offset = add(target.position, scale(segment.fromMm, -1));
    const t = (offset[0] * direction[0] + offset[2] * direction[2]) / flatLengthSquared;
    if (t < 0) continue;
    const x = segment.fromMm[0] + direction[0] * t;
    const z = segment.fromMm[2] + direction[2] * t;
    const flatGap = Math.hypot(x - target.position[0], z - target.position[2]);
    const y = segment.fromMm[1] + direction[1] * t;
    if (flatGap <= tolerance && Math.abs(y - target.position[1]) > tolerance) return true;
  }
  return false;
}

export function traceScene(scene: BuilderSceneData, options: TraceOptions = {}): TraceResult {
  const maxSegments = options.maxSegmentsPerLaser ?? 256;
  const maxBounces = options.maxBounces ?? 32;
  if (!(Number.isInteger(maxSegments) && maxSegments > 0 && Number.isInteger(maxBounces) && maxBounces >= 0)) {
    throw new Error("trace limits must be non-negative integers, with a positive segment cap");
  }
  const surfaces = placedSurfaces(scene.components, options.settling ?? false);
  const checks = new Map<string, TraceCheck>();
  const reached = new Set<string>();
  const addCheck = (check: TraceCheck) => checks.set(checkKey(check), check);
  const trees: BeamTree[] = [];
  const losses: TraceLoss[] = [];

  for (const laser of scene.components.filter((component) => component.type === "laser-source" && component.on !== false)) {
    const start = referencePoint(laser);
    const states: TraceState[] = [{
      routeId: encodeURIComponent(laser.id),
      beam: {
        originMm: start,
        direction: rotate(laser.orientation, [1, 0, 0]),
        power: 1,
        gaussian: gaussianFromLaser(laserBeam(laser)),
        field: sourceField(rotate(laser.orientation, [0, 0, -1]), rotate(laser.orientation, [0, 1, 0]), fieldValue(laser, "polarizationAngleDeg")),
      },
      fromId: laser.id, path: [laser.id], pathLengthMm: fieldValue(laser, "internalPathMm"), bounces: 0, depth: 0,
      arm: "through",
    }];
    const segments: TraceSegment[] = [];

    while (states.length > 0 && segments.length < maxSegments) {
      const state = states.pop()!;
      const hit = nearestHit(surfaces, state.beam, options.settling ?? false);
      const distanceMm = hit?.distanceMm ?? OPEN_BEAM_MM;
      const missed = missedAperture(surfaces, state.beam, distanceMm);
      if (missed) addCheck({ kind: "missed-aperture", routeId: state.routeId, componentId: missed.id, message: `${missed.label || missed.id}: missed aperture` });
      let pastEdges = 1;
      for (const { component, share } of passedEdges(surfaces, state.beam, distanceMm)) {
        pastEdges *= share;
        if (1 - share > CLIP_LOSS_LIMIT) addCheck({
          kind: "clipped", routeId: state.routeId, componentId: component.id,
          message: `${component.label || component.id}: its edge clips ${Math.round((1 - share) * 100)}% of the light passing it`,
        });
      }
      const toMm = hit?.hitMm ?? add(state.beam.originMm, scale(state.beam.direction, OPEN_BEAM_MM));
      const toId = hit?.located.component.id ?? null;
      const path = toId && toId !== state.path.at(-1) ? [...state.path, toId] : state.path;
      const pathLengthMm = state.pathLengthMm + distanceMm + (hit?.located.surface.extraPathMm ?? 0);
      segments.push({ routeId: state.routeId, fromMm: state.beam.originMm, toMm, direction: state.beam.direction, fromId: state.fromId, toId, path, power: state.beam.power, field: state.beam.field, gaussian: state.beam.gaussian, ...(state.harmonic ? { lightFromId: state.lightFromId, harmonic: state.harmonic } : {}), pathLengthMm, startPathLengthMm: state.pathLengthMm, arm: state.arm });
      if (!hit) continue;
      reached.add(toId!);
      const { component, surface } = hit.located;
      if (surface.rule.kind === "block" && !AIMED_DETECTORS.has(component.type) || surface.rule.kind === "isolator" && dot(state.beam.direction, surface.normal) <= 0) {
        addCheck({ kind: "blocked", routeId: state.routeId, componentId: component.id, message: `Blocked by ${component.label || component.id}` });
      }
      if (state.depth >= 64) continue;
      const arrived = state.beam.gaussian && propagate(state.beam.gaussian, distanceMm);
      const arrivedPower = state.beam.power * pastEdges;
      const passed = arrived ? apertureTransmission(surface, state.beam, arrived, hit.hitMm) : 1;
      if (arrived) {
        const loss = 1 - passed;
        if (loss > CLIP_LOSS_LIMIT) addCheck({
          kind: "clipped", routeId: state.routeId, componentId: component.id,
          message: `${component.label || component.id}: clips ${Math.round(loss * 100)}% of the beam`,
        });
      }
      // The hole takes its share before the optic acts, so a polarizer's loss below is only its own.
      const outgoing = applyRule(surface.rule, surface.normal, { ...state.beam, gaussian: arrived, power: arrivedPower * passed }, hit.hitMm, surface.positionMm);
      if (surface.rule.kind === "polarizer") {
        const absorbed = arrivedPower * passed - outgoing.reduce((power, next) => power + next.power, 0);
        if (absorbed > 1e-12) losses.push({ laserId: laser.id, componentId: component.id, routeId: state.routeId, power: absorbed });
      }
      if (surface.rule.kind === "polarizer" && outgoing.length === 0) {
        addCheck({ kind: "blocked", routeId: state.routeId, componentId: component.id, message: `Blocked by ${component.label || component.id}` });
      }
      for (let index = outgoing.length - 1; index >= 0; index--) {
        const next = outgoing[index];
        const branching = ["split", "diffract", "double"].includes(surface.rule.kind);
        const turned = branching && length(add(next.direction, scale(state.beam.direction, -1))) > 1e-9;
        const doubledHere = surface.rule.kind === "double" && next.gaussian?.wavelengthMm !== arrived?.wavelengthMm;
        const dichroicTurn = surface.rule.kind === "dichroic" && arrived !== undefined && dichroicReflects(surface.rule, arrived);
        const bounced = dichroicTurn || surface.rule.kind === "reflect" || surface.rule.kind === "split" && turned;
        if (state.bounces + Number(bounced) > maxBounces) continue;
        const arm = dichroicTurn || surface.rule.kind === "reflect" || turned ? "reflected" : "through";
        const branch = doubledHere ? "doubled" : !turned ? "through" : surface.rule.kind === "diffract" ? "diffracted" : "reflected";
        states.push({
          routeId: branching ? `${state.routeId}/${encodeURIComponent(component.id)}:${branch}` : state.routeId,
          beam: next, fromId: component.id, path, pathLengthMm, bounces: state.bounces + Number(bounced), depth: state.depth + 1, arm,
          lightFromId: doubledHere ? component.id : state.lightFromId,
          harmonic: doubledHere ? 2 * (state.harmonic ?? 1) : state.harmonic,
        });
      }
    }
    if (states.length > 0) addCheck({ kind: "segment-limit", routeId: states[0].routeId, componentId: laser.id, message: `${laser.label || laser.id}: trace limit reached` });
    trees.push({ laserId: laser.id, segments });
  }

  const allSegments = trees.flatMap((tree) => tree.segments);
  const matchedDrawnBeamIds: string[] = [];
  const darkBeamIds: string[] = [];
  const offLaserIds = new Set(scene.components.filter((part) => part.type === "laser-source" && part.on === false).map((part) => part.id));
  for (const drawn of scene.beams) {
    if (offLaserIds.has(drawn.path[0])) {
      darkBeamIds.push(drawn.id);
      continue;
    }
    if (allSegments.some((segment) => segment.harmonic === drawn.harmonic && tracePathContains(segment.path, drawn.path))) {
      matchedDrawnBeamIds.push(drawn.id);
      continue;
    }
    const parts = drawn.path.map((id) => scene.components.find((component) => component.id === id));
    const wrong = parts.some((target, index) => index > 0 && target && parts[index - 1] && wrongHeight(allSegments, parts[index - 1]!.id, target, surfaces));
    const component = parts.slice(1).find((part) => part && !reached.has(part.id)) ?? parts.at(-1);
    if (component) addCheck({
      kind: wrong ? "wrong-height" : "path-mismatch", componentId: component.id,
      message: wrong ? `${drawn.label || drawn.id}: Beam at wrong height` : `${drawn.label || drawn.id}: drawn path differs from trace`,
    });
  }

  const result = { trees, checks: [], matchedDrawnBeamIds, darkBeamIds, losses };
  for (const component of scene.components) {
    if (component.type === "monitor" && !legThrough(result, component.position)) {
      addCheck({ kind: "waiting-for-light", componentId: component.id, message: `${component.label || component.id}: no light here` });
    }
    if ((component.type === "mirror-mount" || component.type === "d-mirror" || component.type === "dichroic-mirror" || component.type === "beam-splitter" || component.type === "periscope") && !reached.has(component.id)) {
      addCheck({ kind: "waiting-for-light", componentId: component.id, message: `${component.label || component.id}: waiting for light` });
    }
  }
  return { trees, checks: [...checks.values()], matchedDrawnBeamIds, darkBeamIds, losses };
}
