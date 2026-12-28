"use client";

// Parts that steer light: mirrors, the periscope, Faraday parts, the delay line and the beam cube.

import { Shape, Path, ExtrudeGeometry, Vector3, Quaternion } from "three";
import { useContext, useMemo } from "react";
import type { ScenePalette } from "@/components/builder/scene-theme";
import { type Quat } from "@/components/builder/quaternion";
import { MIRROR_FRAME_ARM_MM, MIRROR_FRAME_HALF_MM, MIRROR_FRAME_BEVEL_MM, MIRROR_FRAME_DEPTH_MM, MIRROR_FRAME_X_MM, mirrorSupport } from "@/components/builder/mirror-support";
import { D_MIRROR_EDGE_MM, periscopeSurfaces } from "@/components/builder/component-surfaces";
import { DEFAULT_MOUNT_COLOR, type Vec3 } from "@/components/builder/types";
import { DELAY_RAIL_DROP_MM, DELAY_DRIVE_MM, BEAM_CUBE_EDGE_MM } from "@/components/builder/model-dimensions";
import {
  Support, PostsVisible, MountedOnStage, Stand,
  Anodised, Bevelled, componentBodyColor, Enamel, Glass, GLASS_CYAN, Hardware, type ModelProps, NO_RAYCAST,
  OPTIC_D, Pillar, PLATE, RoundedBox, Stainless,
} from "@/components/builder/model-kit";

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
export function MirrorMount({ palette, color, axis, orientation, post = true }: ModelProps & { orientation: Quat; post?: boolean }) {
  const frame = componentBodyColor(palette, color, DEFAULT_MOUNT_COLOR);
  const corner = LIOP_FRAME_HALF - LIOP_FRAME_ARM / 2;
  const support = mirrorSupport(orientation, axis);
  const posts = useContext(PostsVisible);
  const armMm = new Vector3(...support.mountContactMm).sub(new Vector3(...support.topMm));
  const armTurn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), armMm.clone().normalize());
  const mountedHeight = useContext(MountedOnStage);
  const stageArmMm = new Vector3(support.topMm[0], 0, support.topMm[2]);
  return (
    <group>
      <Stand>{post && posts ? <>
        <group position={[support.topMm[0], 0, support.topMm[2]]}>
          <Pillar palette={palette} top={support.topMm[1]} />
        </group>
        {support.joint ? <>
          {mountedHeight !== null ? <mesh
            position={[stageArmMm.x / 2, mountedHeight, stageArmMm.z / 2]}
            quaternion={new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), stageArmMm.clone().normalize())}
          >
            <cylinderGeometry args={[5, 5, stageArmMm.length(), 16]} />
            <Support palette={palette} />
          </mesh> : null}
          <mesh name="mirror-support-arm" position={new Vector3(...support.topMm).addScaledVector(armMm, 0.5)} quaternion={armTurn}>
            <cylinderGeometry args={[3, 3, armMm.length(), 16]} />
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

/** Half a disc of glass in the x = 0 plane, its straight edge `cutBackMm` short of the reflecting edge, `depth` thick toward +x. */
function halfDisc(cutBackMm: number, depth: number) {
  const radius = OPTIC_D / 2;
  const halfChord = Math.sqrt(radius ** 2 - cutBackMm ** 2);
  const start = Math.atan2(halfChord, -cutBackMm);
  const shape = new Shape();
  // Shape x runs along local −z once turned, so the round side is drawn at positive x.
  shape.moveTo(cutBackMm - D_MIRROR_EDGE_MM, -halfChord);
  shape.absarc(-D_MIRROR_EDGE_MM, 0, radius, start - Math.PI, Math.PI - start, false);
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 32 }).rotateY(Math.PI / 2);
}

/**
 * The holder behind the glass, seen from above. Its open side slopes back at 45°, as a pickoff
 * mirror's bevel does, so light passing the straight edge of a 45° fold clears the hardware.
 */
function dMirrorHolder() {
  const shape = new Shape();
  shape.moveTo(-3, -1);
  shape.lineTo(-3, 24);
  shape.lineTo(-12, 24);
  shape.lineTo(-12, 8);
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth: 40, bevelEnabled: false }).translate(0, 0, -20).rotateX(-Math.PI / 2);
}

const D_MIRROR_FACE_GEOMETRY = halfDisc(0, 0.6).translate(-0.6, 0, 0);
const D_MIRROR_GLASS_GEOMETRY = halfDisc(3, 2.4).translate(-3, 0, 0);
const D_MIRROR_HOLDER_GEOMETRY = dMirrorHolder();

/** A D-shaped pickoff mirror, held from its round side so nothing stands beyond its straight edge. */
export function DMirror({ palette, color, axis, edgeSide }: ModelProps & { edgeSide: 1 | -1 }) {
  return (
    <group>
      <Stand><group position={[-7, 0, -14 * edgeSide]}><Pillar palette={palette} top={axis - 20} /></group></Stand>
      {/* half a turn about x carries the straight edge to the other side; every shape here is even in height */}
      <group position={[0, axis, 0]} rotation={[edgeSide === 1 ? 0 : Math.PI, 0, 0]}>
        <mesh geometry={D_MIRROR_HOLDER_GEOMETRY}>
          <meshStandardMaterial color={componentBodyColor(palette, color, DEFAULT_MOUNT_COLOR)} roughness={0.36} metalness={0.4} />
        </mesh>
        <mesh geometry={D_MIRROR_GLASS_GEOMETRY}>
          <meshStandardMaterial color="#9fe6b4" emissive="#3fbf6a" emissiveIntensity={0.6} roughness={0.15} metalness={0} />
        </mesh>
        <mesh geometry={D_MIRROR_FACE_GEOMETRY}>
          <meshStandardMaterial color="#ffffff" roughness={0.04} metalness={1} envMapIntensity={3.2} />
        </mesh>
      </group>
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

export function Periscope({ palette, color, axis, riseMm, turnDeg }: ModelProps & { riseMm: number; turnDeg: number }) {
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

export function FaradayIsolator({ palette, axis }: ModelProps) {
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

export function FaradayRotator({ palette, axis }: ModelProps) {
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

export function DelayLine({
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

export function BeamSplitter({ palette, color, axis }: ModelProps) {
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
