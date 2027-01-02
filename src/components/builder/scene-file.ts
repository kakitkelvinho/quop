// Reading and writing setup files. Old files stay loadable (ADR 0001).

import { BEAM_SIZE_RANGE, DEFAULT_BEAM_SIZE } from "./beam-drawing.ts";
import { migrateSceneSchema, CURRENT_SCHEMA_VERSION } from "./scene-schema.ts";
import { canonical, type Quat, fromYawDeg } from "./quaternion.ts";
import { migrateLegacyPeriscopes } from "./legacy-periscope.ts";
import { migrateBeamBranches, validBeamParents } from "./beam-branches.ts";
import {
  COMPONENT_FIELDS, COMPONENT_SPECS, cssColor, type FieldSpec, finiteNumber, isVec3, type KindField,
  labelText, readField,
} from "./component-specs.ts";
import {
  type Beam, BLOCK_SYMBOLS, type BlockSymbol, type BuilderComponent, type BuilderSceneData,
  type BuilderSceneFile, type ComponentType, type Connection, type ConnectionKind, type Corner, type Frame,
  type Group, GROUP_LIMIT, LABEL_SCALE_RANGE, SCENE_VERSION, SCOPE_BLOCK_SIZE_MM, SYMBOL_BLOCK_SIZE_MM,
  type Vec3,
  SLIDE_FONTS,
} from "./scene-model.ts";
import {
  BEAM_COLORS, BEAM_OPACITY_RANGE, BEAM_WIDTH_RANGE_MM, clamp, clampToTable, DEFAULT_FRAME_SIZE_MM,
  FRAME_COLORS, FRAME_FILL_OPACITY, FRAME_FILL_OPACITY_RANGE, FRAME_SIZE_RANGE_MM,
} from "./builder-constants.ts";
import { clampHeight, defaultHeight, portShift, settleHosts, settleStageMounts } from "./component-geometry.ts";
import { pathWithout } from "./beam-edits.ts";
import { cornerBounds, isValidOutline, normaliseCorners, rectangleCorners } from "./frame-outlines.ts";
import { CONNECTION_KIND_IDS, CONNECTION_KINDS, CONNECTION_LENGTH_RANGE_M } from "./connection-kinds.ts";
import { settleAngles } from "./aim-angles.ts";
import { parseSlides } from "./slides.ts";

// ---------------------------------------------------------------------------
// Serialisation
// ---------------------------------------------------------------------------

const KNOWN_TYPES = new Set<string>(Object.keys(COMPONENT_SPECS));

/**
 * Kinds that came in after version 1, and the version each came in. A file
 * from before it keeps none: a version-18 `periscope` was the old part, which
 * legacy-periscope.ts has turned into a Mirror by now (ADR 0003).
 */
const KIND_SINCE: Partial<Record<ComponentType, number>> = { periscope: 27, monitor: 28, "d-mirror": 31, "quarter-waveplate": 32, "dichroic-mirror": 32, "nonlinear-crystal": 32 };

/** The setup version a kind came in; a file from before it has none. */
export function kindSince(type: ComponentType): number {
  return KIND_SINCE[type] ?? 1;
}

/** Types from older scenes, and what they load as now. */
const LEGACY_TYPES: Record<string, ComponentType> = {
  beamsplitter: "beam-splitter",
  "pbs-cube": "beam-splitter",
};

/**
 * A version-1 scene predates per-component height (its Y was always 0), so
 * every component in it loads at the default height.
 */
