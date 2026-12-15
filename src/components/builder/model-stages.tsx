"use client";

// Translation stages and the bases that put a part on one.

import { useContext, type ReactNode } from "react";
import type { ScenePalette } from "@/components/builder/scene-theme";
import { LABEL_FOOT_NAME } from "@/components/builder/label-foot";
import { type BuilderComponent, stageAxes, type StageAxisSelection } from "@/components/builder/types";
import { Hardware, MountedOnStage, PostsVisible, RoundedBox, Stainless, Support } from "@/components/builder/model-kit";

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

export function standaloneStageHeight(stage: BuilderComponent): number {
  return stageHeight(stageAxes(stage).length as 1 | StageAxes);
}

/**
 * A micrometer head along local +x from its mounting face: a stainless
 * sleeve, then the knurled thimble and a small ratchet cap. Turned by the
 * caller to point out of the side it drives.
 */
export function Micrometer({ palette }: { palette: ScenePalette }) {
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
export function StageFinish({ color }: { color: string }) {
  return <meshStandardMaterial color={color} roughness={0.5} metalness={0.25} />;
}

/** The bearing seam between two plates: a light line, proud of the plates' rounded edges. */
export function StageSeam({ palette }: { palette: ScenePalette }) {
  return <meshStandardMaterial color={palette.stageSeam} roughness={0.35} metalness={0.5} />;
}

export function TranslationStage({ palette, axes, color, standalone = false }: { palette: ScenePalette; axes: StageAxes | StageAxisSelection; color: string; standalone?: boolean }) {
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

export function StagePost({ palette, from, top }: { palette: ScenePalette; from: number; top: number }) {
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
export function StageBase({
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
