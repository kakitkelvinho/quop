"use client";

// What the light is aimed at: samples and their stages, the Paul trap, the cavity and its particle.

import { Vector2 } from "three";
import { useContext, useMemo } from "react";
import type { ScenePalette } from "@/components/builder/scene-theme";
import { clamp, type BuilderComponent, fieldValue, CAVITY_LENGTH_RANGE_MM } from "@/components/builder/types";
import { Stand,
  type ModelProps, MountedOnStage, NO_RAYCAST, OPTIC_D, PostsVisible, RoundedBox, SAMPLE_COPPER, Stainless,
  Support,
} from "@/components/builder/model-kit";
import {
  Micrometer, StageBase, StageFinish, stageHeight, StagePost, StageSeam, TranslationStage,
} from "@/components/builder/model-stages";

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

export function Sample({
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
export function PaulTrap({ palette, axis }: ModelProps) {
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
export function innerLight(component: BuilderComponent): string | null {
  return component.lightHidden ? null : fieldValue(component, "lightColor");
}

/** Two facing concave mirrors along local x, floating, with the mode between. */
export function Cavity({ axis, length, light }: ModelProps & { length: number; light: string | null }) {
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
export function Particle({ axis, color, radius }: { axis: number; color: string; radius: number }) {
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
