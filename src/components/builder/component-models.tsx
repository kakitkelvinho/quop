"use client";

import { Edges, Html, RoundedBox as DreiRoundedBox } from "@react-three/drei";
import {
  CatmullRomCurve3,
  DoubleSide,
  ExtrudeGeometry,
  Mesh,
  MeshPhysicalMaterial,
  Path,
  Quaternion,
  Shape,
  Vector2,
  Vector3,
  type Group,
  type Material,
  type Side,
} from "three";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
  type ComponentProps,
} from "react";
import { useThree, type ThreeEvent } from "@react-three/fiber";

import type { ScenePalette } from "@/components/builder/scene-theme";
import { BlockSymbolFaces } from "@/components/builder/block-symbol";
import { LABEL_FOOT_NAME } from "@/components/builder/label-foot";
import { MONITOR_CARD_RADIUS_MM } from "@/components/builder/monitor";
import { periscopeSurfaces } from "@/components/builder/component-surfaces";
import { componentStandMatrix } from "@/components/builder/component-stand";
import { MIRROR_FRAME_ARM_MM, MIRROR_FRAME_HALF_MM, MIRROR_FRAME_BEVEL_MM, MIRROR_FRAME_DEPTH_MM, MIRROR_FRAME_X_MM, mirrorSupport } from "@/components/builder/mirror-support";
import { fromYawDeg, type Quat } from "@/components/builder/quaternion";
import { TabletopLabel } from "@/components/builder/tabletop-labels";
import { HalEye, TraceRing } from "@/components/builder/theme-space-parts";
import {
  CAVITY_LENGTH_RANGE_MM,
  DEFAULT_BLOCK_COLOR,
  DEFAULT_MOUNT_COLOR,
  DEFAULT_OBJECTIVE_COLOR,
  DEFAULT_PARTICLE_COLOR,
  DEFAULT_PHOTODIODE_COLOR,
  DEFAULT_SAMPLE_COLOR,
  FOCAL_LENGTH_RANGE_MM,
  OBJECTIVE_LENGTH_RANGE_MM,
  clamp,
  blockSize,
  componentDisplayName,
  componentRadius,
  componentReferenceX,
  componentTop,
  delayArmMm,
  delayRailMm,
  fieldValue,
  laserLengthMm,
  laserLightColor,
  periscopeRiseMm,
  periscopeTurnDeg,
  stageAxes,
  type BuilderComponent,
  type ComponentType,
  type LensShape,
  type StageAxisSelection,
  type BlockSymbol,
  type Vec3,
  yawOf,
} from "@/components/builder/types";
import {
  AOM_CRYSTAL,
  AOM_SMA_RISE_MM,
  CAMERA_DEPTH_MM,
  CAMERA_FRONT_X,
  CAMERA_MOUNT_RING,
  CAMERA_OPENING_RADIUS_MM,
  BEAM_CUBE_EDGE_MM,
  DELAY_DRIVE_MM,
  DELAY_RAIL_DROP_MM,
  EOM_LENGTH,
  EOM_SIDE,
  EOM_SMA_RISE_MM,
  FC_BARREL_LENGTH_MM,
  FC_FLANGE_DEPTH_MM,
  FC_TIP_RADIUS_MM,
  FC_TIP_LENGTH_MM,
  LASER_ARROW,
  laserLayout,
  exposedBarrel,
  OPTIC_DIAMETER_MM,
  PD_CHIP_SIDE_MM,
  PD_RADIUS,
  SPCM_DEPTH_MM,
  SPCM_FACE_X,
  SPCM_JACK_DROP_MM,
  SPCM_JACK_Z_MM,
  SPECTROMETER_BODY_MM,
  SPECTROMETER_PORT,
  SPECTROMETER_PORT_RADIUS_MM,
  TAGGER_DEPTH_MM,
  TAGGER_INPUTS,
  TAGGER_NUT_MM,
  TAGGER_PANEL_MM,
  collimatorStubPoints,
  photodiodeStubPoints,
  taggerInputZ,
} from "@/components/builder/model-dimensions";

const GLASS_BLUE = "#bfe3ff";
const GLASS_CYAN = "#9fd8e0";
const PLATE_AMBER = "#f4e2b0";
const FILTER_TEAL = "#79b5a4";
const EMITTER_RED = "#ff5c5c";
const SAMPLE_COPPER = "#c98a53";
const CERAMIC = "#f2eee6";
const FIBER_JACKET = "#f2c200";
const GOLD = "#d4a93c";
const SENSOR_SILICON = "#2c3a63";
const CRYSTAL_CLEAR = "#dff3f5";
const CRYSTAL_AMBER = "#f3d9a0";
/** the sound wavefronts drawn inside an AOM's crystal */
const ACOUSTIC_TEAL = "#2f7f86";

/** `axis` is the component's height: the model draws its optical centre there. */
type ModelProps = { palette: ScenePalette; color?: string; axis: number };

/**
 * Whether posts are drawn: the view's toggle, read by every post, riser and
 * post adapter. A context rather than a prop so the models don't each thread
 * it through to their `Pillar`.
 */
const PostsVisible = createContext(true);
const SpaceRendering = createContext(false);

const BEVEL_MAX_MM = 0.6;

function RoundedBox({ radius = 0.05, args, ...props }: ComponentProps<typeof DreiRoundedBox>) {
  const space = useContext(SpaceRendering);
  const [widthMm = 1, heightMm = 1, depthMm = 1] = args ?? [];
  const radiusMm = space
    ? Math.max(0.05, Math.min(radius, BEVEL_MAX_MM, Math.min(widthMm, heightMm, depthMm) / 2 - 0.05))
    : radius;
  return <DreiRoundedBox {...props} args={args} radius={radiusMm} />;
}

function componentBodyColor(palette: ScenePalette, color: string | undefined, defaultColor: string): string {
  // Defaults may already be saved in a Setup; resolve them only for rendering (ADR 0001).
  return palette.theme === "space" && (!color || color.toLowerCase() === defaultColor.toLowerCase())
    ? palette.body
    : color ?? defaultColor;
}

function Support({ palette }: { palette: ScenePalette }) {
  return palette.theme === "space"
    ? <meshStandardMaterial color={palette.post} roughness={0.85} metalness={0} />
    : <Enamel color={palette.post} />;
}
const MountedOnStage = createContext<number | null>(null);
const StandTransform = createContext<ReturnType<typeof componentStandMatrix> | null>(null);

function Stand({ children }: { children: ReactNode }) {
  const matrix = useContext(StandTransform);
  return <group name="component-stand" matrix={matrix ?? undefined} matrixAutoUpdate={false}>{children}</group>;
}

/** Glow and the parts inside a host must not catch the pointer. */
const NO_RAYCAST = () => null;

/**
 * Each model is drawn around its component's height (`axis`): a base, a post
 * cut to reach it, then the optic centred on it. Raising a component lengthens
 * the post; the part itself never scales.
 *
 * The hardware drawn here is the lab's own: LIOP-TEC opto-mechanics (STAR /
 * PLANET series kinematic mounts, Optomechanics catalogue 2018). That means
 * rounded-square anodised plates roughly twice the optic across, a bored front
 * plate, and 170-TPI fine-thread adjusters standing proud of the back plate.
 * Dimensions below follow the SR100 (1 inch optic) sample drawing: 49 mm
 * plate, 25.4 mm clear bore. A mirror's mount is drawn from the lab's own
 * LIOP-TEC kinematic mount (photographed on the bench); the rotation mount
 * follows Radiant Dyes. Everything on a post stands on a pedestal pillar.
 */

/** Nominal optic size on this bench, mm — everything is drawn around 1 inch. */
const OPTIC_D = OPTIC_DIAMETER_MM;
/** SR100 plate footprint, mm. Roughly 2x the optic. */
const PLATE = 49;

// ---------------------------------------------------------------------------
// Shared hardware
// ---------------------------------------------------------------------------

/**
 * A rounded square with a central bore, extruded — the front plate of a STAR
 * mount. Built once at module scope: geometry construction needs no GL
 * context, and every mount on the bench shares the same casting.
 */
function boredPlate(size: number, corner: number, bore: number, depth: number) {
  const half = size / 2;
  const shape = new Shape();
  shape.moveTo(-half + corner, -half);
  shape.lineTo(half - corner, -half);
  shape.quadraticCurveTo(half, -half, half, -half + corner);
  shape.lineTo(half, half - corner);
  shape.quadraticCurveTo(half, half, half - corner, half);
  shape.lineTo(-half + corner, half);
  shape.quadraticCurveTo(-half, half, -half, half - corner);
  shape.lineTo(-half, -half + corner);
  shape.quadraticCurveTo(-half, -half, -half + corner, -half);

  const hole = new Path();
  hole.absarc(0, 0, bore / 2, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  return new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 24,
  });
}

/** SR100 front plate: 49 mm square, 25.4 mm clear aperture, 8 mm thick. */
/** Filter holder: smaller plate, square window cut by a generous bore. */
const FILTER_PLATE_GEOMETRY = boredPlate(38, 5, 22, 6);

/** A flat ring, extruded along +z: mount bodies, dials, trap holders. */
function annulus(outerRadius: number, innerRadius: number, depth: number) {
  const shape = new Shape();
  shape.absarc(0, 0, outerRadius, 0, Math.PI * 2, false);
  const hole = new Path();
  hole.absarc(0, 0, innerRadius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 48,
  });
}

const ROTATION_BODY_GEOMETRY = annulus(24, OPTIC_D / 2 + 0.6, 10);
const ROTATION_DIAL_GEOMETRY = annulus(21, OPTIC_D / 2 + 1.2, 3);
const COLLIMATOR_PLATE_GEOMETRY = boredPlate(32, 4, 12, 8);

/** A curve through a fibre stub's points. */
function stubCurve(points: [number, number, number][]) {
  return new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
}
/**
 * Everything that isn't bare steel or glass is drawn as glossy enamel: a
 * dielectric, so its colour stays saturated instead of being darkened by a
 * metallic term, with a tight highlight from the overhead ring lights.
 */
const ENAMEL_ROUGHNESS = 0.18;
const ENAMEL_METALNESS = 0.04;

function Enamel({ color, side }: { color: string; side?: Side }) {
  return (
    <meshStandardMaterial
      color={color}
      roughness={ENAMEL_ROUGHNESS}
      metalness={ENAMEL_METALNESS}
      side={side}
    />
  );
}

/** Mount plates: the anodised colour, carried in enamel. */
function Anodised({ color, side }: { color: string; side?: Side }) {
  return <Enamel color={color} side={side} />;
}

/**
 * Real transmission rather than alpha: the glass refracts what's behind it,
 * its edges pick up the ring lights, and its tint deepens with thickness
 * (attenuation). Coloured optics — waveplates, filters — are dense glass that
 * tints strongly; plain optics carry a faint body tint and a strong clearcoat
 * so a clear cube still reads as a block in front of a dark void.
 *
 * `thickness` sets how far the view behind is shifted, so it should match the
 * part: at the default a 2 mm plate refracts like a cube and pulls the parts
 * around it (a mount's dial ticks) into view as ghosts.
 */
function Glass({
  tint,
  dense = false,
  thickness = 12,
}: {
  tint: string;
  dense?: boolean;
  thickness?: number;
}) {
  return (
    <meshPhysicalMaterial
      color={tint}
      metalness={0}
      roughness={0.03}
      transmission={0.96}
      ior={1.5}
      thickness={thickness}
      attenuationColor={tint}
      attenuationDistance={dense ? 8 : 18}
      specularIntensity={1}
      clearcoat={1}
      clearcoatRoughness={0.02}
      envMapIntensity={2}
    />
  );
}

function Stainless({ palette }: { palette: ScenePalette }) {
  return (
    <meshStandardMaterial
      color={palette.metal}
      roughness={0.3}
      metalness={0.85}
    />
  );
}

/** Knurled hardware stays darker than the optics; screw heads keep brighter steel. */
function Hardware({ palette }: { palette: ScenePalette }) {
  return (
    <meshStandardMaterial
      color={palette.mode === "dark" ? "#6b727e" : "#a7aeb8"}
      roughness={0.42}
      metalness={0.75}
    />
  );
}

/** A thinner Space pillar keeps the support subordinate to the optic (SHADING.md). */
const PILLAR_RADIUS = 9;
const PILLAR_BASE_HEIGHT = 6;

function Pillar({ palette, top }: { palette: ScenePalette; top: number }) {
  const mountedHeight = useContext(MountedOnStage);
  const mounted = mountedHeight !== null;
  const base = mountedHeight ?? PILLAR_BASE_HEIGHT;
  const length = Math.max(1, top - base);
  const radiusMm = palette.theme === "space" ? 5 : PILLAR_RADIUS;
  if (!useContext(PostsVisible)) return null;
  return (
    <group>
      {!mounted ? <mesh name={LABEL_FOOT_NAME} position={[0, PILLAR_BASE_HEIGHT / 2, 0]}>
        <cylinderGeometry args={[13, 14.5, PILLAR_BASE_HEIGHT, 36]} />
        <Support palette={palette} />
      </mesh> : null}
      <mesh name={mounted ? LABEL_FOOT_NAME : ""} position={[0, base + length / 2, 0]}>
        <cylinderGeometry args={[radiusMm, radiusMm, length, 32]} />
        <Support palette={palette} />
      </mesh>
    </group>
  );
}

/**
 * A lens stands on a slim rod with a small pedestal instead: a holder would
 * hide the glass, and the rod still makes the height read as a post.
 */
function SlimRod({ palette, top }: { palette: ScenePalette; top: number }) {
  const mountedHeight = useContext(MountedOnStage);
  const mounted = mountedHeight !== null;
  const base = mountedHeight ?? 0;
  const radiusMm = palette.theme === "space" ? 2.5 : 3;
  if (!useContext(PostsVisible)) return null;
  return (
    <group>
      {!mounted ? <mesh name={LABEL_FOOT_NAME} position={[0, 2.5, 0]}>
        <cylinderGeometry args={[9.5, 11, 5, 28]} />
        {palette.theme === "space" ? <Support palette={palette} /> : <Hardware palette={palette} />}
      </mesh> : null}
      <mesh name={mounted ? LABEL_FOOT_NAME : ""} position={[0, (base + top) / 2, 0]}>
        <cylinderGeometry args={[radiusMm, radiusMm, Math.max(1, top - base), 16]} />
        {palette.theme === "space" ? <Support palette={palette} /> : <Hardware palette={palette} />}
      </mesh>
      {/* the collar that grips the lens edge */}
      <mesh position={[0, top - 2, 0]}>
        <cylinderGeometry args={[4.6, 4.6, 6, 16]} />
        <Stainless palette={palette} />
      </mesh>
    </group>
  );
}