function parseComponent(value: unknown, version: number): BuilderComponent | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.type !== "string") return null;
  const type = LEGACY_TYPES[raw.type] ?? raw.type;
  if (!KNOWN_TYPES.has(type)) return null;
  if (version < kindSince(type as ComponentType)) return null;
  if (!isVec3(raw.position)) return null;
  const [x, z] = clampToTable(raw.position[0], raw.position[2]);
  const symbol = version >= 14 && type === "block" && BLOCK_SYMBOLS.includes(raw.symbol as BlockSymbol)
    ? raw.symbol as BlockSymbol : undefined;
  const symbolHeight = symbol === "scope" ? SCOPE_BLOCK_SIZE_MM[1] / 2 : SYMBOL_BLOCK_SIZE_MM[1] / 2;

  const component: BuilderComponent = {
    id: raw.id,
    type: type as ComponentType,
    position: [
      x,
      version >= 2 ? Math.max(clampHeight(type as ComponentType, raw.position[1]), symbol && raw.size === undefined ? symbolHeight : 0) : defaultHeight(type as ComponentType),
      z,
    ],
    orientation: Array.isArray(raw.orientation) && raw.orientation.length === 4 && raw.orientation.every((value) => typeof value === "number" && Number.isFinite(value)) && raw.orientation.some((value) => value !== 0)
      ? canonical(raw.orientation as Quat)
      : fromYawDeg(finiteNumber(version < 17 ? raw.rotation : raw.yaw) ?? finiteNumber(raw.yaw) ?? 0),
    color: cssColor(raw.color, undefined),
    label: labelText(raw.label),
  };
  // in the kind's own order, which is the order a saved file keeps them in
  for (const field of COMPONENT_SPECS[type as ComponentType].fields) {
    const { since }: FieldSpec<KindField> = COMPONENT_FIELDS[field];
    if ((since === undefined || version >= since) && !(field === "lightColor" && type === "laser-source" && version < 21)) Object.assign(component, readField(field, raw));
  }
  return component;
}

function parseBeam(value: unknown, validIds: Set<string>, version: number): Beam | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string") return null;
  if (!Array.isArray(raw.path)) return null;

  // a stop naming a missing part is dropped like a deleted part; only a path
  // the editor could never have saved changes, so saved setups open as they were
  const path = pathWithout(
    raw.path.filter((entry): entry is string => typeof entry === "string"),
    (entry) => validIds.has(entry),
  );
  if (!path) return null;

  return {
    id: raw.id,
    path,
    color: cssColor(raw.color, BEAM_COLORS[0]),
    label: labelText(raw.label),
    ...(version >= 20 && typeof raw.parentId === "string" ? { parentId: raw.parentId } : {}),
    ...(version >= 32 && typeof raw.harmonic === "number" && raw.harmonic > 1 && Number.isInteger(Math.log2(raw.harmonic)) ? { harmonic: raw.harmonic } : {}),
    ...(version >= 20 && raw.inheritColor === true ? { inheritColor: true } : {}),
    ...(version >= 20 && raw.inheritLabel === true ? { inheritLabel: true } : {}),
    ...(version >= 20 && raw.inheritHidden === true ? { inheritHidden: true } : {}),
    ...(finiteNumber(raw.width) !== undefined
      ? { width: clamp(finiteNumber(raw.width)!, BEAM_WIDTH_RANGE_MM) }
      : {}),
    ...(finiteNumber(raw.opacity) !== undefined
      ? { opacity: clamp(finiteNumber(raw.opacity)!, BEAM_OPACITY_RANGE) }
      : {}),
    ...(raw.arrows === false ? { arrows: false } : {}),
    ...(raw.hidden === true || version >= 20 && raw.hidden === false ? { hidden: raw.hidden as boolean } : {}),
  };
}

/**
 * A frame's outline from a saved one. Corners are held to the table and put
 * in standard form. An outline no frame can have (a slanted side, a crossing,
 * too few corners, a side under 10 mm, too large, or an entry that isn't two
 * numbers) becomes the rectangle around its usable corners.
 *
 * With no usable corners at all, the frame is read in the form saved before
 * version 7, a centre and a size, which hand-written files may still use:
 * what is missing gets the default, so a frame with only an id is a 600 × 450
 * rectangle centred on the table's origin.
 */
