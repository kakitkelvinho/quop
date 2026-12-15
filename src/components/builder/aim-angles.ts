// Aim: the yaw a mirror, detector, periscope or delay line takes from the light around it.

import { toYawPitchRollDeg, fromYawDeg } from "./quaternion.ts";
import { type Beam, type BuilderComponent, type BuilderSceneData, type Vec3, yawOf } from "./scene-model.ts";
import { AIMED_DETECTORS, COMPONENT_SPECS, MIRROR_LIKE } from "./component-specs.ts";
import { componentById, periscopeTopMirror } from "./component-geometry.ts";
import { wrapYaw } from "./builder-constants.ts";

// ---------------------------------------------------------------------------
// Mirror angles
// ---------------------------------------------------------------------------

/**
 * Where a mirror's angle comes from: its first interior stop (not a beam's
 * first or last) in the first beam, in scene order, that has one.
 */
function mirrorAngleStop(
  beams: Beam[],
  component: BuilderComponent,
): { beam: Beam; index: number } | undefined {
  if (!MIRROR_LIKE.has(component.type)) return undefined;
  for (const beam of beams) {
    const index = beam.path.indexOf(component.id, 1);
    if (index > 0 && index < beam.path.length - 1) return { beam, index };
  }
  return undefined;
}

/**
 * Where a detector or Beam block's angle comes from: the first beam, in scene order, that
 * ends at it. The stop before it is where its light arrives from.
 */
function detectorAngleStop(
  beams: Beam[],
  component: BuilderComponent,
): { beam: Beam; index: number } | undefined {
  if (!AIMED_DETECTORS.has(component.type) && COMPONENT_SPECS[component.type].angle !== "block") return undefined;
  const beam = beams.find((entry) => entry.path.length >= 2 && entry.path.at(-1) === component.id);
  return beam ? { beam, index: beam.path.length - 1 } : undefined;
}

/** Degrees in [0, 360), rounded so a float wobble never reads as an edit. */
function yawDegrees(radians: number): number {
  const degrees = (((radians * 180) / Math.PI) + 360) % 360;
  return (Math.round(degrees * 100) / 100) % 360;
}

function unitXZ(from: Vec3, to: Vec3): [number, number] | undefined {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const length = Math.hypot(dx, dz);
  return length < 1e-9 ? undefined : [dx / length, dz / length];
}

/**
 * The yaw, degrees in [0, 360), that turns a mirror's face to bisect the
 * directions to the stops before and after it, so the beam reflects off it.
 * Heights don't affect the yaw. The face points along the model's local +x,
 * which a yaw θ maps to world (cos θ, 0, −sin θ), so θ = atan2(−n.z, n.x).
 * Undefined when the two directions are (anti)parallel or a neighbour sits
 * on the mirror: there is no one answer, so the last angle stays.
 */
export function bisectingYaw(mirror: Vec3, previous: Vec3, next: Vec3): number | undefined {
  const into = unitXZ(mirror, previous);
  const out = unitXZ(mirror, next);
  if (!into || !out) return undefined;
  const nx = into[0] + out[0];
  const nz = into[1] + out[1];
  if (Math.hypot(nx, nz) < 1e-9) return undefined;
  return yawDegrees(Math.atan2(-nz, nx));
}

/**
 * The yaw, degrees in [0, 360), that turns a detector's face (local −x, which
 * a yaw θ maps to world (−cos θ, 0, sin θ)) toward the stop its light comes
 * from, so θ = atan2(d.z, −d.x). Undefined when the two sit on each other.
 */
export function facingYaw(detector: Vec3, source: Vec3): number | undefined {
  const toward = unitXZ(detector, source);
  return toward ? yawDegrees(Math.atan2(toward[1], -toward[0])) : undefined;
}

/**
 * The yaw, degrees in [0, 360), that turns a periscope's lower mirror (its face,
 * local +x) toward the stop its light comes from, so θ = atan2(−d.z, d.x).
 * Heights don't affect it. Undefined when the two stand on each other.
 */
export function periscopeFacingYaw(periscope: Vec3, source: Vec3): number | undefined {
  const toward = unitXZ(periscope, source);
  return toward ? yawDegrees(Math.atan2(-toward[1], toward[0])) : undefined;
}

