"use client";

// The shared kit the part models are built from: materials, posts, rounded and bevelled blocks.
// SHADING.md says why every material goes through these helpers.

import { RoundedBox as DreiRoundedBox } from "@react-three/drei";
import type { componentStandMatrix } from "@/components/builder/component-stand";
import { Shape, Path, ExtrudeGeometry, CatmullRomCurve3, Vector3, type Side } from "three";
import { createContext, type ComponentProps, useContext, type ReactNode } from "react";
import type { ScenePalette } from "@/components/builder/scene-theme";
import { LABEL_FOOT_NAME } from "@/components/builder/label-foot";
import type { Vec3 } from "@/components/builder/types";
import { OPTIC_DIAMETER_MM } from "@/components/builder/model-dimensions";

export const GLASS_BLUE = "#bfe3ff";
export const GLASS_CYAN = "#9fd8e0";
export const PLATE_AMBER = "#f4e2b0";
/** a quarter-wave plate, told from a half-wave plate's amber */
export const PLATE_ROSE = "#e9a9c4";
export const DICHROIC_VIOLET = "#9f86ff";
export const CRYSTAL_GREEN = "#b9f2cf";
export const FILTER_TEAL = "#79b5a4";
export const EMITTER_RED = "#ff5c5c";
export const SAMPLE_COPPER = "#c98a53";
export const CERAMIC = "#f2eee6";
export const FIBER_JACKET = "#f2c200";
export const GOLD = "#d4a93c";
export const SENSOR_SILICON = "#2c3a63";
export const CRYSTAL_CLEAR = "#dff3f5";
export const CRYSTAL_AMBER = "#f3d9a0";
/** the sound wavefronts drawn inside an AOM's crystal */
export const ACOUSTIC_TEAL = "#2f7f86";

/** `axis` is the component's height: the model draws its optical centre there. */
export type ModelProps = { palette: ScenePalette; color?: string; axis: number };

/**
 * Whether posts are drawn: the view's toggle, read by every post, riser and
 * post adapter. A context rather than a prop so the models don't each thread
 * it through to their `Pillar`.
 */
export const PostsVisible = createContext(true);
export const SpaceRendering = createContext(false);

const BEVEL_MAX_MM = 0.6;

export function RoundedBox({ radius = 0.05, args, ...props }: ComponentProps<typeof DreiRoundedBox>) {
  const space = useContext(SpaceRendering);
  const [widthMm = 1, heightMm = 1, depthMm = 1] = args ?? [];
  const radiusMm = space
    ? Math.max(0.05, Math.min(radius, BEVEL_MAX_MM, Math.min(widthMm, heightMm, depthMm) / 2 - 0.05))
    : radius;
  return <DreiRoundedBox {...props} args={args} radius={radiusMm} />;
}

export function componentBodyColor(palette: ScenePalette, color: string | undefined, defaultColor: string): string {
  // Defaults may already be saved in a Setup; resolve them only for rendering (ADR 0001).
  const isDefault = !color || color.toLowerCase() === defaultColor.toLowerCase();
  if (isDefault && palette.mount) return palette.mount;
  return palette.theme === "space" && isDefault
    ? palette.body
    : color ?? defaultColor;
}

export function Support({ palette }: { palette: ScenePalette }) {
  return palette.theme === "space"
    ? <meshStandardMaterial color={palette.post} roughness={0.85} metalness={0} />
    : <Enamel color={palette.post} />;
}
export const MountedOnStage = createContext<number | null>(null);
export const StandTransform = createContext<ReturnType<typeof componentStandMatrix> | null>(null);

export function Stand({ children }: { children: ReactNode }) {
  const matrix = useContext(StandTransform);
  return <group name="component-stand" matrix={matrix ?? undefined} matrixAutoUpdate={false}>{children}</group>;
}

/** Glow and the parts inside a host must not catch the pointer. */
export const NO_RAYCAST = () => null;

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
export const OPTIC_D = OPTIC_DIAMETER_MM;
/** SR100 plate footprint, mm. Roughly 2x the optic. */
export const PLATE = 49;

// ---------------------------------------------------------------------------
// Shared hardware
// ---------------------------------------------------------------------------

/**
 * A rounded square with a central bore, extruded — the front plate of a STAR
 * mount. Built once at module scope: geometry construction needs no GL
 * context, and every mount on the bench shares the same casting.
 */
export function boredPlate(size: number, corner: number, bore: number, depth: number) {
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

/** A flat ring, extruded along +z: mount bodies, dials, trap holders. */
export function annulus(outerRadius: number, innerRadius: number, depth: number) {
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

/** A curve through a fibre stub's points. */
export function stubCurve(points: [number, number, number][]) {
  return new CatmullRomCurve3(points.map((point) => new Vector3(...point)));
}
/**
 * Everything that isn't bare steel or glass is drawn as glossy enamel: a
 * dielectric, so its colour stays saturated instead of being darkened by a
 * metallic term, with a tight highlight from the overhead ring lights.
 */
export const ENAMEL_ROUGHNESS = 0.18;
const ENAMEL_METALNESS = 0.04;

export function Enamel({ color, side }: { color: string; side?: Side }) {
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
export function Anodised({ color, side }: { color: string; side?: Side }) {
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
export function Glass({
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

export function Stainless({ palette }: { palette: ScenePalette }) {
  return (
    <meshStandardMaterial
      color={palette.metal}
      roughness={0.3}
      metalness={0.85}
    />
  );
}

/** Knurled hardware stays darker than the optics; screw heads keep brighter steel. */
export function Hardware({ palette }: { palette: ScenePalette }) {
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

export function Pillar({ palette, top }: { palette: ScenePalette; top: number }) {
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
export function SlimRod({ palette, top }: { palette: ScenePalette; top: number }) {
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
 * A box with its edges rounded off, so no corner reads as a knife edge. The
 * radius is held under half the thinnest side, which a rounded box needs.
 */
export function Bevelled({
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

/** An SMA stub pointing up from `at`: a stainless body and a gold pin. */
export function SmaConnector({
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
