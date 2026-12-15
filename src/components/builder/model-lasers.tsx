"use client";

// Laser heads, on the bench and in the space theme.

import { useContext } from "react";
import { LABEL_FOOT_NAME } from "@/components/builder/label-foot";
import { HalEye } from "@/components/builder/theme-space-parts";
import { laserLayout, exposedBarrel, LASER_ARROW } from "@/components/builder/model-dimensions";
import { Stand,
  Bevelled, EMITTER_RED, Enamel, ENAMEL_ROUGHNESS, type ModelProps, PostsVisible, RoundedBox, Stainless,
  Support,
} from "@/components/builder/model-kit";

/** thickness of the laser's mounting plates, along the laser */
const LASER_FOOT_MM = 6;

/** how far in from each end of the head its mounting plates sit; 14 puts them at ±34 on the default head */
const LASER_FOOT_INSET_MM = 14;

/** `on` false: the emitter goes dark, like a closed shutter (#463) */
export function LaserSource({ palette, axis, light, length, on }: ModelProps & { light: string; length: number; on: boolean }) {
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