/**
 * A generic compact translation stage, the kind an objective or a sample
 * stands on: a square of black-anodised plates stacked on a base, one carriage
 * per axis, and a silver micrometer head for each. X and Y push out of two
 * perpendicular sides at the height of the carriage they drive; a third (Z)
 * carriage adds a plate and a micrometer standing upright on a corner. The top
 * plate carries a tapped-hole pattern and a centre hole, which is where the
 * post above it is screwed in. Schematic, not a catalogue part.
 *
 * The stage stands on the table at the model's origin; `stageHeight` is how
 * tall it is, so a model can run its post from there up to the optic. It is
 * hardware under the part, so the posts toggle hides it with the posts.
 */
const STAGE_SIZE = 44;
const STAGE_BASE_MM = 5;
const STAGE_PLATE_MM = 9;
const STAGE_HOLE_PITCH = 15;

export type StageAxes = 2 | 3;

/** How tall a stage with this many axes stands, mm: base plus one plate per axis. */
export function stageHeight(axes: 1 | StageAxes): number {
  return STAGE_BASE_MM + axes * STAGE_PLATE_MM;
}

function standaloneStageHeight(stage: BuilderComponent): number {
  return stageHeight(stageAxes(stage).length as 1 | StageAxes);
}

/**
 * A micrometer head along local +x from its mounting face: a stainless
 * sleeve, then the knurled thimble and a small ratchet cap. Turned by the
 * caller to point out of the side it drives.
 */