function parseFrameCorners(raw: Record<string, unknown>): Corner[] {
  const listed: unknown[] = Array.isArray(raw.corners) ? raw.corners : [];
  const usable = listed.flatMap((entry): Corner[] => {
    if (!Array.isArray(entry) || entry.length !== 2) return [];
    const [x, z] = entry.map(finiteNumber);
    return x === undefined || z === undefined ? [] : [clampToTable(x, z)];
  });
  if (usable.length === 0) {
    const at = Array.isArray(raw.position) ? raw.position : [];
    const [x, z] = clampToTable(finiteNumber(at[0]) ?? 0, finiteNumber(at[1]) ?? 0);
    const width = clamp(finiteNumber(raw.width) ?? DEFAULT_FRAME_SIZE_MM[0], FRAME_SIZE_RANGE_MM);
    const depth = clamp(finiteNumber(raw.depth) ?? DEFAULT_FRAME_SIZE_MM[1], FRAME_SIZE_RANGE_MM);
    return rectangleCorners([x - width / 2, z - depth / 2], width, depth);
  }
  const outline = normaliseCorners(usable);
  if (usable.length === listed.length && isValidOutline(outline)) return outline;
  const { minX, minZ, width, depth } = cornerBounds(usable);
  return rectangleCorners([minX, minZ], width, depth);
}

/**
 * A frame needs only an id; a bad outline is kept as a rectangle, and the rest
 * that is missing gets the default. Frames from before version 6 had no fill
 * switch and open filled; those from before version 7 were saved as a centre
 * and a size, and open as that rectangle's corners.
 */
function parseFrame(value: unknown, version: number): Frame | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string") return null;
  return {
    id: raw.id,
    corners: parseFrameCorners(raw),
    color: cssColor(raw.color, FRAME_COLORS[0]),
    ...(labelText(raw.label) !== undefined ? { label: labelText(raw.label) } : {}),
    ...(raw.hidden === true ? { hidden: true } : {}),
    ...(version >= 6 && raw.fill === false ? { fill: false } : {}),
    ...parseFillOpacity(raw.fillOpacity, version),
  };
}

/** A frame's fill opacity, from version 9 on, kept only when it isn't the default. */
function parseFillOpacity(raw: unknown, version: number): Pick<Frame, "fillOpacity"> {
  const opacity = version >= 9 ? finiteNumber(raw) : undefined;
  if (opacity === undefined) return {};
  const held = clamp(opacity, FRAME_FILL_OPACITY_RANGE);
  return held === FRAME_FILL_OPACITY ? {} : { fillOpacity: held };
}

const KNOWN_CONNECTION_KINDS = new Set<string>(CONNECTION_KIND_IDS);

function parseConnection(value: unknown, validIds: Set<string>): Connection | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.kind !== "string") return null;
  if (!KNOWN_CONNECTION_KINDS.has(raw.kind)) return null;
  const { from, to } = raw;
  if (typeof from !== "string" || typeof to !== "string") return null;
  if (from === to || !validIds.has(from) || !validIds.has(to)) return null;

  const kind = raw.kind as ConnectionKind;
  const spec = CONNECTION_KINDS[kind];
  const length = finiteNumber(raw.lengthM);
  const offset = Array.isArray(raw.routeOffsetMm) && raw.routeOffsetMm.length === 2
    ? raw.routeOffsetMm.map(finiteNumber) : [];
  const routeOffsetMm = offset[0] !== undefined && offset[1] !== undefined
    ? clampToTable(offset[0], offset[1]) : undefined;
  // only the kind's own index is read: a cable has no refractive index
  const index = finiteNumber(raw[spec.index.key]);
  return {
    id: raw.id,
    kind,
    from,
    to,
    color: cssColor(raw.color, spec.color),
    ...(labelText(raw.label) !== undefined ? { label: labelText(raw.label) } : {}),
    ...(routeOffsetMm ? { routeOffsetMm } : {}),
    ...(length !== undefined ? { lengthM: clamp(length, CONNECTION_LENGTH_RANGE_M) } : {}),
    ...(index !== undefined ? { [spec.index.key]: clamp(index, spec.index.range) } : {}),
  };
}

