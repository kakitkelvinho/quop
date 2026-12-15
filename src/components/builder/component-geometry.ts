// Where a component is and how big it is: heights, reference points, radii, hosts and stage mounts.

import type { GaussianLaser } from "./gaussian-beam.ts";
import { laserLayout } from "./model-dimensions.ts";
import { fromYawDeg, rotate, compose, invert } from "./quaternion.ts";
import {
  type Beam, blockSize, type BlockSymbol, type BuilderComponent, type BuilderSceneData, type ComponentType,
  type ConnectionKind, SCOPE_BLOCK_SIZE_MM, SYMBOL_BLOCK_SIZE_MM, type Vec3,
} from "./scene-model.ts";
import {
  COMPONENT_SPECS, delayRailMm, delaySetting, fieldValue, HOST_TYPES, periscopeRiseMm, STAGE_MOUNTABLE_TYPES,
} from "./component-specs.ts";
import {
  BEAM_HEIGHT_MM, CAVITY_LENGTH_RANGE_MM, clamp, DELAY_ARM_BASE_MM, HOST_CAPTURE_MM, LASER_LENGTH_RANGE_MM,
  MAX_HEIGHT_MM, OBJECTIVE_LENGTH_RANGE_MM,
} from "./builder-constants.ts";

/** The heights a component can take, mm. */
export function heightRange(type: ComponentType): [number, number] {
  const spec = COMPONENT_SPECS[type];
  if (spec.fixedHeight !== undefined) return [spec.fixedHeight, spec.fixedHeight];
  return [spec.minHeight, MAX_HEIGHT_MM];
}

export function clampHeight(type: ComponentType, height: number): number {
  return clamp(height, heightRange(type));
}

export function defaultHeight(type: ComponentType): number {
  return clampHeight(type, BEAM_HEIGHT_MM);
}

/**
 * A newly placed part of `type` at `x`, `z`: at its default height, unturned,
 * with what its kind starts with (COMPONENT_SPECS' `created`). The keys come
 * in the order the builder has always written them.
 */
export function newComponent(
  type: ComponentType,
  id: string,
  x: number,
  z: number,
  extra?: { label?: string; host?: string; symbol?: BlockSymbol },
): BuilderComponent {
  const created = { ...COMPONENT_SPECS[type].created };
  if (created.size) created.size = [...created.size];
  return {
    id,
    type,
    position: [x, type === "block" && extra?.symbol ? (extra.symbol === "scope" ? SCOPE_BLOCK_SIZE_MM[1] : SYMBOL_BLOCK_SIZE_MM[1]) / 2 : defaultHeight(type), z],
    orientation: fromYawDeg(0),
    color: undefined,
    label: extra?.label,
    ...created,
    ...(type === "block" && extra?.symbol ? { symbol: extra.symbol, size: [...(extra.symbol === "scope" ? SCOPE_BLOCK_SIZE_MM : SYMBOL_BLOCK_SIZE_MM)] as Vec3, color: undefined } : {}),
    ...(extra?.host ? { host: extra.host } : {}),
  };
}