function Micrometer({ palette }: { palette: ScenePalette }) {
  return (
    <group>
      <mesh position={[3, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[4.2, 4.2, 6, 20]} />
        <Hardware palette={palette} />
      </mesh>
      <mesh position={[11, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[3, 3, 10, 18]} />
        <Stainless palette={palette} />
      </mesh>
      {/* the thimble: flat-shaded facets read as knurling, like the mounts' knobs */}
      <mesh position={[20.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[5, 5, 9, 28]} />
        <meshStandardMaterial color={palette.metal} roughness={0.35} metalness={0.85} flatShading />
      </mesh>
      <mesh position={[26.5, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[3, 3.4, 3, 18]} />
        <Stainless palette={palette} />
      </mesh>
    </group>
  );
}

/**
 * A stage's plates: the part's stage colour, or the theme's (`palette.stage`).
 * Satin rather than glossy, and only lightly metallic, so a lifted night grey
 * stays grey instead of mirroring the dark backdrop.
 */
function StageFinish({ color }: { color: string }) {
  return <meshStandardMaterial color={color} roughness={0.5} metalness={0.25} />;
}

/** The bearing seam between two plates: a light line, proud of the plates' rounded edges. */
function StageSeam({ palette }: { palette: ScenePalette }) {
  return <meshStandardMaterial color={palette.stageSeam} roughness={0.35} metalness={0.5} />;
}

function TranslationStage({ palette, axes, color, standalone = false }: { palette: ScenePalette; axes: StageAxes | StageAxisSelection; color: string; standalone?: boolean }) {
  const posts = useContext(PostsVisible);
  if (!posts && !standalone) return null;
  const enabled = typeof axes === "number" ? (axes === 2 ? "xy" : "xyz") : axes;
  const half = STAGE_SIZE / 2;
  const top = stageHeight(enabled.length as 1 | StageAxes);
  // carriage n (0 = X, 1 = Y, 2 = Z) sits on the base, one plate above another
  const carriageY = (index: number) => STAGE_BASE_MM + (index + 0.5) * STAGE_PLATE_MM;
  return (
    <group>
      <RoundedBox
        name={LABEL_FOOT_NAME}
        args={[STAGE_SIZE + 6, STAGE_BASE_MM, STAGE_SIZE + 6]}
        radius={1.5}
        smoothness={2}
        position={[0, STAGE_BASE_MM / 2, 0]}
      >
        <StageFinish color={color} />
      </RoundedBox>
      {Array.from({ length: enabled.length }, (_, index) => (
        <RoundedBox
          key={index}
          args={[STAGE_SIZE, STAGE_PLATE_MM - 0.8, STAGE_SIZE]}
          radius={1.5}
          smoothness={2}
          position={[0, carriageY(index) + 0.4, 0]}
        >
          <StageFinish color={color} />
        </RoundedBox>
      ))}
      {/* the bearing gap under each carriage: a bright seam that splits the stack into plates */}
      {Array.from({ length: enabled.length }, (_, index) => (
        <mesh key={`seam${index}`} position={[0, STAGE_BASE_MM + index * STAGE_PLATE_MM + 0.4, 0]}>
          <boxGeometry args={[STAGE_SIZE - 0.6, 0.8, STAGE_SIZE - 0.6]} />
          <StageSeam palette={palette} />
        </mesh>
      ))}
      {/* the top plate's tapped holes and centre hole */}
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh
            key={`hole${sx}${sz}`}
            position={[sx * STAGE_HOLE_PITCH, top + 0.05, sz * STAGE_HOLE_PITCH]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <circleGeometry args={[1.8, 14]} />
            <meshBasicMaterial userData={{ blueprintDetail: true }} color="#0b0d10" />
          </mesh>
        )),
      )}
      <mesh position={[0, top + 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[5.5, 8, 28]} />
        <meshBasicMaterial userData={{ blueprintDetail: true }} color="#0b0d10" />
      </mesh>
      {/* X out of the -x side, Y out of the +z side, each at its own carriage */}
      {enabled.includes("x") ? <group position={[-half, carriageY(enabled.indexOf("x")), 4]} rotation={[0, Math.PI, 0]}>
        <Micrometer palette={palette} />
      </group> : null}
      {enabled.includes("y") ? <group position={[-4, carriageY(enabled.indexOf("y")), half]} rotation={[0, -Math.PI / 2, 0]}>
        <Micrometer palette={palette} />
      </group> : null}
      {enabled.includes("z") ? (
        // Z stands upright on a corner, away from the post in the middle
        <group position={[half - 7, top, -(half - 7)]} rotation={[0, 0, Math.PI / 2]}>
          <Micrometer palette={palette} />
        </group>
      ) : null}
    </group>
  );
}

/**
 * The post a part stands on above its stage: a plain rod screwed into the
 * stage's centre hole, up to `top`. Thinner than a pillar, as a short post on
 * a stage is.
 */
const STAGE_POST_RADIUS = 5.5;

function StagePost({ palette, from, top }: { palette: ScenePalette; from: number; top: number }) {
  if (!useContext(PostsVisible) || top <= from) return null;
  const radiusMm = palette.theme === "space" ? 3.5 : STAGE_POST_RADIUS;
  return (
    <mesh position={[0, (from + top) / 2, 0]}>
      <cylinderGeometry args={[radiusMm, radiusMm, top - from, 24]} />
      <Support palette={palette} />
    </mesh>
  );
}

/**
 * A part on a stage: the stage on the table, and a post from its top to
 * `top`. Too low for the stage to fit under, the part falls back to a plain
 * pillar (`fallback`), so every height a part could be saved at still draws.
 */
function StageBase({
  palette,
  axes,
  color,
  top,
  fallback,
}: {
  palette: ScenePalette;
  axes: StageAxes;
  /** the stage's plates */
  color: string;
  top: number;
  fallback: ReactNode;
}) {
  const mountedHeight = useContext(MountedOnStage);
  if (mountedHeight !== null) return <StagePost palette={palette} from={mountedHeight} top={top} />;
  const from = stageHeight(axes);
  if (top < from) return <>{fallback}</>;
  return (
    <group>
      <TranslationStage palette={palette} axes={axes} color={color} />
      <StagePost palette={palette} from={from} top={top} />
    </group>
  );
}

// ---------------------------------------------------------------------------
// Components
// ---------------------------------------------------------------------------

/** thickness of the laser's mounting plates, along the laser */
const LASER_FOOT_MM = 6;

/** how far in from each end of the head its mounting plates sit; 14 puts them at ±34 on the default head */
const LASER_FOOT_INSET_MM = 14;

/** `on` false: the emitter goes dark, like a closed shutter (#463) */
function LaserSource({ palette, axis, light, length, on }: ModelProps & { light: string; length: number; on: boolean }) {
  const posts = useContext(PostsVisible);
  if (palette.theme === "space") return <SpaceLaser palette={palette} axis={axis} light={on ? light : LASER_OFF_COLOR} length={length} />;
  const feet = Math.max(1, axis - 18);
  const { frontX, faceX, arrowX } = laserLayout(length);
  const emitter = exposedBarrel(frontX, faceX, 7, 7);
  // a short head keeps its plates apart and under it
  const footX = Math.max(LASER_FOOT_MM, length / 2 - LASER_FOOT_INSET_MM);
  return (
    <group>
      {/* head sits on two thin plates across its width, like mounting
          brackets; raising the laser lengthens them */}
      <Stand>{posts
        ? [-footX, footX].map((x) => (
            <Bevelled args={[LASER_FOOT_MM, feet, 40]} radiusMm={1.5} key={x} position={[x, feet / 2, 0]}>
              <Support palette={palette} />
            </Bevelled>
          ))
        : null}</Stand>
      <RoundedBox
        args={[length, 40, 40]}
        radius={3}
        smoothness={3}
        position={[0, axis, 0]}
      >
        <Enamel color={palette.body} />
      </RoundedBox>
      <mesh position={[emitter.xMm, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[emitter.radiusAtNegativeX, emitter.radiusAtPositiveX, emitter.lengthMm, 22]} />
        <meshStandardMaterial
          color={on ? EMITTER_RED : LASER_OFF_COLOR}
          emissive={EMITTER_RED}
          emissiveIntensity={on ? 0.6 : 0}
          roughness={ENAMEL_ROUGHNESS}
        />
      </mesh>
      {/* the +x arrow: which way this source fires */}
      <mesh position={[arrowX, axis, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <coneGeometry args={[5, LASER_ARROW.length, 16]} />
        <meshStandardMaterial
          color={EMITTER_RED}
          emissive={EMITTER_RED}
          emissiveIntensity={0.35}
          roughness={ENAMEL_ROUGHNESS}
        />
      </mesh>
    </group>
  );
}

/** a switched-off laser's emitter, or Space's eye */
const LASER_OFF_COLOR = "#24262b";

const SPACE_LASER_RADIUS_MM = 20;
/** the head's rounded shoulder, front and back */
const SPACE_LASER_SHOULDER_MM = 4;
/** the eye's steel bezel, from the head's front to the output face */
const SPACE_LASER_BEZEL_RADIUS_MM = 13;

/**
 * Space's laser: a white enamel cylinder on a heavy plinth, firing from a HAL eye
 * that glows in the beam's colour. Same length and output face as Station's,
 * so it stands and traces the same.
 */
function SpaceLaser({ palette, axis, light, length }: Pick<ModelProps, "palette" | "axis"> & { light: string; length: number }) {
  const posts = useContext(PostsVisible);
  const head = length - 2 * SPACE_LASER_SHOULDER_MM;
  const front = length / 2;
  const bezelLength = laserLayout(length).faceX - front;
  return (
    <group>
      <Stand>{posts ? <LaserPlinth palette={palette} axis={axis} length={length} /> : null}</Stand>
      <group position={[0, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <mesh>
          <cylinderGeometry args={[SPACE_LASER_RADIUS_MM, SPACE_LASER_RADIUS_MM, head, 48]} />
          <Enamel color={palette.body} />
        </mesh>
        {[-1, 1].map((end) => (
          <mesh key={end} position={[0, (end * (head + SPACE_LASER_SHOULDER_MM)) / 2, 0]}>
            <cylinderGeometry
              args={end > 0
                ? [SPACE_LASER_RADIUS_MM - SPACE_LASER_SHOULDER_MM, SPACE_LASER_RADIUS_MM, SPACE_LASER_SHOULDER_MM, 48]
                : [SPACE_LASER_RADIUS_MM, SPACE_LASER_RADIUS_MM - SPACE_LASER_SHOULDER_MM, SPACE_LASER_SHOULDER_MM, 48]}
            />
            <Enamel color={palette.body} />
          </mesh>
        ))}
        <mesh position={[0, -(front + bezelLength / 2), 0]}>
          <cylinderGeometry args={[SPACE_LASER_BEZEL_RADIUS_MM, SPACE_LASER_BEZEL_RADIUS_MM + 1, bezelLength, 48]} />
          <Stainless palette={palette} />
        </mesh>
      </group>
      <HalEye xMm={front + bezelLength + 0.05} yMm={axis} radiusMm={SPACE_LASER_BEZEL_RADIUS_MM - 1} facing={1} iris={light} />
    </group>
  );
}

/**
 * the heavy base's foot plate on the table, and the block above it the head
 * sits down into; each is shorter than the head by the margin shown
 */
const LASER_PLINTH = {
  foot: { shortByMm: 4, widthMm: 58, heightMm: 6 },
  block: { shortByMm: 18, widthMm: 34 },
  /** how far the head sits down into the block */
  cradleMm: 6,
} as const;

/**
 * The Space laser's base: a wide foot plate and a matte off-white block, matching
 * the posts. Raising the laser makes the block taller.
 */
function LaserPlinth({ palette, axis, length }: Pick<ModelProps, "palette" | "axis"> & { length: number }) {
  const { foot: footSpec, block: blockSpec, cradleMm } = LASER_PLINTH;
  const foot = { ...footSpec, lengthMm: length - footSpec.shortByMm };
  const block = { ...blockSpec, lengthMm: length - blockSpec.shortByMm };
  const blockTop = Math.max(foot.heightMm + 2, axis - SPACE_LASER_RADIUS_MM + cradleMm);
  const blockHeight = blockTop - foot.heightMm;
  return (
    <group>
      <group name={LABEL_FOOT_NAME}>
        <Bevelled args={[foot.lengthMm, foot.heightMm, foot.widthMm]} radiusMm={2} position={[0, foot.heightMm / 2, 0]}>
          <Support palette={palette} />
        </Bevelled>
      </group>
      <Bevelled args={[block.lengthMm, blockHeight, block.widthMm]} radiusMm={4} position={[0, foot.heightMm + blockHeight / 2, 0]}>
        <Support palette={palette} />
      </Bevelled>
    </group>
  );
}

/**
 * A box with its edges rounded off, so no corner reads as a knife edge. The
 * radius is held under half the thinnest side, which a rounded box needs.
 */
function Bevelled({
  args,
  radiusMm,
  position,
  rotation,
  children,
}: {
  args: Vec3 | readonly [number, number, number];
  radiusMm: number;
  position?: Vec3;
  rotation?: Vec3;
  children: ReactNode;
}) {
  const radius = Math.min(radiusMm, Math.min(...args) / 2 - 0.05);
  return (
    <RoundedBox args={[...args] as Vec3} radius={Math.max(0.05, radius)} smoothness={2} position={position} rotation={rotation}>
      {children}
    </RoundedBox>
  );
}

/**
 * Front plate: black anodised, 49 mm square with two opposite corners cut
 * off, and a plain 1-inch bore the mirror sits in.
 */
function chamferedPlate(size: number, chamfer: number, bore: number, depth: number) {
  const half = size / 2;
  const r = 2;
  const shape = new Shape();
  shape.moveTo(-half + chamfer, -half);
  shape.lineTo(half - r, -half);
  shape.quadraticCurveTo(half, -half, half, -half + r);
  shape.lineTo(half, half - chamfer);
  shape.lineTo(half - chamfer, half);
  shape.lineTo(-half + r, half);
  shape.quadraticCurveTo(-half, half, -half, half - r);
  shape.lineTo(-half, -half + chamfer);
  shape.closePath();
  const hole = new Path();
  hole.absarc(0, 0, bore / 2, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.8,
    bevelSize: 0.8,
    bevelSegments: 2,
    curveSegments: 32,
  });
}

/** Back frame: an L of anodised aluminium down one side and along the bottom. */
function lFrame(size: number, arm: number, depth: number) {
  const half = size / 2;
  const shape = new Shape();
  shape.moveTo(-half, -half);
  shape.lineTo(half, -half);
  shape.lineTo(half, half);
  shape.lineTo(half - arm, half);
  shape.lineTo(half - arm, -half + arm);
  shape.lineTo(-half, -half + arm);
  shape.closePath();
  return new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: LIOP_FRAME_BEVEL,
    bevelSize: LIOP_FRAME_BEVEL,
    bevelSegments: 3,
  });
}

const LIOP_FRONT_GEOMETRY = chamferedPlate(PLATE - 2, 7, OPTIC_D + 1, 7);
const LIOP_FRAME_ARM = MIRROR_FRAME_ARM_MM;
const LIOP_FRAME_HALF = MIRROR_FRAME_HALF_MM;
const LIOP_FRAME_BEVEL = MIRROR_FRAME_BEVEL_MM;
const LIOP_FRAME_GEOMETRY = lFrame(2 * LIOP_FRAME_HALF, LIOP_FRAME_ARM, MIRROR_FRAME_DEPTH_MM);
const MIRROR_BOW = 60;
const MIRROR_CAP = Math.asin((OPTIC_D / 2 - 1.1) / MIRROR_BOW);

/** A black knurled knob on a stainless shaft, pointing out the back (-x). */
function KnurledKnob({
  palette,
  position,
}: {
  palette: ScenePalette;
  position: [number, number, number];
}) {
  return (
    <group position={position}>
      <mesh position={[-3, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[2.4, 2.4, 6, 12]} />
        <Stainless palette={palette} />
      </mesh>
      {/* 28 flat-shaded facets read as knurling from bench distance */}
      <mesh position={[-10, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[6, 6, 8, 28]} />
        <meshStandardMaterial
          color={palette.anodise}
          roughness={0.55}
          metalness={0.3}
          flatShading
        />
      </mesh>
    </group>
  );
}

/**
 * The lab's LIOP-TEC kinematic mirror mount, as photographed on the bench: a
 * black front plate holding the mirror, an L-shaped frame behind it in the
 * mount colour, and two black knurled adjusters out the back.
 */
function MirrorMount({ palette, color, axis, orientation, post = true }: ModelProps & { orientation: Quat; post?: boolean }) {
  const frame = componentBodyColor(palette, color, DEFAULT_MOUNT_COLOR);
  const corner = LIOP_FRAME_HALF - LIOP_FRAME_ARM / 2;
  const support = mirrorSupport(orientation, axis);
  const posts = useContext(PostsVisible);
  const arm = new Vector3(...support.mountContactMm).sub(new Vector3(...support.topMm));
  const armTurn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), arm.clone().normalize());
  const mountedHeight = useContext(MountedOnStage);
  const stageArm = new Vector3(support.topMm[0], 0, support.topMm[2]);
  return (
    <group>
      <Stand>{post && posts ? <>
        <group position={[support.topMm[0], 0, support.topMm[2]]}>
          <Pillar palette={palette} top={support.topMm[1]} />
        </group>
        {support.joint ? <>
          {mountedHeight !== null ? <mesh
            position={[stageArm.x / 2, mountedHeight, stageArm.z / 2]}
            quaternion={new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), stageArm.clone().normalize())}
          >
            <cylinderGeometry args={[5, 5, stageArm.length(), 16]} />
            <Support palette={palette} />
          </mesh> : null}
          <mesh name="mirror-support-arm" position={new Vector3(...support.topMm).addScaledVector(arm, 0.5)} quaternion={armTurn}>
            <cylinderGeometry args={[3, 3, arm.length(), 16]} />
            <Support palette={palette} />
          </mesh>
          <mesh position={support.topMm}>
            <sphereGeometry args={[6, 16, 12]} />
            <Support palette={palette} />
          </mesh>
          <mesh name="mirror-support-swivel" position={support.mountContactMm}>
            <sphereGeometry args={[4, 16, 12]} />
            <Hardware palette={palette} />
          </mesh>
        </> : null}
      </> : null}</Stand>
      {/* front plate, x = +4 .. -3 */}
      <mesh
        geometry={LIOP_FRONT_GEOMETRY}
        position={[4, axis, 0]}
        rotation={[0, -Math.PI / 2, 0]}
      >
        <meshStandardMaterial
          color={palette.anodise}
          roughness={0.5}
          metalness={0.35}
        />
      </mesh>
      {/* the L frame behind it, in the mount colour, satin anodised */}
      <mesh
        geometry={LIOP_FRAME_GEOMETRY}
        position={[MIRROR_FRAME_X_MM, axis, 0]}
        rotation={[0, -Math.PI / 2, 0]}
      >
        <meshStandardMaterial color={frame} roughness={0.36} metalness={0.4} />
      </mesh>
      {/* the two adjusters: top of the upright arm, far end of the bottom arm */}
      <KnurledKnob palette={palette} position={[-17, axis + corner, corner]} />
      <KnurledKnob palette={palette} position={[-17, axis - corner, -corner]} />
      {/* the mirror: a green-edged substrate in the bore, and a silvered face
          bowed very slightly (R = 60 mm) so it catches the ring lights across
          its width instead of reflecting one flat grey */}
      <mesh position={[0.2, axis, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[OPTIC_D / 2, OPTIC_D / 2, 5, 48]} />
        {/* side and front: the green substrate; back: plain ground glass */}
        {[0, 1].map((slot) => (
          <meshStandardMaterial
            key={slot}
            attach={`material-${slot}`}
            color="#9fe6b4"
            emissive="#3fbf6a"
            emissiveIntensity={0.6}
            roughness={0.15}
            metalness={0}
          />
        ))}
        <meshStandardMaterial
          attach="material-2"
          color="#c9ced6"
          roughness={0.6}
          metalness={0.2}
        />
      </mesh>
      <mesh
        position={[4 - MIRROR_BOW, axis, 0]}
        rotation={[0, 0, -Math.PI / 2]}
      >
        <sphereGeometry
          args={[MIRROR_BOW, 48, 8, 0, Math.PI * 2, 0, MIRROR_CAP]}
        />
        <meshStandardMaterial
          color="#ffffff"
          roughness={0.04}
          metalness={1}
          envMapIntensity={3.2}
        />
      </mesh>
      {/* the substrate's edge, lit through the glass: a thin green ring */}
      <mesh position={[3.6, axis, 0]} rotation={[0, Math.PI / 2, 0]}>
        <ringGeometry args={[OPTIC_D / 2 - 1.1, OPTIC_D / 2, 48]} />
        <meshBasicMaterial userData={{ blueprintDetail: true }} color="#7de8a0" toneMapped={false} />
      </mesh>
    </group>
  );
}

/**
 * An RS99-style periscope: one upright post beside the light, a clamp on it at
 * each mirror's height, and a 1" mirror in a cell on each clamp's arm. The
 * mirrors are drawn from the surfaces the trace uses, so what is drawn is
 * what reflects. The post stands to the side (local −z), clear of the light
 * coming in along +x; the top clamp sits a little under its mirror so light
 * leaving that way passes over it.
 */
const PERISCOPE_POST_OFFSET_MM = 32;
const PERISCOPE_TOP_CLAMP_DROP_MM = 16;
const PERISCOPE_CLAMP_MM = 14;
const PERISCOPE_CELL_REACH_MM = OPTIC_D / 2 + 2;
const Y_AXIS = new Vector3(0, 1, 0);
const Z_AXIS = new Vector3(0, 0, 1);

function Periscope({ palette, color, axis, riseMm, turnDeg }: ModelProps & { riseMm: number; turnDeg: number }) {
  const clampColor = componentBodyColor(palette, color, DEFAULT_MOUNT_COLOR);
  const mirrors = useMemo(() => periscopeSurfaces(riseMm, turnDeg).map((surface) => ({
    height: axis + surface.positionMm[1],
    normal: surface.normal,
    turn: new Quaternion().setFromUnitVectors(Y_AXIS, new Vector3(...surface.normal)),
    ring: new Quaternion().setFromUnitVectors(Z_AXIS, new Vector3(...surface.normal)),
  })), [axis, riseMm, turnDeg]);
  const higher = Math.max(...mirrors.map(({ height }) => height));
  const clampHeight = (height: number) => height === higher ? height - PERISCOPE_TOP_CLAMP_DROP_MM : height;
  const armLength = PERISCOPE_POST_OFFSET_MM - PERISCOPE_CELL_REACH_MM;
  return (
    <group>
      <Stand><group position={[0, 0, -PERISCOPE_POST_OFFSET_MM]}>
        <Pillar palette={palette} top={clampHeight(higher) + PERISCOPE_CLAMP_MM / 2} />
      </group></Stand>
      {mirrors.map(({ height, normal, turn, ring }) => (
        <group key={height}>
          <mesh position={[0, clampHeight(height), -PERISCOPE_POST_OFFSET_MM]}>
            <cylinderGeometry args={[palette.theme === "space" ? 8 : 13, palette.theme === "space" ? 8 : 13, PERISCOPE_CLAMP_MM, 32]} />
            <meshStandardMaterial color={clampColor} roughness={0.36} metalness={0.4} />
          </mesh>
          <mesh position={[0, clampHeight(height), -PERISCOPE_POST_OFFSET_MM + armLength / 2]}>
            <boxGeometry args={[10, 8, armLength]} />
            <meshStandardMaterial color={clampColor} roughness={0.36} metalness={0.4} />
          </mesh>
          {/* the cell behind the mirror, then the mirror: its face toward the light (+y of
              the cylinder, along the normal), a green substrate edge as on a Mirror, ground glass behind */}
          <mesh position={[-normal[0] * 4, height - normal[1] * 4, -normal[2] * 4]} quaternion={turn}>
            <cylinderGeometry args={[OPTIC_D / 2 + 3, OPTIC_D / 2 + 3, 3, 40]} />
            <meshStandardMaterial color={palette.anodise} roughness={0.5} metalness={0.35} />
          </mesh>
          <mesh position={[-normal[0] * 1.5, height - normal[1] * 1.5, -normal[2] * 1.5]} quaternion={turn}>
            <cylinderGeometry args={[OPTIC_D / 2, OPTIC_D / 2, 3, 40]} />
            <meshStandardMaterial attach="material-0" color="#9fe6b4" emissive="#3fbf6a" emissiveIntensity={0.6} roughness={0.15} metalness={0} />
            <meshStandardMaterial attach="material-1" color="#ffffff" roughness={0.04} metalness={1} envMapIntensity={3.2} />
            <meshStandardMaterial attach="material-2" color="#c9ced6" roughness={0.6} metalness={0.2} />
          </mesh>
          <mesh position={[0, height, 0]} quaternion={ring}>
            <torusGeometry args={[OPTIC_D / 2 - 0.5, 0.6, 6, 48]} />
            <meshBasicMaterial userData={{ blueprintDetail: true }} color="#7de8a0" toneMapped={false} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * A free-space Faraday isolator, after Thorlabs' IO series: a housing
 * (the magnet round the rotator crystal) with a barrel out each end along x,
 * the white arrow on top showing the way light is let through (+x), and the
 * rejection port on its +z side, where the polarizer sends light coming back.
 */
const ISOLATOR_BODY: Vec3 = [40, 34, 32];

function FaradayIsolator({ palette, axis }: ModelProps) {
  const [length, height, width] = ISOLATOR_BODY;
  const top = axis + height / 2;
  const body = palette.theme === "space" ? palette.body : palette.anodise;
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - height / 2 - 4} /></Stand>
      <RoundedBox args={[length - 6, 4, width - 4]} radius={1.5} smoothness={2} position={[0, axis - height / 2 - 2, 0]}>
        <Anodised color={palette.anodise} />
      </RoundedBox>
      <RoundedBox args={ISOLATOR_BODY} radius={2} smoothness={3} position={[0, axis, 0]}>
        <meshStandardMaterial color={body} roughness={0.5} metalness={0.35} />
      </RoundedBox>
      {/* the barrels: input polarizer (−x) and output polarizer (+x), each with its aperture */}
      {[-1, 1].map((end) => (
        <group key={end}>
          <mesh position={[end * (length / 2 + 6), axis, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[11, 11, 12, 32]} />
            <meshStandardMaterial color={body} roughness={0.5} metalness={0.35} />
          </mesh>
          <mesh position={[end * (length / 2 + 12.05), axis, 0]} rotation={[0, (end * Math.PI) / 2, 0]}>
            <circleGeometry args={[3.5, 24]} />
            <meshStandardMaterial color="#0b0d10" roughness={0.9} />
          </mesh>
        </group>
      ))}
      {/* the rejection port, on the +z side */}
      <mesh position={[0, axis, width / 2 + 1.5]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[7, 7, 3, 28]} />
        <meshStandardMaterial color={body} roughness={0.5} metalness={0.35} />
      </mesh>
      <mesh position={[0, axis, width / 2 + 3.05]}>
        <circleGeometry args={[3.5, 24]} />
        <meshStandardMaterial color="#0b0d10" roughness={0.9} />
      </mesh>
      {/* the arrow: which way light is let through */}
      <group position={[0, top + 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={NO_RAYCAST}>
        <mesh position={[-3, 0, 0]}>
          <planeGeometry args={[20, 1.6]} />
          <meshBasicMaterial userData={{ blueprintDetail: true }} color="#f4f4f4" toneMapped={false} />
        </mesh>
        <mesh position={[9, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
          <circleGeometry args={[4, 3]} />
          <meshBasicMaterial userData={{ blueprintDetail: true }} color="#f4f4f4" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

function FaradayRotator({ palette, axis }: ModelProps) {
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - 16} /></Stand>
      <mesh position={[0, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[13, 13, 28, 32]} />
        <meshStandardMaterial color={palette.anodise} roughness={0.43} metalness={0.45} />
      </mesh>
      {[-1, 1].map((end) => (
        <mesh key={end} position={[end * 14.1, axis, 0]} rotation={[0, end * Math.PI / 2, 0]}>
          <circleGeometry args={[5, 24]} />
          <meshStandardMaterial color="#366c80" roughness={0.15} metalness={0.2} />
        </mesh>
      ))}
    </group>
  );
}

/** Half the gap between a delay line's two fold mirrors, and so between its beams out and back, mm. */
const DELAY_FOLD_MM = 10;

/**
 * The thumbscrews on either side of a delay line's carriage, the grips its
 * stage is dragged by: each one's middle, mm, behind the carriage's mirrors
 * (x), below the beam (y) and out to either side of the rail's middle (±z), its knurled knob's radius and
 * length, and the length of its shank into the carriage.
 */
export const DELAY_KNOB = { x: -5, y: -15, z: 29, radius: 5, length: 7, shank: 2.5 } as const;

/**
 * Two half-inch mirrors at 45°, DELAY_FOLD_MM either side of the middle and
 * backed by an upright plate from `bottom` to just over the beam: a delay
 * line's fold mirrors at its port (facing −x, down the rail), or the V on its
 * carriage (facing +x, back up it), which sends the light across to the other.
 */
function FoldPair({ palette, axis, bottom, facing }: Pick<ModelProps, "palette" | "axis"> & { bottom: number; facing: 1 | -1 }) {
  const top = axis + 20;
  return (
    <group>
      <Bevelled args={[6, top - bottom, 2 * DELAY_FOLD_MM + 26]} radiusMm={1.5} position={[-facing * 9, (top + bottom) / 2, 0]}>
        <meshStandardMaterial color={palette.anodise} roughness={0.5} metalness={0.35} />
      </Bevelled>
      {[-1, 1].map((side) => (
        // each mirror's face looks along its own +x: half way between down the rail and across it
        <group
          key={side}
          position={[0, axis, side * DELAY_FOLD_MM]}
          rotation={[0, facing === -1 ? (-side * 3 * Math.PI) / 4 : (side * Math.PI) / 4, 0]}
        >
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[6.35, 6.35, 3, 28]} />
            <meshStandardMaterial color="#e8eef5" roughness={0.05} metalness={0.95} />
          </mesh>
          <mesh position={[-3, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[8, 8, 3, 28]} />
            <meshStandardMaterial color={palette.anodise} roughness={0.5} metalness={0.35} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * A delay line, standing across the beam line: two fold mirrors at its port
 * (+x end), on the line, turn the light down the rail and back up it, so it
 * leaves along the line it came in on. A carriage on the rail holds a V of two
 * mirrors facing the port, `arm` mm behind it, that sends the light across
 * and back; setting the stage slides the carriage. The rail runs to the
 * carriage's farthest setting, and a drive knob stands at its far end.
 */
/** How far the port's fold-mirror plate stands past the rail's front end (FoldPair's plate, at 9 ± 3), mm. */
const DELAY_PORT_PLATE_MM = 12;

function DelayLine({
  palette,
  axis,
  rail,
  arm,
  light,
}: ModelProps & { rail: number; arm: number; light: string | null }) {
  const front = rail / 2;
  const railY = axis - DELAY_RAIL_DROP_MM;
  const carriageX = front - arm;
  // a short rail stands on one post
  const posts = front > 35 ? [front - 18, -front + 18] : [0];
  return (
    <group>
      {/* the light down the rail, across the carriage's mirrors and back, a glow like a cavity's mode */}
      {light
        ? [
            { radius: 2.4, opacity: 0.28 },
            { radius: 0.9, opacity: 0.75 },
          ].map(({ radius, opacity }) => (
            <group key={radius}>
              {[-DELAY_FOLD_MM, DELAY_FOLD_MM].map((z) => (
                <mesh
                  key={z}
                  position={[(front + carriageX) / 2, axis, z]}
                  rotation={[0, 0, Math.PI / 2]}
                  raycast={NO_RAYCAST}
                >
                  <cylinderGeometry args={[radius, radius, Math.max(0.1, arm), 16]} />
                  <meshBasicMaterial color={light} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
                </mesh>
              ))}
              <mesh position={[carriageX, axis, 0]} rotation={[Math.PI / 2, 0, 0]} raycast={NO_RAYCAST}>
                <cylinderGeometry args={[radius, radius, 2 * DELAY_FOLD_MM, 16]} />
                <meshBasicMaterial color={light} transparent opacity={opacity} depthWrite={false} toneMapped={false} />
              </mesh>
            </group>
          ))
        : null}
      <Stand>{posts.map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <Pillar palette={palette} top={railY - 5} />
        </group>
      ))}</Stand>
      {/* the rail runs on past the port, under the fold mirrors' plate, so the plate stands on it */}
      <Stand><RoundedBox
        args={[rail + DELAY_PORT_PLATE_MM, 10, 34]}
        radius={2}
        smoothness={2}
        position={[DELAY_PORT_PLATE_MM / 2, railY, 0]}
      >
        <Anodised color={palette.anodise} />
      </RoundedBox></Stand>
      {/* the guide on top of the rail */}
      <Stand><Bevelled args={[rail - 8, 2, 12]} radiusMm={1.5} position={[0, railY + 6, 0]}>
        <Hardware palette={palette} />
      </Bevelled></Stand>
      {/* the fold mirrors on the beam line */}
      <group position={[front, 0, 0]}>
        <FoldPair palette={palette} axis={axis} bottom={railY - 5} facing={-1} />
      </group>
      {/* the V of mirrors on the carriage faces the port */}
      <group position={[carriageX, 0, 0]}>
        <FoldPair palette={palette} axis={axis} bottom={railY + 15} facing={1} />
      </group>
      <Stand><group position={[carriageX, 0, 0]}>
        <RoundedBox args={[26, 8, 46]} radius={1} smoothness={2} position={[-5, railY + 11, 0]}>
          <Enamel color={palette.body} />
        </RoundedBox>
        {/* a knurled thumbscrew on each side; dragging either slides the carriage */}
        {[-1, 1].map((side) => (
          <group
            key={side}
            position={[DELAY_KNOB.x, axis + DELAY_KNOB.y, side * DELAY_KNOB.z]}
            rotation={[(side * Math.PI) / 2, 0, 0]}
          >
            <mesh position={[0, -(DELAY_KNOB.length + DELAY_KNOB.shank) / 2, 0]}>
              <cylinderGeometry args={[1.6, 1.6, DELAY_KNOB.shank, 12]} />
              <Hardware palette={palette} />
            </mesh>
            <mesh>
              <cylinderGeometry args={[DELAY_KNOB.radius, DELAY_KNOB.radius, DELAY_KNOB.length, 18]} />
              <meshStandardMaterial color={palette.anodise} roughness={0.6} metalness={0.3} flatShading />
            </mesh>
          </group>
        ))}
      </group></Stand>
      {/* the drive knob at the far end */}
      <Stand><mesh position={[-front - DELAY_DRIVE_MM / 2, railY, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[9, 9, DELAY_DRIVE_MM, 28]} />
        <meshStandardMaterial color={palette.anodise} roughness={0.55} metalness={0.3} flatShading />
      </mesh></Stand>
    </group>
  );
}

const CUBE_COATING_MM = 1.2;

function BeamSplitter({ palette, color, axis }: ModelProps) {
  const mount = componentBodyColor(palette, color, DEFAULT_MOUNT_COLOR);
  const cube = BEAM_CUBE_EDGE_MM;
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - cube / 2 - 6} /></Stand>
      {/* cube platform: a plain anodised plate, the way a PBS actually sits */}
      <RoundedBox
        args={[44, 8, 44]}
        radius={2}
        smoothness={3}
        position={[0, axis - cube / 2 - 4, 0]}
      >
        <Anodised color={mount} />
      </RoundedBox>
      <Bevelled args={[cube, cube, cube]} radiusMm={1} position={[0, axis, 0]}>
        <Glass tint={GLASS_CYAN} />
      </Bevelled>
      {/* the coating on the cemented diagonal, corner to corner; polarizing or
          not, it looks the same. It runs along local x = z, so a beam arriving
          along +x turns to +z. Opaque, because the glass's transmission pass
          leaves transparent objects out, and a little thick so it still reads
          edge-on from top-down. Shortened so its ends stay inside the glass. */}
      <group position={[0, axis, 0]} rotation={[0, -Math.PI / 4, 0]}>
        <mesh>
          <boxGeometry args={[cube * Math.SQRT2 - 2.4, cube - 0.6, CUBE_COATING_MM]} />
          <meshStandardMaterial color="#2a9fb3" roughness={0.15} metalness={0.5} />
        </mesh>
        {/* where the coating meets the top face: a bright hairline corner to
            corner, laid on the glass rather than seen through it (the
            transmission pass blurs one that thin away), so the diagonal
            reads from any side and in either theme */}
        <mesh position={[0, cube / 2 + 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[cube * Math.SQRT2 - 2.4, CUBE_COATING_MM]} />
          <meshBasicMaterial userData={{ blueprintDetail: true }} color="#8ff0ff" toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

/**
 * The lens profile, revolved: a flat or curved face each side of a thin edge.
 * Curvature follows the lensmaker's equation (n = 1.5): a face's real sag is
 * about a²/2R. The sag, not the radius, is exaggerated (threefold, because a
 * real f = 100 mm lens bulges by under 2 mm) and eased toward LENS_MAX_SAG, so
 * it shrinks smoothly with focal length and never jumps. Exaggerating the
 * radius instead hit a hemisphere cap: every short lens drew the same dome,
 * then the bulge fell off a cliff just past it.
 */
const LENS_SAG_GAIN = 3;
const LENS_MAX_SAG = 8;

function lensProfile(shape: LensShape, focalLength: number): Vector2[] {
  const a = OPTIC_D / 2;
  const f = clamp(focalLength, FOCAL_LENGTH_RANGE_MM);
  const curvedFaces = shape === "biconvex" ? 2 : 1;
  const realRadius = 0.5 * f * curvedFaces;
  const realSag = (a * a) / (2 * realRadius);
  const sag = LENS_MAX_SAG * (1 - Math.exp((-LENS_SAG_GAIN * realSag) / LENS_MAX_SAG));
  // the sphere through the rim and that sag
  const radius = (a * a + sag * sag) / (2 * sag);
  const edge = 1;
  const steps = 16;
  const face = (sign: 1 | -1) =>
    Array.from({ length: steps + 1 }, (_, index) => {
      const r = (a * index) / steps;
      const y = edge + sag - (radius - Math.sqrt(radius * radius - r * r));
      return new Vector2(r, sign * y);
    });
  const front = face(1).reverse();
  const back =
    shape === "biconvex"
      ? face(-1)
      : [new Vector2(0, -edge), new Vector2(a, -edge)];
  // bottom (back face) to top (front face) keeps the lathe's normals outward
  return [...back, ...front];
}

function Lens({
  palette,
  axis,
  shape,
  focalLength,
}: ModelProps & { shape: LensShape; focalLength: number }) {
  const profile = useMemo(
    () => lensProfile(shape, focalLength),
    [shape, focalLength],
  );
  return (
    <group>
      {/* the collar ends at the glass's lowest point: higher, it would hide the rim circle */}
      <Stand><SlimRod palette={palette} top={axis - OPTIC_D / 2 - 1} /></Stand>
      <mesh position={[0, axis, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <latheGeometry args={[profile, 48]} />
        <Glass tint={GLASS_BLUE} />
      </mesh>
    </group>
  );
}

/** Every 10 degrees; every 30th tick runs longer. */
const DIAL_TICKS = Array.from({ length: 36 }, (_, index) => ({
  angle: (index * Math.PI) / 18,
  major: index % 3 === 0,
}));

/**
 * A Radiant Dyes-style rotation mount: a round body on the pillar, a
 * graduated dial on its face, and the waveplate dropped in the 1-inch bore.
 * The dial is drawn, not a setting; note the angle in the label.
 */
function Waveplate({ palette, color, axis }: ModelProps) {
  const mount = componentBodyColor(palette, color, DEFAULT_MOUNT_COLOR);
  const tickColor = palette.mode === "dark" ? "#e9e4d8" : "#1b1f26";
  const posts = useContext(PostsVisible);
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - 30} /></Stand>
      <Stand>{posts ? (
        <Bevelled args={[12, 8, 20]} radiusMm={1.5} position={[0, axis - 26, 0]}>
          <Anodised color={mount} />
        </Bevelled>
      ) : null}</Stand>
      <mesh
        geometry={ROTATION_BODY_GEOMETRY}
        position={[5, axis, 0]}
        rotation={[0, -Math.PI / 2, 0]}
      >
        <Anodised color={mount} />
      </mesh>
      <mesh
        geometry={ROTATION_DIAL_GEOMETRY}
        position={[8, axis, 0]}
        rotation={[0, -Math.PI / 2, 0]}
      >
        <Enamel color={palette.body} />
      </mesh>
      {DIAL_TICKS.map(({ angle, major }) => {
        const length = major ? 4 : 2.2;
        const r = 21 - length / 2 - 0.4;
        return (
          <mesh
            key={angle}
            position={[8.2, axis + r * Math.sin(angle), r * Math.cos(angle)]}
            rotation={[-angle, 0, 0]}
          >
            <boxGeometry args={[0.4, 0.6, length]} />
            <meshBasicMaterial userData={{ blueprintDetail: true }} color={tickColor} />
          </mesh>
        );
      })}
      {/* index mark on the body, and the locking screw on top */}
      <mesh position={[5.5, axis + 22.5, 0]}>
        <boxGeometry args={[1, 3, 1.2]} />
        <meshBasicMaterial userData={{ blueprintDetail: true }} color={tickColor} />
      </mesh>
      <mesh position={[0, axis + 26, 0]}>
        <cylinderGeometry args={[2.6, 2.6, 5, 14]} />
        <Stainless palette={palette} />
      </mesh>
      <mesh position={[2, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[OPTIC_D / 2, OPTIC_D / 2, 2, 32]} />
        {/* plain tint, not Glass: at this size refraction only drew a ghost rim */}
        <meshStandardMaterial
          color={PLATE_AMBER}
          roughness={0.2}
          metalness={0}
          transparent
          opacity={0.55}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

function Filter({ palette, color, axis }: ModelProps) {
  const mount = componentBodyColor(palette, color, DEFAULT_MOUNT_COLOR);
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - 19} /></Stand>
      <mesh
        geometry={FILTER_PLATE_GEOMETRY}
        position={[3, axis, 0]}
        rotation={[0, -Math.PI / 2, 0]}
      >
        <Anodised color={mount} />
      </mesh>
      <mesh position={[0, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[12, 12, 3, 32]} />
        <Glass tint={FILTER_TEAL} dense thickness={3} />
      </mesh>
    </group>
  );
}

/** from the ring's tube (radius 15–20) out to 28 mm, clear of the name tag at 32 */
const IRIS_LEVER_LENGTH = 11;
const IRIS_LEVER_MID = 17 + IRIS_LEVER_LENGTH / 2;
const IRIS_LEVER_TILT = Math.PI / 6;

function Iris({ palette, color, axis }: ModelProps) {
  const mount = componentBodyColor(palette, color, DEFAULT_MOUNT_COLOR);
  const posts = useContext(PostsVisible);
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - 21} /></Stand>
      <mesh position={[0, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry args={[15, 5, 12, 36]} />
        <Anodised color={mount} />
      </mesh>
      {/* blade stack seen through the aperture: six segments make the hole a
          hexagon, as closing blades leave it; the outer edge hides in the ring */}
      <mesh position={[0, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <ringGeometry args={[5, 15, 6]} />
        <meshStandardMaterial
          color={palette.mode === "dark" ? "#7b828e" : "#b3b9c3"}
          roughness={0.45}
          metalness={0.7}
          side={DoubleSide}
        />
      </mesh>
      {/* the closing lever — every iris on the bench has one sticking out. It
          leaves the rim radially, in the ring's plane, 30° off the top; its
          root is buried in the ring's tube */}
      <mesh
        position={[
          IRIS_LEVER_MID * Math.sin(IRIS_LEVER_TILT),
          axis + IRIS_LEVER_MID * Math.cos(IRIS_LEVER_TILT),
          0,
        ]}
        rotation={[0, 0, -IRIS_LEVER_TILT]}
      >
        <cylinderGeometry args={[1.5, 1.5, IRIS_LEVER_LENGTH, 16]} />
        <Stainless palette={palette} />
      </mesh>
      {/* the post adapter under the ring */}
      <Stand>{posts ? (
        <Bevelled args={[14, 8, 14]} radiusMm={1.5} position={[0, axis - 19, 0]}>
          <Anodised color={mount} />
        </Bevelled>
      ) : null}</Stand>
    </group>
  );
}

/**
 * The sample: a thin, tinted slab, floating on the axis and facing the beam
 * like a lens. The real one is 10 x 10 x 1 mm, too small to see, so it is
 * drawn at beam-cube size. Its colour and opacity are the user's: plain
 * alpha rather than transmission, so the opacity slider means what it says.
 *
 * It is held on an XYZ stage, as a sample on the bench is, in one of two
 * ways: below (a clip on a short post on the stage under it) or side (a
 * stage standing beside it, across the beam, holding its edge on an arm).
 * The stage is the sample's own choice (`sampleStage`), not the view's Posts
 * toggle: a sample is often drawn floating on purpose. Too low for the stage
 * to fit, it floats.
 */
const SAMPLE_CLIP_MM = 4;

type SampleStageStyle = "below" | "side" | "none";

/** The below stage: XYZ under the sample, a post up to a clip under its bottom edge. */
function SampleStageBelow({ palette, axis, color }: { palette: ScenePalette; axis: number; color: string }) {
  const postTop = axis - OPTIC_D / 2 - SAMPLE_CLIP_MM;
  if (postTop < stageHeight(3)) return null;
  return (
    <group>
      <StageBase palette={palette} axes={3} color={color} top={postTop} fallback={null} />
      {/* the clip the slab's bottom edge sits in */}
      <RoundedBox
        args={[9, SAMPLE_CLIP_MM, 16]}
        radius={0.6}
        smoothness={2}
        position={[0, postTop + SAMPLE_CLIP_MM / 2, 0]}
      >
        <StageFinish color={color} />
      </RoundedBox>
    </group>
  );
}

/**
 * The side stage, drawn on the sample's right (+z) and turned half round for
 * the left: an XY block on the table off to the side, an angle bracket
 * standing on it, a Z slide on the bracket's face that a micrometer on the
 * bracket's top ledge pushes up and down, and an arm off the slide across to a
 * clip on the slab's edge. Nothing of it crosses the beam, which runs along x
 * through the slab. A generic schematic, not any maker's stage.
 */
/** the slab's edge, where the clip grips it */
const SIDE_EDGE_Z = OPTIC_D / 2;
/** the slide's face toward the sample, and the bracket's */
const SIDE_SLIDE_Z = 34;
const SIDE_SLIDE_DEPTH = 8;
const SIDE_BRACKET_DEPTH = 6;
/** the Z slide's height; the arm leaves its middle */
const SIDE_SLIDE_HEIGHT = 34;
/** the XY block's centre, under the bracket */
const SIDE_BLOCK_Z = 41;
const SIDE_FOOT_MM = 6;

function sideStageFits(axis: number): boolean {
  return axis - SIDE_SLIDE_HEIGHT / 2 >= stageHeight(2) + SIDE_FOOT_MM + 1;
}

function SampleStageSide({
  palette,
  axis,
  left,
  color,
}: {
  palette: ScenePalette;
  axis: number;
  left: boolean;
  color: string;
}) {
  if (!sideStageFits(axis)) return null;
  const base = stageHeight(2);
  const bracketZ = SIDE_SLIDE_Z + SIDE_SLIDE_DEPTH;
  const top = axis + SIDE_SLIDE_HEIGHT / 2 + 7;
  const armFrom = SIDE_EDGE_Z + SAMPLE_CLIP_MM;
  return (
    <group rotation={[0, left ? Math.PI : 0, 0]}>
      <group position={[0, 0, SIDE_BLOCK_Z]}>
        <TranslationStage palette={palette} axes={2} color={color} />
      </group>
      {/* the angle bracket: a foot on the block, an upright, a ledge on top */}
      <RoundedBox
        args={[36, SIDE_FOOT_MM, 20]}
        radius={1.5}
        smoothness={2}
        position={[0, base + SIDE_FOOT_MM / 2, bracketZ + 10]}
      >
        <StageFinish color={color} />
      </RoundedBox>
      <RoundedBox
        args={[36, top - base, SIDE_BRACKET_DEPTH]}
        radius={1.5}
        smoothness={2}
        position={[0, (base + top) / 2, bracketZ + SIDE_BRACKET_DEPTH / 2]}
      >
        <StageFinish color={color} />
      </RoundedBox>
      <RoundedBox
        args={[22, 5, SIDE_SLIDE_DEPTH + SIDE_BRACKET_DEPTH]}
        radius={1.5}
        smoothness={2}
        position={[0, top - 2.5, SIDE_SLIDE_Z + (SIDE_SLIDE_DEPTH + SIDE_BRACKET_DEPTH) / 2]}
      >
        <StageFinish color={color} />
      </RoundedBox>
      {/* the Z slide, and the bright bearing seam behind it */}
      <RoundedBox
        args={[30, SIDE_SLIDE_HEIGHT, SIDE_SLIDE_DEPTH - 0.8]}
        radius={1.5}
        smoothness={2}
        position={[0, axis, SIDE_SLIDE_Z + (SIDE_SLIDE_DEPTH - 0.8) / 2]}
      >
        <StageFinish color={color} />
      </RoundedBox>
      <mesh position={[0, axis, bracketZ - 0.4]}>
        <boxGeometry args={[29.4, SIDE_SLIDE_HEIGHT - 0.6, 0.8]} />
        <StageSeam palette={palette} />
      </mesh>
      {/* Z: upright on the ledge, over the slide */}
      <group position={[0, top, SIDE_SLIDE_Z + SIDE_SLIDE_DEPTH / 2]} rotation={[0, 0, Math.PI / 2]}>
        <Micrometer palette={palette} />
      </group>
      {/* the arm across to the clip on the slab's edge */}
      <mesh position={[0, axis, (armFrom + SIDE_SLIDE_Z) / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[4, 4, SIDE_SLIDE_Z - armFrom, 20]} />
        <Support palette={palette} />
      </mesh>
      <RoundedBox
        args={[8, 14, SAMPLE_CLIP_MM]}
        radius={0.6}
        smoothness={2}
        position={[0, axis, SIDE_EDGE_Z + SAMPLE_CLIP_MM / 2]}
      >
        <StageFinish color={color} />
      </RoundedBox>
    </group>
  );
}

function Sample({
  palette,
  axis,
  color,
  opacity,
  stage,
  left,
  stageColor,
}: {
  palette: ScenePalette;
  axis: number;
  color: string;
  opacity: number;
  stage: SampleStageStyle;
  left: boolean;
  stageColor: string;
}) {
  const mountedHeight = useContext(MountedOnStage);
  const mounted = mountedHeight !== null;
  return (
    <group>
      <Stand>{mountedHeight !== null ? <StagePost palette={palette} from={mountedHeight} top={axis - 14} /> : null}</Stand>
      {/* the sample's own choice, drawn whatever the Posts toggle says */}
      <Stand><PostsVisible.Provider value>
        {!mounted && stage === "below" ? <SampleStageBelow palette={palette} axis={axis} color={stageColor} /> : null}
        {!mounted && stage === "side" ? <SampleStageSide palette={palette} axis={axis} left={left} color={stageColor} /> : null}
      </PostsVisible.Provider></Stand>
      <mesh position={[0, axis, 0]}>
        <boxGeometry args={[3, OPTIC_D, OPTIC_D]} />
        <meshPhysicalMaterial
          color={color}
          metalness={0}
          roughness={0.35}
          clearcoat={0.6}
          clearcoatRoughness={0.2}
          transparent={opacity < 1}
          opacity={opacity}
          depthWrite={opacity >= 1}
        />
      </mesh>
    </group>
  );
}

/**
 * A fiber collimator: the barrel through a small plate on the pillar, its
 * connector out the back and the jacket curling down to the table. A beam can
 * start here (fiber out) or end here (fiber in).
 */
function FiberCollimator({ palette, color, axis, stub }: ModelProps & { stub: boolean }) {
  const mount = componentBodyColor(palette, color, DEFAULT_MOUNT_COLOR);
  const jacket = useMemo(() => stubCurve(collimatorStubPoints(axis)), [axis]);
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - 16 + 2} /></Stand>
      <mesh
        geometry={COLLIMATOR_PLATE_GEOMETRY}
        position={[4, axis, 0]}
        rotation={[0, -Math.PI / 2, 0]}
      >
        <Anodised color={mount} />
      </mesh>
      <mesh position={[-6, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[6, 6, 32, 24]} />
        <Stainless palette={palette} />
      </mesh>
      <mesh position={[10.2, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[4.5, 4.5, 0.6, 24]} />
        <Enamel color="#1b1f26" />
      </mesh>
      <mesh position={[-27, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[4, 4, 10, 18]} />
        <Hardware palette={palette} />
      </mesh>
      <mesh position={[-38, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[2.2, 3, 12, 14]} />
        <Enamel color={FIBER_JACKET} />
      </mesh>
      {stub ? (
        <mesh>
          <tubeGeometry args={[jacket, 48, 1.6, 10]} />
          <Enamel color={FIBER_JACKET} />
        </mesh>
      ) : null}
    </group>
  );
}

/** Rod offset from the trap axis, mm — a schematic size, not a real trap's. */
const TRAP_ROD_OFFSET = 8;
const TRAP_ROD_LENGTH = 56;
const TRAP_ENDCAP_GAP = 12;

/**
 * An Innsbruck-style linear Paul trap, floating: four rods along +Y (the trap
 * axis), a ring endcap above and below the centre, and a ceramic holder at
 * each end. Drawn about the size of a cryostat so it can be seen; the centre,
 * where a particle sits, is on the component's height.
 */
function PaulTrap({ palette, axis }: ModelProps) {
  return (
    <group>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh
            key={`${sx}${sz}`}
            position={[sx * TRAP_ROD_OFFSET, axis, sz * TRAP_ROD_OFFSET]}
          >
            <cylinderGeometry args={[1.6, 1.6, TRAP_ROD_LENGTH, 16]} />
            <Stainless palette={palette} />
          </mesh>
        )),
      )}
      {[-1, 1].map((side) => (
        <mesh
          key={`cap${side}`}
          position={[0, axis + side * TRAP_ENDCAP_GAP, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          raycast={NO_RAYCAST}
        >
          <torusGeometry args={[4.5, 1.1, 12, 36]} />
          <meshStandardMaterial
            color={SAMPLE_COPPER}
            roughness={0.3}
            metalness={0.85}
          />
        </mesh>
      ))}
    </group>
  );
}

/**
 * The cavity's mode: a TEM00 Gaussian envelope between the mirrors, its waist
 * at the centre. Schematic widths; it is a glow, not a beam.
 */
function modeProfile(length: number, radius: number): Vector2[] {
  const half = length / 2 - 3;
  const waist = 1.4 * radius;
  const edge = 4 * radius;
  const rayleigh = half / Math.sqrt((edge / waist) ** 2 - 1);
  const steps = 32;
  const points = [new Vector2(0, -half)];
  for (let index = 0; index <= steps; index += 1) {
    const x = -half + (2 * half * index) / steps;
    points.push(new Vector2(waist * Math.sqrt(1 + (x / rayleigh) ** 2), x));
  }
  points.push(new Vector2(0, half));
  return points;
}

/**
 * A cavity mirror, revolved: flat back, concave face. The cavity is drawn
 * concentric, so each face's radius is half the cavity length and its centre
 * of curvature sits on the other mirror's side of the waist. That is clamped
 * to keep the dip visible: below a 44 mm cavity a 1-inch mirror would be
 * deeper than it is thick, and past ~110 mm the sag drops under 1.5 mm.
 */
const CAVITY_MIRROR_THICKNESS = 7;
const CAVITY_SAG_RANGE_MM: [number, number] = [1.5, 4];

function cavityMirrorProfile(length: number): Vector2[] {
  const a = OPTIC_D / 2;
  const radiusFor = (sag: number) => (a * a + sag * sag) / (2 * sag);
  const [minSag, maxSag] = CAVITY_SAG_RANGE_MM;
  const radius = clamp(length / 2, [radiusFor(maxSag), radiusFor(minSag)]);
  const sag = radius - Math.sqrt(radius * radius - a * a);
  const half = CAVITY_MIRROR_THICKNESS / 2;
  const steps = 16;
  const face = Array.from({ length: steps + 1 }, (_, index) => {
    const r = a * (1 - index / steps);
    const depth = sag - (radius - Math.sqrt(radius * radius - r * r));
    return new Vector2(r, half - depth);
  });
  // back (bottom) out to the rim, up the edge, then the face in to the axis:
  // the lathe's normals come out pointing outward
  return [new Vector2(0, -half), new Vector2(a, -half), ...face];
}

/** The colour of the light drawn inside a cavity or delay line, or null when it is hidden. */
function innerLight(component: BuilderComponent): string | null {
  return component.lightHidden ? null : fieldValue(component, "lightColor");
}

/** Two facing concave mirrors along local x, floating, with the mode between. */
function Cavity({ axis, length, light }: ModelProps & { length: number; light: string | null }) {
  const span = clamp(length, CAVITY_LENGTH_RANGE_MM);
  const halo = useMemo(() => modeProfile(span, 1), [span]);
  const core = useMemo(() => modeProfile(span, 0.45), [span]);
  const mirror = useMemo(() => cavityMirrorProfile(span), [span]);
  return (
    <group>
      {[-1, 1].map((side) => (
        <group key={side} position={[(side * span) / 2, axis, 0]}>
          {/* the concave face turned in, toward the waist */}
          <mesh rotation={[0, 0, (side * Math.PI) / 2]}>
            <latheGeometry args={[mirror, 48]} />
            <meshStandardMaterial
              color="#e8eef5"
              roughness={0.05}
              metalness={0.95}
            />
          </mesh>
        </group>
      ))}
      {light ? (
        <>
          <mesh
            position={[0, axis, 0]}
            rotation={[0, 0, -Math.PI / 2]}
            raycast={NO_RAYCAST}
          >
            <latheGeometry args={[halo, 32]} />
            <meshBasicMaterial
              color={light}
              transparent
              opacity={0.28}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
          <mesh
            position={[0, axis, 0]}
            rotation={[0, 0, -Math.PI / 2]}
            raycast={NO_RAYCAST}
          >
            <latheGeometry args={[core, 24]} />
            <meshBasicMaterial
              color={light}
              transparent
              opacity={0.75}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </>
      ) : null}
    </group>
  );
}

/** Below this a particle is hard to click, so an unseen sphere this size catches the pointer. */
const PARTICLE_HIT_MM = 6;

/**
 * A particle: a sphere of the user's colour and radius, so the same part can
 * stand for a silica bead, an ion or a droplet. It glows faintly so it still
 * reads inside a dark trap. In a host it sits at the host's centre; alone it
 * floats on the axis.
 */
function Particle({ axis, color, radius }: { axis: number; color: string; radius: number }) {
  return (
    <group position={[0, axis, 0]}>
      <mesh>
        <sphereGeometry args={[radius, 32, 20]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={0.35}
          roughness={0.3}
          metalness={0}
        />
      </mesh>
      {radius < PARTICLE_HIT_MM ? (
        <mesh>
          <sphereGeometry args={[PARTICLE_HIT_MM, 12, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      ) : null}
    </group>
  );
}

/**
 * A Thorlabs LB1-style beam block: a stack of thin black-anodised fins between
 * a top and a bottom plate, its broad face to the beam (-x). The fin edges
 * show as bare aluminium down each end; a cap screw and two pins sit on top.
 * Absorbing fins keep their dark contrast against Space’s light casing.
 */
const BLOCK_FINS_X = 24;
const BLOCK_FINS_Y = 26;
const BLOCK_FINS_Z = 50;
const BLOCK_PLATE_MM = 1.6;

/**
 * A Monitor: a 1″ card with no post, square to the light (its face along
 * local x). The rim is solid so it reads edge-on from above; the face is faint
 * so the light it reads shows through it.
 */
function MonitorCard({ palette, axis }: ModelProps) {
  return (
    <group position={[0, axis, 0]}>
      <mesh rotation={[0, Math.PI / 2, 0]}>
        <torusGeometry args={[MONITOR_CARD_RADIUS_MM, 1, 10, 48]} />
        {/* transparent, so it throws no shadow: an ideal screen has no body */}
        <meshBasicMaterial color={palette.accent} transparent opacity={0.9} />
      </mesh>
      <mesh rotation={[0, Math.PI / 2, 0]}>
        <circleGeometry args={[MONITOR_CARD_RADIUS_MM, 48]} />
        <meshBasicMaterial color={palette.accent} transparent opacity={0.14} depthWrite={false} side={DoubleSide} userData={{ blueprintDetail: true }} />
      </mesh>
      {/* nothing to see: a block the pointer can catch when the card is edge-on */}
      <mesh>
        <boxGeometry args={[8, 2 * MONITOR_CARD_RADIUS_MM, 2 * MONITOR_CARD_RADIUS_MM]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  );
}

function BeamBlock({ palette, axis }: ModelProps) {
  const plateY = BLOCK_FINS_Y / 2 + BLOCK_PLATE_MM / 2;
  const black = palette.mode === "dark" ? "#15181d" : "#1b1f26";
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - plateY - BLOCK_PLATE_MM / 2} /></Stand>
      {[-1, 1].map((side) => (
        <RoundedBox
          key={side}
          args={[BLOCK_FINS_X + 6, BLOCK_PLATE_MM, BLOCK_FINS_Z + 8]}
          radius={0.6}
          smoothness={2}
          position={[0, axis + side * plateY, 0]}
        >
          <meshStandardMaterial color={palette.theme === "space" ? palette.body : black} roughness={0.5} metalness={0.35} />
        </RoundedBox>
      ))}
      <Bevelled args={[BLOCK_FINS_X, BLOCK_FINS_Y, BLOCK_FINS_Z]} radiusMm={1} position={[0, axis, 0]}>
        <meshStandardMaterial color={black} roughness={0.7} metalness={0.2} />
      </Bevelled>
      {/* the fin stack's grooves across the front face */}
      {Array.from({ length: 9 }, (_, index) => (
        <mesh
          key={index}
          position={[-BLOCK_FINS_X / 2 - 0.05, axis - BLOCK_FINS_Y / 2 + (index + 1) * (BLOCK_FINS_Y / 10), 0]}
        >
          <boxGeometry args={[0.1, 0.35, BLOCK_FINS_Z - 1]} />
          <meshBasicMaterial userData={{ blueprintDetail: true }} color="#3a414c" />
        </mesh>
      ))}
      {/* bare fin edges at each end */}
      {[-1, 1].map((side) => (
        <Bevelled args={[BLOCK_FINS_X - 2, BLOCK_FINS_Y, 2]} radiusMm={0.6} key={side} position={[0, axis, side * (BLOCK_FINS_Z / 2 + 1)]}>
          <Hardware palette={palette} />
        </Bevelled>
      ))}
      <mesh position={[0, axis + plateY + 2.5, 0]}>
        <cylinderGeometry args={[3.2, 3.2, 4, 16]} />
        <meshStandardMaterial color={black} roughness={0.45} metalness={0.4} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[0, axis + plateY + 1.3, side * 16]}>
          <cylinderGeometry args={[3, 3, 1.4, 20]} />
          <Stainless palette={palette} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * A generic infinity-corrected microscope objective, beam in from -x and the
 * tip toward the focus (+x): a brass RMS thread screwed into a small plate on
 * a post on an XY translation stage, a satin barrel with a black band, and a taper down to the front
 * lens. The barrel takes the component colour, so it can be chrome, champagne
 * or gunmetal like the real ones. Its length runs from the back of the thread
 * to the nose; only the barrel stretches, so the thread stays put.
 */
const OBJECTIVE_BRASS = "#c9a24a";
const OBJECTIVE_PLATE_GEOMETRY = boredPlate(36, 4, 20, 6);
/** the plate's middle along the beam: drawn at x = -23 and extruded 6 mm back */
const OBJECTIVE_PLATE_X = -26;

function Objective({
  palette,
  color,
  axis,
  length,
  stageColor,
}: ModelProps & { length: number; stageColor: string }) {
  const barrel = componentBodyColor(palette, color, DEFAULT_OBJECTIVE_COLOR);
  // the barrel runs from x = -19 to `end`; the taper and nose add 14 mm, the thread 10
  const barrelLength = clamp(length, OBJECTIVE_LENGTH_RANGE_MM) - 24;
  const end = -19 + barrelLength;
  const satin = (
    <meshStandardMaterial color={barrel} roughness={0.28} metalness={0.85} />
  );
  return (
    <group>
      {/* an XY stage, and its post up to the plate the thread screws into,
          stand under that plate, not under the barrel */}
      <Stand><group position={[OBJECTIVE_PLATE_X, 0, 0]}>
        <StageBase
          palette={palette}
          axes={2}
          color={stageColor}
          top={axis - 18}
          fallback={<Pillar palette={palette} top={axis - 18} />}
        />
      </group></Stand>
      <mesh
        geometry={OBJECTIVE_PLATE_GEOMETRY}
        position={[-23, axis, 0]}
        rotation={[0, -Math.PI / 2, 0]}
      >
        <Anodised color={palette.anodise} />
      </mesh>
      <mesh position={[-26, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[10, 10, 6, 32]} />
        <meshStandardMaterial color={OBJECTIVE_BRASS} roughness={0.35} metalness={0.9} />
      </mesh>
      <mesh position={[-21, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[14, 14, 4, 40]} />
        {satin}
      </mesh>
      <mesh position={[-19 + barrelLength / 2, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[16, 16, barrelLength, 48]} />
        {satin}
      </mesh>
      <mesh position={[-8, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[16.15, 16.15, 1.6, 48]} />
        <meshStandardMaterial color="#12161d" roughness={0.5} metalness={0.2} />
      </mesh>
      {/* the taper, the spring-loaded nose and the front lens */}
      <mesh position={[end + 5, axis, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[6, 16, 10, 48]} />
        {satin}
      </mesh>
      <mesh position={[end + 12, axis, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[4.2, 6, 4, 32]} />
        <Stainless palette={palette} />
      </mesh>
      <mesh position={[end + 14.05, axis, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[2.4, 2.4, 0.2, 24]} />
        <meshStandardMaterial color="#3a4a5c" roughness={0.05} metalness={0.2} />
      </mesh>
    </group>
  );
}

/**
 * A plain box for any part the builder doesn't draw: the user sets its
 * dimensions, colour and label. A Faraday rotator is this block between two
 * beam cubes.
 */
function GenericBlock({ palette, color, axis, size, symbol, yaw }: ModelProps & { size: Vec3; symbol?: BlockSymbol; yaw?: number }) {
  const [dx, dy, dz] = size;
  const ink = palette.theme === "blueprint" ? palette.accent : palette.anodise;
  if (symbol) return (
    <group>
      <Stand><Pillar palette={palette} top={axis - dy / 2} /></Stand>
      <RoundedBox args={[dx, dy, dz]} radius={Math.min(3, Math.min(dx, dy, dz) / 4)} smoothness={3} position={[0, axis, 0]}>
        <Enamel color={color ?? palette.body} />
        <Edges color={ink} threshold={18} />
      </RoundedBox>
      <BlockSymbolFaces symbol={symbol} size={size} axis={axis} color={ink} yaw={yaw ?? 0} />
    </group>
  );
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - dy / 2} /></Stand>
      <RoundedBox
        args={[dx, dy, dz]}
        radius={Math.min(3, Math.min(dx, dy, dz) / 4)}
        smoothness={3}
        position={[0, axis, 0]}
      >
        <Enamel color={componentBodyColor(palette, color, DEFAULT_BLOCK_COLOR)} />
      </RoundedBox>
      {/* the clear aperture on each beam face */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[(side * dx) / 2 + side * 0.05, axis, 0]}
          rotation={[0, (side * Math.PI) / 2, 0]}
        >
          <circleGeometry args={[Math.min(5, dy / 3, dz / 3), 28]} />
          <meshStandardMaterial color="#12161d" roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

/** An SMA stub pointing up from `at`: a stainless body and a gold pin. */
function SmaConnector({
  palette,
  at,
}: {
  palette: ScenePalette;
  at: [number, number, number];
}) {
  return (
    <group position={at}>
      <mesh position={[0, 3.5, 0]}>
        <cylinderGeometry args={[3, 3, 7, 18]} />
        <Stainless palette={palette} />
      </mesh>
      <mesh position={[0, 7.6, 0]}>
        <cylinderGeometry args={[1, 1, 1.2, 10]} />
        <meshStandardMaterial color={GOLD} roughness={0.3} metalness={0.9} />
      </mesh>
    </group>
  );
}

/**
 * The photodiode as lab diagrams draw it: a face the beam lands on (-x), a
 * dome in the component colour bulging away from the beam, and a fiber off
 * the dome's tip curling down to the table. The face is set back into a wide,
 * shallow cup with the real, small active area in it: a square silicon chip
 * in a gold frame. Colour the dome to tell detectors apart.
 */
const PD_FACE_DEPTH = 4;
const PD_CUP_RADIUS = 9.5;
const PD_CUP_BLACK = "#20252d";
const PD_FACE_GEOMETRY = annulus(PD_RADIUS, PD_CUP_RADIUS, PD_FACE_DEPTH);

function Photodiode({ palette, color, axis, stub }: ModelProps & { stub: boolean }) {
  const fiber = useMemo(() => stubCurve(photodiodeStubPoints(axis)), [axis]);
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - PD_RADIUS} /></Stand>
      <group position={[0, axis, 0]}>
        {/* the face plate, extruded from x = 0 toward the beam */}
        <mesh geometry={PD_FACE_GEOMETRY} rotation={[0, -Math.PI / 2, 0]}>
          <Enamel color={palette.body} />
        </mesh>
        {/* the cup's wall and floor. Unlit, and the wall a hair inside the
            plate's bore so the two surfaces never fight */}
        <mesh position={[-PD_FACE_DEPTH / 2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[PD_CUP_RADIUS - 0.1, PD_CUP_RADIUS - 0.1, PD_FACE_DEPTH, 48, 1, true]} />
          <meshBasicMaterial userData={{ blueprintDetail: true }} color={PD_CUP_BLACK} side={DoubleSide} />
        </mesh>
        <mesh position={[-1.5, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <circleGeometry args={[PD_CUP_RADIUS, 48]} />
          <meshStandardMaterial color={PD_CUP_BLACK} roughness={0.6} />
        </mesh>
        <mesh position={[-1.75, 0, 0]}>
          <boxGeometry args={[0.5, 6, 6]} />
          <meshStandardMaterial color={GOLD} roughness={0.25} metalness={0.9} />
        </mesh>
        <mesh position={[-2.05, 0, 0]}>
          <boxGeometry args={[0.2, PD_CHIP_SIDE_MM, PD_CHIP_SIDE_MM]} />
          <meshStandardMaterial color={SENSOR_SILICON} roughness={0.12} metalness={0.5} />
        </mesh>
        {palette.theme === "space" ? <HalEye xMm={-2.3} radiusMm={PD_CUP_RADIUS - 0.3} /> : null}
        <mesh rotation={[0, 0, -Math.PI / 2]}>
          <sphereGeometry args={[PD_RADIUS, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <Enamel color={componentBodyColor(palette, color, DEFAULT_PHOTODIODE_COLOR)} />
        </mesh>
        <mesh position={[PD_RADIUS + 2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[2.4, 2.4, 5, 14]} />
          <Hardware palette={palette} />
        </mesh>
      </group>
      {stub ? (
        <mesh>
          <tubeGeometry args={[fiber, 48, 1.6, 10]} />
          <Enamel color={FIBER_JACKET} />
        </mesh>
      ) : null}
    </group>
  );
}

/**
 * An acousto-optic modulator, drawn bare: the crystal with the beam along x
 * and a piezo transducer bonded to its +z side that launches the sound wave
 * across it toward -z. The wavefronts are faint sheets, so the grating the beam
 * diffracts off can be seen. The transducer sits on the side so the orders part
 * flat on the table.
 */
function Aom({ palette, axis }: ModelProps) {
  const [length, height, width] = AOM_CRYSTAL;
  const side = width / 2;
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - height / 2 - 4} /></Stand>
      <RoundedBox
        args={[length + 10, 4, width + 12]}
        radius={1.5}
        smoothness={2}
        position={[0, axis - height / 2 - 2, 0]}
      >
        <Anodised color={palette.anodise} />
      </RoundedBox>
      <Bevelled args={AOM_CRYSTAL} radiusMm={0.8} position={[0, axis, 0]}>
        <Glass tint={CRYSTAL_CLEAR} thickness={width} />
      </Bevelled>
      {Array.from({ length: 5 }, (_, index) => (
        <mesh
          key={index}
          position={[0, axis, side - ((index + 1) * width) / 6]}
          raycast={NO_RAYCAST}
        >
          <planeGeometry args={[length - 2, height - 2]} />
          <meshBasicMaterial
            color={ACOUSTIC_TEAL}
            transparent
            opacity={0.22}
            depthWrite={false}
            side={DoubleSide}
          />
        </mesh>
      ))}
      {/* the transducer: a gold electrode under the black piezo slab */}
      <mesh position={[0, axis, side + 0.3]}>
        <boxGeometry args={[length * 0.6, height, 0.6]} />
        <meshStandardMaterial color={GOLD} roughness={0.3} metalness={0.9} />
      </mesh>
      <Bevelled args={[length * 0.6, height, 3]} radiusMm={0.6} position={[0, axis, side + 2]}>
        <Enamel color="#1b1f26" />
      </Bevelled>
      <group position={[0, axis, side + AOM_SMA_RISE_MM]} rotation={[Math.PI / 2, 0, 0]}>
        <SmaConnector palette={palette} at={[0, 0, 0]} />
      </group>
    </group>
  );
}

/**
 * An electro-optic modulator, drawn bare: a long crystal bar along the beam
 * between gold electrodes top and bottom, wired up to an SMA.
 */
function Eom({ palette, axis }: ModelProps) {
  const top = axis + EOM_SIDE / 2;
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - EOM_SIDE / 2 - 5} /></Stand>
      <RoundedBox
        args={[EOM_LENGTH + 10, 4, EOM_SIDE + 14]}
        radius={1.5}
        smoothness={2}
        position={[0, axis - EOM_SIDE / 2 - 3, 0]}
      >
        <Anodised color={palette.anodise} />
      </RoundedBox>
      <Bevelled args={[EOM_LENGTH, EOM_SIDE, EOM_SIDE]} radiusMm={0.8} position={[0, axis, 0]}>
        <Glass tint={CRYSTAL_AMBER} dense thickness={EOM_SIDE} />
      </Bevelled>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[0, axis + side * (EOM_SIDE / 2 + 0.4), 0]}>
          <boxGeometry args={[EOM_LENGTH - 4, 0.8, EOM_SIDE]} />
          <meshStandardMaterial color={GOLD} roughness={0.3} metalness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, top + 3, 0]}>
        <cylinderGeometry args={[0.5, 0.5, 5, 8]} />
        <meshStandardMaterial color={GOLD} roughness={0.3} metalness={0.9} />
      </mesh>
      <SmaConnector palette={palette} at={[0, top + EOM_SMA_RISE_MM, 0]} />
    </group>
  );
}

/**
 * A scientific CMOS camera: a flat box, shallow along the beam, with the
 * C-mount on the axis in the middle of the front face (-x).
 */
const CAMERA_HALF_MM = 25;

function CameraBody({ palette, color, axis }: ModelProps) {
  // Preserve the taper while removing the 7 mm buried in the camera body.
  const barrel = exposedBarrel(CAMERA_FRONT_X, CAMERA_MOUNT_RING.x, 14.3, 13);
  return (
    <group>
      {/* flush with the body's underside, not sunk into it */}
      <Stand><Pillar palette={palette} top={axis - CAMERA_HALF_MM} /></Stand>
      <RoundedBox
        args={[CAMERA_DEPTH_MM, 2 * CAMERA_HALF_MM, 2 * CAMERA_HALF_MM]}
        radius={3}
        smoothness={3}
        position={[CAMERA_FRONT_X + CAMERA_DEPTH_MM / 2, axis, 0]}
      >
        <Enamel color={color ?? palette.body} />
      </RoundedBox>
      {/* C-mount barrel on the axis */}
      <mesh position={[barrel.xMm, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[barrel.radiusAtNegativeX, barrel.radiusAtPositiveX, barrel.lengthMm, 28]} />
        <Hardware palette={palette} />
      </mesh>
      <mesh position={[CAMERA_MOUNT_RING.x, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[CAMERA_OPENING_RADIUS_MM, CAMERA_OPENING_RADIUS_MM, CAMERA_MOUNT_RING.depth, 28]} />
        <Enamel color="#12161d" />
      </mesh>
      {palette.theme === "space" ? (
        <group position={[0, axis, 0]}>
          {/* a hair in front of the opening's face, so the two never fight */}
          <HalEye xMm={CAMERA_MOUNT_RING.x - CAMERA_MOUNT_RING.depth / 2 - 0.1} radiusMm={CAMERA_OPENING_RADIUS_MM} />
        </group>
      ) : null}
    </group>
  );
}

function Spectrometer({ palette, color, axis }: ModelProps) {
  const body = axis + 20;
  const port = exposedBarrel(-SPECTROMETER_BODY_MM / 2, SPECTROMETER_PORT.x - SPECTROMETER_PORT.length / 2, SPECTROMETER_PORT_RADIUS_MM, SPECTROMETER_PORT_RADIUS_MM);
  return (
    <group>
      <Bevelled args={[SPECTROMETER_BODY_MM, body, 80]} radiusMm={3} position={[0, body / 2, 0]}>
        <Enamel color={color ?? palette.body} />
      </Bevelled>
      {/* input slit / fibre port, on the shared axis */}
      <mesh position={[port.xMm, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[port.radiusAtNegativeX, port.radiusAtPositiveX, port.lengthMm, 20]} />
        <Enamel color="#1b1f26" />
      </mesh>
      {palette.theme === "space" ? (
        <group position={[0, axis, 0]}>
          <HalEye xMm={SPECTROMETER_PORT.x - SPECTROMETER_PORT.length / 2 - 0.1} radiusMm={SPECTROMETER_PORT_RADIUS_MM} />
        </group>
      ) : null}
      <Bevelled args={[100, 2, 70]} radiusMm={1} position={[0, body + 1, 0]}>
        <Hardware palette={palette} />
      </Bevelled>
    </group>
  );
}

/**
 * A fiber-coupled single-photon counter, drawn as the real ones look: a
 * module on a post, distinguished from a camera by its fibre receptacle. An FC receptacle on
 * the face (-x) takes the fiber, and each count leaves as a pulse on one of two
 * SMA jacks out the back (+x). Fibers and cables are drawn as connections, not
 * as part of the module.
 */
const SPCM_HALF_MM = 17;
const SPCM_WIDTH_MM = 30;
const FC_FLANGE_MM = 13;
const FC_BARREL_RADIUS_MM = 4.5;
/** where the thread ridges sit on the barrel, mm out from the flange */
const FC_THREAD_MM = [1.5, 3.5, 5.5];

function SinglePhotonDetector({ palette, color, axis }: ModelProps) {
  const flangeOut = SPCM_FACE_X - FC_FLANGE_DEPTH_MM;
  const barrelEnd = flangeOut - FC_BARREL_LENGTH_MM;
  const tipEnd = barrelEnd - FC_TIP_LENGTH_MM;
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - SPCM_HALF_MM} /></Stand>
      <RoundedBox
        args={[SPCM_DEPTH_MM, 2 * SPCM_HALF_MM, SPCM_WIDTH_MM]}
        radius={3}
        smoothness={3}
        position={[SPCM_FACE_X + SPCM_DEPTH_MM / 2, axis, 0]}
      >
        <Enamel color={componentBodyColor(palette, color, palette.anodise)} />
      </RoundedBox>
      {/* the FC receptacle: a square flange flat on the face, a threaded
          barrel, and the ceramic sleeve with the dark bore the fiber meets */}
      <Bevelled args={[FC_FLANGE_DEPTH_MM, FC_FLANGE_MM, FC_FLANGE_MM]} radiusMm={0.8} position={[SPCM_FACE_X - FC_FLANGE_DEPTH_MM / 2, axis, 0]}>
        <Stainless palette={palette} />
      </Bevelled>
      <mesh position={[flangeOut - FC_BARREL_LENGTH_MM / 2, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[FC_BARREL_RADIUS_MM, FC_BARREL_RADIUS_MM, FC_BARREL_LENGTH_MM, 24]} />
        <Stainless palette={palette} />
      </mesh>
      {FC_THREAD_MM.map((out) => (
        <mesh key={out} position={[flangeOut - out, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[FC_BARREL_RADIUS_MM + 0.4, FC_BARREL_RADIUS_MM + 0.4, 0.7, 24]} />
          <Stainless palette={palette} />
        </mesh>
      ))}
      <mesh position={[barrelEnd - FC_TIP_LENGTH_MM / 2, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[FC_TIP_RADIUS_MM, FC_TIP_RADIUS_MM, FC_TIP_LENGTH_MM, 20]} />
        <Enamel color={CERAMIC} />
      </mesh>
      <mesh position={[tipEnd - 0.05, axis, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <circleGeometry args={[1.1, 16]} />
        <Enamel color="#12161d" />
      </mesh>
      {/* the pulse outputs: two SMA jacks out the back, a little below the axis */}
      {SPCM_JACK_Z_MM.map((z) => (
        <group
          key={z}
          position={[SPCM_FACE_X + SPCM_DEPTH_MM, axis - SPCM_JACK_DROP_MM, z]}
          rotation={[0, 0, -Math.PI / 2]}
        >
          <SmaConnector palette={palette} at={[0, 0, 0]} />
        </group>
      ))}
    </group>
  );
}

/**
 * A bench-top time tagger: a case on four feet, sitting on the table,
 * with a row of SMA inputs across its front panel (-x) at its fixed height and
 * a status light at one end. Cables from the detectors end here.
 */
const TAGGER_HALF_MM = 23;
const TAGGER_WIDTH_MM = 200;
const TAGGER_LED_Z_MM = -78;
const TAGGER_LED = "#36c26b";
const TAGGER_FOOT_INSET_MM = 18;
const TAGGER_VENTS_X_MM = [24, 32, 40, 48, 56];

function TimeTagger({ palette, axis }: ModelProps) {
  const front = -TAGGER_DEPTH_MM / 2;
  const panel = front - TAGGER_PANEL_MM;
  const underside = axis - TAGGER_HALF_MM;
  const footX = TAGGER_DEPTH_MM / 2 - TAGGER_FOOT_INSET_MM;
  const footZ = TAGGER_WIDTH_MM / 2 - TAGGER_FOOT_INSET_MM;
  return (
    <group>
      {[-1, 1].flatMap((sx) =>
        [-1, 1].map((sz) => (
          <mesh key={`${sx}${sz}`} position={[sx * footX, underside / 2, sz * footZ]}>
            <cylinderGeometry args={[6, 6, Math.max(1, underside), 20]} />
            {palette.theme === "space" ? <Support palette={palette} /> : <Enamel color="#12161d" />}
          </mesh>
        )),
      )}
      <RoundedBox
        args={[TAGGER_DEPTH_MM, 2 * TAGGER_HALF_MM, TAGGER_WIDTH_MM]}
        radius={3}
        smoothness={3}
        position={[0, axis, 0]}
      >
        <Enamel color={palette.theme === "space" ? palette.body : palette.anodise} />
      </RoundedBox>
      <Bevelled args={[TAGGER_PANEL_MM, 2 * TAGGER_HALF_MM - 6, TAGGER_WIDTH_MM - 6]} radiusMm={1.5} position={[front - TAGGER_PANEL_MM / 2, axis, 0]}>
        <Hardware palette={palette} />
      </Bevelled>
      {Array.from({ length: TAGGER_INPUTS }, (_, index) => {
        return (
          <group key={index} position={[panel, axis, taggerInputZ(index)]} rotation={[0, 0, Math.PI / 2]}>
            {/* the bulkhead nut, then the jack */}
            <mesh position={[0, TAGGER_NUT_MM / 2, 0]}>
              <cylinderGeometry args={[4.2, 4.2, TAGGER_NUT_MM, 6]} />
              <Stainless palette={palette} />
            </mesh>
            <SmaConnector palette={palette} at={[0, TAGGER_NUT_MM, 0]} />
          </group>
        );
      })}
      <mesh position={[panel - 0.6, axis, TAGGER_LED_Z_MM]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[2, 2, 1.2, 16]} />
        <Enamel color={TAGGER_LED} />
      </mesh>
      {TAGGER_VENTS_X_MM.map((x) => (
        <mesh key={x} position={[x, axis + TAGGER_HALF_MM + 0.05, 0]}>
          <boxGeometry args={[3, 0.2, TAGGER_WIDTH_MM - 60]} />
          <Enamel color="#12161d" />
        </mesh>
      ))}
    </group>
  );
}

function SelectionRing({ radius, color }: { radius: number; color: string }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.6, 0]}>
      <ringGeometry args={[radius, radius + 3, 48]} />
      <meshBasicMaterial
        color={color}
        transparent
        opacity={0.9}
        depthWrite={false}
      />
    </mesh>
  );
}

function HoverRing({ radius, color }: { radius: number; color: string }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.4, 0]}>
      <ringGeometry args={[radius, radius + 1.6, 48]} />
      <meshBasicMaterial
        color={color}
        transparent
        opacity={0.45}
        depthWrite={false}
      />
    </mesh>
  );
}

/** Small index chip shown on a component while a beam is being drawn. */
function BeamOrderBadge({ order, height }: { order: number; height: number }) {
  // Two things this Html must not do: scale with distance (distanceFactor is a
  // perspective idea — under an orthographic camera it inflates the element to
  // thousands of pixels), and swallow pointer events (drei's wrapper div sits
  // over the canvas and would eat every click meant for a part; the
  // builderHtmlLayer class disables that).
  return (
    <Html
      position={[0, height + 26, 0]}
      center
      zIndexRange={[0, 0]}
      className="builderHtmlLayer"
    >
      <span className="builderOrderBadge">{order}</span>
    </Html>
  );
}

/** how much of a faded part's opacity is left */
const FADED_OPACITY = 0.18;

export type ComponentMeshProps = {
  component: BuilderComponent;
  palette: ScenePalette;
  selected: boolean;
  hovered: boolean;
  showLabel: boolean;
  /** draw posts, risers and post adapters (the view's posts toggle) */
  showPosts: boolean;
  /** 1-based position in the beam currently being drawn, if any */
  beamOrder?: number;
  /** a connection leaves from this part's stub, so the stub is not drawn */
  stubTaken?: boolean;
  /** the standalone stage carrying this optic, if any */
  mountedStage?: BuilderComponent;
  /** drawn faint, as a member of a faded group */
  faded?: boolean;
  /**
   * Handed the part's id, so one stable handler serves every part and a
   * part re-renders only when its own props change.
   */
  onPointerDown: (id: string, event: ThreeEvent<PointerEvent>) => void;
  onPointerOver: (id: string, event: ThreeEvent<PointerEvent>) => void;
  onPointerOut: (id: string, event: ThreeEvent<PointerEvent>) => void;
};

/**
 * What decides which meshes a part's model mounts: everything about it but
 * where it stands on the table and which way it faces, which a drag changes
 * on every step without adding or removing a mesh.
 */
function modelSignature(
  component: BuilderComponent,
  showPosts: boolean,
  stubTaken: boolean,
  mountedHeight: number | null,
): string {
  const placed = { ...component, position: component.position[1], orientation: component.symbol || component.type === "mirror-mount" ? component.orientation : undefined };
  return JSON.stringify([placed, showPosts, stubTaken, mountedHeight]);
}

/** What a model is drawn from beyond the component itself. */
type ModelContext = {
  modelProps: ModelProps;
  /** a connection leaves from the part's stub, so the stub is not drawn */
  stubTaken: boolean;
};

/**
 * Each kind's 3D model. A Record, so a kind added to ComponentType without
 * a model here fails to compile rather than drawing nothing.
 */
const COMPONENT_MODELS: Record<
  ComponentType,
  (component: BuilderComponent, context: ModelContext) => ReactNode
> = {
  "laser-source": (component, { modelProps }) => <LaserSource {...modelProps} light={laserLightColor(component)} length={laserLengthMm(component)} on={component.on !== false} />,
  "fiber-collimator": (_, { modelProps, stubTaken }) => (
    <FiberCollimator {...modelProps} stub={!stubTaken} />
  ),
  "mirror-mount": (component, { modelProps }) => <MirrorMount {...modelProps} orientation={component.orientation} />,
  "beam-splitter": (_, { modelProps }) => <BeamSplitter {...modelProps} />,
  lens: (component, { modelProps }) => (
    <Lens
      {...modelProps}
      shape={fieldValue(component, "lensShape")}
      focalLength={fieldValue(component, "focalLength")}
    />
  ),
  waveplate: (_, { modelProps }) => <Waveplate {...modelProps} />,
  polarizer: (_, { modelProps }) => <Waveplate {...modelProps} />,
  filter: (_, { modelProps }) => <Filter {...modelProps} />,
  iris: (_, { modelProps }) => <Iris {...modelProps} />,
  sample: (component, { modelProps: { palette, axis } }) => (
    <Sample
      palette={palette}
      axis={axis}
      stage={component.sampleStage ?? "below"}
      left={component.sampleStageLeft === true}
      stageColor={component.stageColor ?? palette.stage}
      color={component.color ?? DEFAULT_SAMPLE_COLOR}
      opacity={fieldValue(component, "opacity")}
    />
  ),
  "paul-trap": (_, { modelProps }) => <PaulTrap {...modelProps} />,
  cavity: (component, { modelProps }) => (
    <Cavity
      {...modelProps}
      length={fieldValue(component, "cavityLength")}
      light={innerLight(component)}
    />
  ),
  particle: (component, { modelProps: { axis } }) => (
    <Particle
      axis={axis}
      color={component.color ?? DEFAULT_PARTICLE_COLOR}
      radius={fieldValue(component, "particleRadius")}
    />
  ),
  photodiode: (_, { modelProps, stubTaken }) => <Photodiode {...modelProps} stub={!stubTaken} />,
  "beam-block": (_, { modelProps }) => <BeamBlock {...modelProps} />,
  monitor: (_, { modelProps }) => <MonitorCard {...modelProps} />,
  objective: (component, { modelProps }) => (
    <Objective
      {...modelProps}
      length={fieldValue(component, "objectiveLength")}
      stageColor={component.stageColor ?? modelProps.palette.stage}
    />
  ),
  block: (component, { modelProps }) => (
    <GenericBlock {...modelProps} size={blockSize(component)} symbol={component.symbol} yaw={yawOf(component)} />
  ),
  aom: (_, { modelProps }) => <Aom {...modelProps} />,
  eom: (_, { modelProps }) => <Eom {...modelProps} />,
  "faraday-isolator": (_, { modelProps }) => <FaradayIsolator {...modelProps} />,
  "faraday-rotator": (_, { modelProps }) => <FaradayRotator {...modelProps} />,
  "delay-line": (component, { modelProps }) => (
    <DelayLine
      {...modelProps}
      rail={delayRailMm(component)}
      arm={delayArmMm(component)}
      light={innerLight(component)}
    />
  ),
  periscope: (component, { modelProps }) => (
    <Periscope {...modelProps} riseMm={periscopeRiseMm(component)} turnDeg={periscopeTurnDeg(component)} />
  ),
  "translation-stage": (component, { modelProps: { palette } }) => (
    <Stand><TranslationStage palette={palette} axes={stageAxes(component)} color={component.stageColor ?? palette.stage} standalone /></Stand>
  ),
  camera: (_, { modelProps }) => <CameraBody {...modelProps} />,
  spectrometer: (_, { modelProps }) => <Spectrometer {...modelProps} />,
  "single-photon-detector": (_, { modelProps }) => <SinglePhotonDetector {...modelProps} />,
  "time-tagger": (_, { modelProps }) => <TimeTagger {...modelProps} />,
};

export const ComponentMesh = memo(function ComponentMesh({
  component,
  palette,
  selected,
  hovered,
  showLabel,
  showPosts,
  beamOrder,
  stubTaken = false,
  mountedStage,
  faded = false,
  onPointerDown,
  onPointerOver,
  onPointerOut,
}: ComponentMeshProps) {
  const top = componentTop(component);
  const radius = componentRadius(component);
  const [x, axis, z] = component.position;
  const mountedHeight = mountedStage?.type === "translation-stage" ? standaloneStageHeight(mountedStage) : null;
  const referenceXMm = componentReferenceX(component);
  const standTransform = useMemo(
    () => componentStandMatrix(component.orientation, axis, referenceXMm),
    [component.orientation, axis, referenceXMm],
  );
  const headTransform = useMemo(() => standTransform.clone().invert(), [standTransform]);
  const mirrorFoot = component.type === "mirror-mount" ? mirrorSupport(component.orientation, axis).topMm : undefined;
  const modelProps = useMemo<ModelProps>(
    () => ({ palette, color: component.color, axis }),
    [palette, component.color, axis],
  );

  // Every solid part casts and catches the key light's shadow; glass and the
  // flat selection rings don't (a transmissive optic throwing a solid shadow
  // is exactly the fake look the glass is there to avoid).
  const group = useRef<Group>(null);
  const signature = modelSignature(component, showPosts, stubTaken, mountedHeight);
  useLayoutEffect(() => {
    group.current?.traverse((object) => {
      if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
      const solid =
        !(object.material instanceof MeshPhysicalMaterial) &&
        !object.material.transparent;
      object.castShadow = solid;
      object.receiveShadow = solid;
    });
  }, [signature]);

  // a faded part wears see-through copies of its materials and casts
  // no shadow; the originals come back when it is shown again. Rerun whenever
  // the meshes or their materials may have changed.
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    const root = group.current;
    if (!faded || !root) return;
    const swapped: { mesh: Mesh; material: Material; castShadow: boolean }[] = [];
    root.traverse((object) => {
      if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
      const material = object.material as Material;
      const faint = material.clone();
      faint.transparent = true;
      faint.opacity = material.opacity * FADED_OPACITY;
      faint.depthWrite = false;
      swapped.push({ mesh: object, material, castShadow: object.castShadow });
      object.material = faint;
      object.castShadow = false;
    });
    invalidate();
    return () => {
      for (const { mesh, material, castShadow } of swapped) {
        (mesh.material as Material).dispose();
        mesh.material = material;
        mesh.castShadow = castShadow;
      }
      invalidate();
    };
  }, [faded, signature, modelProps, selected, hovered, invalidate]);

  const { id } = component;
  const handlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => onPointerDown(id, event),
    [id, onPointerDown],
  );
  const handlePointerOver = useCallback(
    (event: ThreeEvent<PointerEvent>) => onPointerOver(id, event),
    [id, onPointerOver],
  );
  const handlePointerOut = useCallback(
    (event: ThreeEvent<PointerEvent>) => onPointerOut(id, event),
    [id, onPointerOut],
  );

  return (
    <SpaceRendering.Provider value={palette.theme === "space"}>
    <PostsVisible.Provider value={showPosts}>
    <StandTransform.Provider value={standTransform}>
    <group
      ref={group}
      // The table frame keeps labels and selection rings level.
      position={[x, axis, z]}
      quaternion={fromYawDeg(yawOf(component))}
      onPointerDown={handlePointerDown}
      onPointerOver={handlePointerOver}
      onPointerOut={handlePointerOut}
    >
      {/* Model coordinates put the optical centre at (referenceXMm, axis, 0). */}
      <group position={[0, -axis, 0]}>
      <group position={[-referenceXMm, 0, 0]}>
        <MountedOnStage.Provider value={mountedHeight}>
          <group name="component-head" matrix={headTransform} matrixAutoUpdate={false}>
          {COMPONENT_MODELS[component.type](component, { modelProps, stubTaken })}
          </group>
        </MountedOnStage.Provider>

        <group position={mirrorFoot ? [mirrorFoot[0], 0, mirrorFoot[2]] : [0, 0, 0]}>
        {hovered && !selected ? (
          palette.trace ? (
            <TraceRing radiusMm={radius} coreMm={0.6} color={palette.trace} opacity={0.45} bloom={false} liftMm={0.4} />
          ) : (
            <HoverRing radius={radius} color={palette.hover} />
          )
        ) : null}
        {selected ? (
          palette.trace ? (
            <TraceRing radiusMm={radius} coreMm={1} color={palette.trace} opacity={0.95} bloom liftMm={0.6} />
          ) : (
            <SelectionRing radius={radius} color={palette.accent} />
          )
        ) : null}
        </group>
        {beamOrder ? (
          <BeamOrderBadge order={beamOrder} height={axis + top} />
        ) : null}

        {showLabel && !component.host ? (
          <TabletopLabel
            id={component.id}
            style={palette.theme}
            geometryToken={JSON.stringify([signature, component.orientation])}
            selected={selected}
            hovered={hovered}
            faded={faded}
          >
            {componentDisplayName(component)}
          </TabletopLabel>
        ) : null}
      </group>
      </group>
    </group>
    </StandTransform.Provider>
    </PostsVisible.Provider>
    </SpaceRendering.Provider>
  );
});