/**
 * Accepts anything (a dropped file, a localStorage blob) and returns a scene
 * or null. Unknown component types and dangling beam references are dropped
 * rather than throwing — a partially readable setup beats an error dialog.
 * Setups from before version 3 have no connections and open with none;
 * those from before version 4 have no hidden beams and open with every beam shown;
 * those from before version 5 have no frames and open with none;
 * those from before version 6 open with every frame filled;
 * those from before version 7 saved each frame as a centre and a size, and
 * open with that rectangle's corners;
 * those from before version 9 open with every frame's fill at the faint default;
 * those from before version 10 saved a part with a port by its body's centre,
 * and open with it moved to its port, exactly where it was;
 * those from before version 11 open with labels at their standard size;
 * those from before version 12 have no groups and open with none;
 * those from before version 13 open with every sample on its stage;
 * those from before version 15 have no standalone translation stages or mounts;
 * those from before version 16 draw every standalone stage with XY axes.
 * Version 25 adds optional route offsets; missing offsets retain the automatic route.
 * Version 26 adds a laser's beam waist, wavelength, M² and waist position; older lasers
 * open with the defaults, a 0.5 mm waist at the output face at 780 nm.
 * Version 27 adds the one-part periscope, with its rise and turn; older files have none.
 * Version 28 adds the Monitor, which has no fields of its own; older files have none.
 * Version 29 adds a laser's `on` and `powerMw`; older lasers open on, with no power set.
 * Version 30 adds the Setup's `beamSize`; older files draw traced light at the default, ×4.
 * Version 33 adds the Setup's `slides`; older files have none.
 * Version 34 adds a slide's `layout`; older slides all show the setup.
 * Version 35 adds a slide's `pictures`; older slides have none.
 * Version 36 adds the split layouts and `setupHalf`; older slides have neither.
 * Version 37 adds `depth` and `turn` to a slide's texts and pictures; older ones are upright, in front of everything.
 * Version 38 adds `slideFont`, the font of the talk's words; older talks are in Gillius.
 * Version 39 adds a slide's `secondView`; older slides show the setup once at most.
 * Version 40 reads Markdown in a slide's texts; older ones get a backslash before signs that would change how they look.
 */
const upgradedScenes = new WeakSet<BuilderSceneData>();

export function wasUpgraded(scene: BuilderSceneData): boolean {
  return upgradedScenes.has(scene);
}

export function carryUpgrade(source: BuilderSceneData, next: BuilderSceneData): BuilderSceneData {
  if (wasUpgraded(source)) upgradedScenes.add(next);
  return next;
}