/**
 * The turn, degrees in (−180, 180], that sends a periscope's light from its top
 * mirror toward `target` in the table plane: from straight on (local −x, at
 * yaw + 180°) to the target, counter-clockwise from above. The light still
 * leaves level, so a target at another height is missed (see
 * periscopeHeightGapMm). Undefined when the target is straight above or below.
 */
export function periscopeAimTurn(periscope: BuilderComponent, target: Vec3): number | undefined {
  const toward = unitXZ(periscopeTopMirror(periscope), target);
  if (!toward) return undefined;
  const turn = wrapYaw(yawDegrees(Math.atan2(-toward[1], toward[0])) - yawOf(periscope) - 180);
  return Math.round((turn > 180 ? turn - 360 : turn) * 100) / 100;
}

/** How far `target` sits above a periscope's top mirror, mm, negative for below. */
export function periscopeHeightGapMm(periscope: BuilderComponent, target: Vec3): number {
  return Math.round((target[1] - periscopeTopMirror(periscope)[1]) * 100) / 100;
}

/** The turn F steps a periscope to next: straight on, then 90° left, then 90° right. */
export function nextPeriscopeTurn(turnDeg: number): number {
  return turnDeg === 0 ? 90 : turnDeg === 90 ? -90 : 0;
}

/**
 * The yaw, degrees in [0, 360), of a delay line: it stands across the beam
 * line, its rail perpendicular to the way the light travels through its port.
 * Its two fold mirrors sit on the line and send the light down the rail to the
 * mirrors on its carriage and back, so the light leaves along the line it came in on.
 * Its face (local +x) is turned to whichever side of the line is nearer its
 * current yaw, so turning it round by hand puts the rail on the other side.
 * At a bend it is perpendicular to the mean of the two directions, so its face
 * lies along the bisector of the stops, toward them or away.
 * Undefined when the light doubles straight back or both neighbours sit on it.
 */
export function delayLineYaw(port: Vec3, previous: Vec3, next: Vec3, current: number): number | undefined {
  const arriving = unitXZ(previous, port);
  const leaving = unitXZ(port, next);
  if (!arriving && !leaving) return undefined;
  const dx = (arriving?.[0] ?? 0) + (leaving?.[0] ?? 0);
  const dz = (arriving?.[1] ?? 0) + (leaving?.[1] ?? 0);
  if (Math.hypot(dx, dz) < 1e-9) return undefined;
  // the face (cos θ, −sin θ) is perpendicular to (dx, dz): θ = atan2(dx, dz), or that turned 180°
  const yaw = yawDegrees(Math.atan2(dx, dz));
  const away = Math.abs(((current - yaw + 540) % 360) - 180);
  return away > 90 ? (yaw + 180) % 360 : yaw;
}

/** A part's derived yaw, or undefined when it is turned by hand. */
function derivedYaw(scene: BuilderSceneData, component: BuilderComponent): number | undefined {
  const at = (stop: { beam: Beam; index: number }, offset: number) =>
    componentById(scene.components, stop.beam.path[stop.index + offset]);
  const mirror = mirrorAngleStop(scene.beams, component);
  if (mirror) {
    const previous = at(mirror, -1);
    const next = at(mirror, 1);
    if (!previous || !next) return undefined;
    if (component.type === "delay-line") {
      return delayLineYaw(component.position, previous.position, next.position, yawOf(component));
    }
    return bisectingYaw(component.position, previous.position, next.position);
  }
  const detector = detectorAngleStop(scene.beams, component);
  const source = detector && at(detector, -1);
  return source ? facingYaw(component.position, source.position) : undefined;
}

/**
 * Turn every mirror in the middle of a beam to its bisecting yaw, and every
 * detector that ends a beam to face the stop before it. Only the migration of
 * Setups older than version 19 runs this: they stored the drawn angle, before
 * traced light and aims (#397).
 */
export function settleAngles(scene: BuilderSceneData): BuilderSceneData {
  let changed = false;
  const components = scene.components.map((component) => {
    const yaw = derivedYaw(scene, component);
    if (yaw === undefined) return component;
    const { pitchDeg, rollDeg } = toYawPitchRollDeg(component.orientation);
    if (yaw === yawOf(component) && pitchDeg === 0 && rollDeg === 0) return component;
    changed = true;
    return { ...component, orientation: fromYawDeg(yaw) };
  });
  return changed ? { ...scene, components } : scene;
}