export function createComponentId(type: ComponentType): string {
  return `${type}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createBeamId(): string {
  return `beam-${Math.random().toString(36).slice(2, 8)}`;
}

export function createFrameId(): string {
  return `frame-${Math.random().toString(36).slice(2, 8)}`;
}

export function createConnectionId(kind: ConnectionKind): string {
  return `${kind}-${Math.random().toString(36).slice(2, 8)}`;
}

export function componentById(
  components: BuilderComponent[],
  id: string,
): BuilderComponent | undefined {
  return components.find((component) => component.id === id);
}

/**
 * How far a delay line's carriage mirrors stand behind its port's, mm: a
 * fixed base and the stage's travel. The minimum delay is not drawn.
 */
export function delayArmMm(component: BuilderComponent): number {
  return DELAY_ARM_BASE_MM + delaySetting(component).stage;
}

/**
 * How far down a delay line's rail a table point lies, mm from its port: the
 * point projected onto the rail (its local −x), so a drag along the rail moves
 * the stage by as much as the pointer moves along it.
 */
export function delayRailOffset(component: BuilderComponent, x: number, z: number): number {
  const [dx, , dz] = rotate(component.orientation, [1, 0, 0]);
  // local +x points along (cos, −sin) in (x, z); the rail runs the other way
  return -(x - component.position[0]) * dx - (z - component.position[2]) * dz;
}

/** Where a periscope's top mirror is on the table. Its orientation is yaw only, so it is straight above or below the lower one. */
export function periscopeTopMirror(component: BuilderComponent): Vec3 {
  const [x, y, z] = component.position;
  return [x, y + periscopeRiseMm(component), z];
}

/**
 * Where light that went in at a part's Reference point comes out: a
 * periscope's top mirror, every other part's Reference point.
 */
export function lightLeavesFrom(component: BuilderComponent): Vec3 {
  return component.type === "periscope" ? periscopeTopMirror(component) : referencePoint(component);
}

/**
 * Where a part's port sits along its local x, mm from its body's centre. A
 * delay line's port is the front of its rail, half the rail ahead of its middle.
 */
export function componentReferenceX(component: BuilderComponent): number {
  if (component.type === "laser-source") return laserLayout(laserLengthMm(component)).faceX;
  if (component.type === "delay-line") return delayRailMm(component) / 2;
  return COMPONENT_SPECS[component.type].referenceX ?? 0;
}

/** The world offset from a part's body centre to its port. */
export function portShift(component: BuilderComponent): Vec3 {
  const offset = componentReferenceX(component);
  return rotate(component.orientation, [offset, 0, 0]);
}

/**
 * Where a beam meets the component, its reference point: its position. A
 * part with a port (a laser's opening, a detector's window) is placed by
 * that port, so the distance between two positions is the beam between them.
 */
export function referencePoint(component: BuilderComponent): Vec3 {
  return [...component.position] as Vec3;
}

/**
 * The middle of a part's body, which its model, selection ring and label are
 * drawn around: its position, less its port's offset. The same as its
 * position for a part with no port.
 */
export function bodyCentre(component: BuilderComponent): Vec3 {
  const [x, y, z] = component.position;
  const [dx, dy, dz] = portShift(component);
  return [x - dx, y - dy, z - dz];
}

/** The in-scene tag when there is no label. A lens carries its focal length. */
export function componentTag(component: BuilderComponent): string {
  if (component.type === "lens") {
    return `f ${Math.round(fieldValue(component, "focalLength"))}`;
  }
  return COMPONENT_SPECS[component.type].tag;
}

export function componentDisplayName(component: BuilderComponent): string {
  return component.label?.trim() || componentTag(component);
}

export function beamDisplayName(beam: Beam): string {
  return beam.label?.trim() || `${beam.path.length}-stop beam`;
}

/** A laser's head length, mm. */
/** A laser's beam at its output face, from its own fields or their defaults. */
export function laserBeam(component: BuilderComponent): GaussianLaser {
  return {
    waistRadiusMm: fieldValue(component, "beamWaistMm"),
    wavelengthNm: fieldValue(component, "beamWavelengthNm"),
    m2: fieldValue(component, "beamM2"),
    waistOffsetMm: fieldValue(component, "beamWaistOffsetMm"),
  };
}

export function laserLengthMm(component: BuilderComponent): number {
  return clamp(fieldValue(component, "laserLength"), LASER_LENGTH_RANGE_MM);
}

/** Selection-ring radius: a cavity grows with its length. */
export function componentRadius(component: BuilderComponent): number {
  if (component.type === "laser-source") {
    // 60 for the default head; a short one gets a smaller ring, but not below a mirror's
    return Math.max(COMPONENT_SPECS["mirror-mount"].radius, laserLengthMm(component) / 2 + 12);
  }
  if (component.type === "cavity") {
    const length = clamp(fieldValue(component, "cavityLength"), CAVITY_LENGTH_RANGE_MM);
    return Math.max(COMPONENT_SPECS.cavity.radius, length / 2 + 12);
  }
  if (component.type === "objective") {
    // drawn from the thread's back at x = -29 to the nose, so the far end sets the ring
    const length = clamp(fieldValue(component, "objectiveLength"), OBJECTIVE_LENGTH_RANGE_MM);
    return Math.max(COMPONENT_SPECS.objective.radius, length - 29 + 8);
  }
  if (component.type === "delay-line") {
    return Math.max(COMPONENT_SPECS["delay-line"].radius, delayRailMm(component) / 2 + 12);
  }
  if (component.type === "block") {
    const [dx, , dz] = blockSize(component);
    return Math.hypot(dx, dz) / 2 + 6;
  }
  if (component.type === "particle") {
    return Math.max(COMPONENT_SPECS.particle.radius, fieldValue(component, "particleRadius") + 5);
  }
  return COMPONENT_SPECS[component.type].radius;
}

/** How far the part reaches above its optical centre, mm. */
export function componentTop(component: BuilderComponent): number {
  if (component.type === "block") return blockSize(component)[1] / 2;
  if (component.type === "periscope") return Math.max(0, periscopeRiseMm(component)) + COMPONENT_SPECS.periscope.top;
  if (component.type === "particle") {
    return Math.max(COMPONENT_SPECS.particle.top, fieldValue(component, "particleRadius") + 4);
  }
  return COMPONENT_SPECS[component.type].top;
}

/** The nearest trap or cavity whose centre is within capture range of (x, z). */
export function findHost(
  components: BuilderComponent[],
  x: number,
  z: number,
): BuilderComponent | undefined {
  let best: BuilderComponent | undefined;
  let bestDistance = HOST_CAPTURE_MM;
  for (const component of components) {
    if (!HOST_TYPES.has(component.type)) continue;
    const distance = Math.hypot(component.position[0] - x, component.position[2] - z);
    if (distance <= bestDistance) {
      best = component;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Keep every hosted particle at its host's centre, and let go of hosts that no
 * longer exist. Run after every edit, so moving a trap carries its particle
 * and deleting it leaves the particle floating where it was.
 */
export function settleHosts(scene: BuilderSceneData): BuilderSceneData {
  let changed = false;
  const components = scene.components.map((component) => {
    if (!component.host) return component;
    const host = componentById(scene.components, component.host);
    if (!host || !HOST_TYPES.has(host.type)) {
      changed = true;
      return { ...component, host: undefined };
    }
    const [x, y, z] = component.position;
    if (x === host.position[0] && y === host.position[1] && z === host.position[2]) {
      return component;
    }
    changed = true;
    return { ...component, position: [...host.position] as Vec3 };
  });
  return changed ? { ...scene, components } : scene;
}

/** Keep a stage and its one mounted optic together without adding optical path. */
export function settleStageMounts(previous: BuilderSceneData | null, scene: BuilderSceneData): BuilderSceneData {
  const stages = new Map(scene.components.filter((part) => part.type === "translation-stage").map((part) => [part.id, part]));
  const occupied = new Set<string>();
  let changed = false;
  const components = scene.components.map((part) => {
    if (!part.mountStage) return part;
    const stage = stages.get(part.mountStage);
    if (!stage || !STAGE_MOUNTABLE_TYPES.has(part.type) || occupied.has(stage.id)) {
      changed = true;
      return { ...part, mountStage: undefined };
    }
    occupied.add(stage.id);
    const oldStage = previous?.components.find((entry) => entry.id === stage.id);
    const oldPart = previous?.components.find((entry) => entry.id === part.id);
    const justAttached = oldPart?.mountStage !== stage.id;
    const stageMoved = oldStage && (oldStage.position[0] !== stage.position[0] || oldStage.position[2] !== stage.position[2]);
    const partMoved = oldPart && (oldPart.position[0] !== part.position[0] || oldPart.position[2] !== part.position[2]);
    // A drag on the optic moves its stage; the stage's own drag moves the optic.
    if (partMoved && !stageMoved && !justAttached) {
      const [x, , z] = part.position;
      stages.set(stage.id, { ...stage, position: [x, 0, z] });
      return part;
    }
    const [x, y, z] = part.position;
    const stageTurned = oldStage && oldStage.orientation.some((value, index) => value !== stage.orientation[index]);
    const partUntouched = oldPart && oldPart.orientation.every((value, index) => value === part.orientation[index]);
    const orientation = stageTurned && partUntouched
      ? compose(compose(stage.orientation, invert(oldStage.orientation)), part.orientation)
      : part.orientation;
    if (x === stage.position[0] && z === stage.position[2] && orientation === part.orientation) return part;
    changed = true;
    return { ...part, position: [stage.position[0], y, stage.position[2]] as Vec3, orientation };
  });
  const synced = components.map((part) => part.type === "translation-stage" ? stages.get(part.id)! : part);
  return changed || synced.some((part, index) => part !== scene.components[index]) ? { ...scene, components: synced } : scene;
}

/** Attach or detach one optic in a single edit. An occupied stage is left alone. */
export function setStageMount(scene: BuilderSceneData, opticId: string, stageId: string | undefined): BuilderSceneData {
  const optic = componentById(scene.components, opticId);
  if (!optic || !STAGE_MOUNTABLE_TYPES.has(optic.type) || optic.mountStage === stageId) return scene;
  if (stageId !== undefined) {
    const stage = componentById(scene.components, stageId);
    if (stage?.type !== "translation-stage") return scene;
    if (scene.components.some((part) => part.id !== opticId && part.mountStage === stageId)) return scene;
  }
  return {
    ...scene,
    components: scene.components.map((part) => part.id === opticId ? { ...part, mountStage: stageId } : part),
  };
}