export function parseScene(value: unknown): BuilderSceneData | null {
  if (!value || typeof value !== "object") return null;
  const schema = migrateSceneSchema(value as Record<string, unknown>);
  if (!schema.ok) return null;
  const raw = schema.scene;
  if (!Array.isArray(raw.components)) return null;

  const version = finiteNumber(raw.version) ?? 1;
  const legacy = version < 19 ? migrateLegacyPeriscopes(raw) : { setup: raw, aims: new Map<string, string>() };
  const components = (legacy.setup.components as unknown[])
    .map((component) => parseComponent(component, version))
    .filter((component): component is BuilderComponent => component !== null);

  const ids = new Set(components.map((component) => component.id));
  const beamStopIds = new Set(components.filter((part) => part.type !== "translation-stage").map((part) => part.id));
  const parsedBeams = Array.isArray(raw.beams)
    ? raw.beams
        .map((beam) => parseBeam(beam, beamStopIds, version))
        .filter((beam): beam is Beam => beam !== null)
    : [];
  const beams = version < 20 ? migrateBeamBranches(parsedBeams) : validBeamParents(parsedBeams);
  const connections = Array.isArray(raw.connections)
    ? raw.connections
        .map((connection) => parseConnection(connection, ids))
        .filter((connection): connection is Connection => connection !== null)
    : [];

  const frames = Array.isArray(raw.frames)
    ? raw.frames.map((frame) => parseFrame(frame, version)).filter((frame): frame is Frame => frame !== null)
    : [];

  const memberIds = new Set([...ids, ...frames.map((frame) => frame.id)]);
  const groups = Array.isArray(legacy.setup.groups)
    ? legacy.setup.groups
        .map((group) => parseGroup(group, memberIds))
        .filter((group): group is Group => group !== null)
        .slice(0, GROUP_LIMIT)
    : [];

  const labelScale = parseLabelScale(raw.labelScale);
  const beamSize = version >= 30 ? parseBeamSize(raw.beamSize) : undefined;

  const slides = version >= 33 ? parseSlides(raw.slides, version < 40) : [];
  const slideFont = SLIDE_FONTS.slice(1).find((font) => font === raw.slideFont);

  const scene = settleStageMounts(null, settleHosts({
      version: SCENE_VERSION,
      components,
      beams,
      connections,
      frames,
      groups,
      ...(labelScale !== undefined ? { labelScale } : {}),
      ...(beamSize !== undefined ? { beamSize } : {}),
      ...(slides.length ? { slides } : {}),
      ...(slides.length && slideFont ? { slideFont } : {}),
    }));
  if (version >= 19) return scene;
  if (version === 18) {
    const migrated = applyAims(scene, legacy.aims);
    upgradedScenes.add(migrated);
    return migrated;
  }
  const angled = settleAngles(scene);
  const moved = version < 10 ? settleAngles(movedToPorts(angled)) : angled;
  const migrated = applyAims(migrateAims(moved), legacy.aims);
  upgradedScenes.add(migrated);
  return migrated;
}

function migrateAims(scene: BuilderSceneData): BuilderSceneData {
  const aims = new Map<string, string>();
  const kinds = new Map(scene.components.map((component) => [component.id, component.type]));
  for (const beam of scene.beams) {
    for (let index = 0; index < beam.path.length - 1; index++) {
      const id = beam.path[index];
      if ((kinds.get(id) === "mirror-mount" || kinds.get(id) === "beam-splitter") && !aims.has(id)) {
        aims.set(id, beam.path[index + 1]);
      }
    }
  }
  if (aims.size === 0) return scene;
  return { ...scene, components: scene.components.map((component) => {
    const aim = aims.get(component.id);
    if (!aim) return component;
    const { mountStage, ...beforeMount } = component;
    return mountStage === undefined ? { ...component, aim } : { ...beforeMount, aim, mountStage };
  }) };
}

function applyAims(scene: BuilderSceneData, aims: Map<string, string>): BuilderSceneData {
  if (aims.size === 0) return scene;
  return { ...scene, components: scene.components.map((component) => aims.has(component.id)
    ? { ...component, aim: aims.get(component.id) }
    : component) };
}

/**
 * A group, its members kept to the ids of parts and frames in the setup, each
 * once; a group left with no members still opens.
 */
function parseGroup(value: unknown, memberIds: Set<string>): Group | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string") return null;
  const members = Array.isArray(raw.members)
    ? [...new Set(raw.members.filter((id): id is string => typeof id === "string" && memberIds.has(id)))]
    : [];
  return {
    id: raw.id,
    name: labelText(raw.name)?.trim() || "Group",
    color: cssColor(raw.color, BEAM_COLORS[0]),
    ...(raw.hidden === true ? { hidden: true } : {}),
    ...(raw.faded === true && raw.hidden !== true ? { faded: true } : {}),
    members,
  };
}

/** A label scale held to LABEL_SCALE_RANGE; undefined for a missing one or the standard size, 1. */
export function parseLabelScale(raw: unknown): number | undefined {
  const value = finiteNumber(raw);
  if (value === undefined) return undefined;
  const held = clamp(value, LABEL_SCALE_RANGE);
  return held === 1 ? undefined : held;
}

/** A Beam size held to BEAM_SIZE_RANGE; undefined for a missing one or the default. */
export function parseBeamSize(raw: unknown): number | undefined {
  const value = finiteNumber(raw);
  if (value === undefined) return undefined;
  const held = clamp(value, BEAM_SIZE_RANGE);
  return held === DEFAULT_BEAM_SIZE ? undefined : held;
}

/**
 * Before version 10 a part with a port was saved by its body's centre. Once
 * its angle is settled (a detector turned to its light, as it was drawn),
 * each moves to its port, so it opens exactly where it was; the angles then
 * settle again, unchanged, as a port lies on the line its part is turned along.
 */
function movedToPorts(scene: BuilderSceneData): BuilderSceneData {
  const components = scene.components.map((component) => {
    const [dx, dy, dz] = portShift(component);
    if (dx === 0 && dy === 0 && dz === 0) return component;
    const [x, y, z] = component.position;
    const [px, pz] = clampToTable(x + dx, z + dz);
    return { ...component, position: [px, y + dy, pz] as Vec3 };
  });
  return { ...scene, components };
}

/** A setup as its file's text; `minified` drops the indentation, as a share link does. */
export function serializeScene(scene: BuilderSceneData, { minified = false } = {}): string {
  const components = scene.components.map((component) => ({ ...component, orientation: canonical(component.orientation) }));
  const file: BuilderSceneFile = { ...scene, version: SCENE_VERSION, components, schemaVersion: CURRENT_SCHEMA_VERSION };
  return JSON.stringify(file, null, minified ? undefined : 2);
}

export const EMPTY_SCENE: BuilderSceneData = {
  version: SCENE_VERSION,
  components: [],
  beams: [],
  connections: [],
  frames: [],
  groups: [],
};

// A two-branch layout so the table isn't blank on first load. Saved paths
// give traced branches their colours.
/** Stand hand-written components at their default height. */
function atDefaultHeight(components: BuilderComponent[]): BuilderComponent[] {
  return components.map((component) => ({
    ...component,
    position: [component.position[0], defaultHeight(component.type), component.position[2]],
  }));
}

export const DEFAULT_SCENE: BuilderSceneData = {
  version: SCENE_VERSION,
  components: atDefaultHeight([
    // a laser, spectrometer and photodiode are placed by their ports; the
    // straight route runs from the laser's opening to the spectrometer's.
    { id: "laser-pump", type: "laser-source", position: [-300, 0, -150], orientation: fromYawDeg(0) },
    { id: "waveplate-1", type: "waveplate", position: [-250, 0, -150], orientation: fromYawDeg(0) },
    { id: "pbs-1", type: "beam-splitter", position: [-150, 0, -150], orientation: fromYawDeg(0), aim: "mirror-ref" },
    { id: "lens-1", type: "lens", position: [-25, 0, -150], orientation: fromYawDeg(0), lensShape: "plano-convex", focalLength: 100 },
    { id: "sample-1", type: "sample", position: [100, 0, -150], orientation: fromYawDeg(0) },
    { id: "filter-1", type: "filter", position: [200, 0, -150], orientation: fromYawDeg(0) },
    { id: "spectrometer-1", type: "spectrometer", position: [275, 0, -150], orientation: fromYawDeg(0) },
    { id: "mirror-ref", type: "mirror-mount", position: [-150, 0, 100], orientation: fromYawDeg(45), color: "#dc2626", aim: "pd-ref" },
    { id: "pd-ref", type: "photodiode", position: [150, 0, 100], orientation: fromYawDeg(0) },
  ]),
  beams: [],
  connections: [],
  frames: [],
  groups: [],
};
