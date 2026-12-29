"use client";

// Parts that shape light: lenses, waveplates, filters, irises, collimators, modulators and the objective.

import { Vector2, DoubleSide } from "three";
import { useMemo, useContext } from "react";
import {
  type LensShape, clamp, FOCAL_LENGTH_RANGE_MM, DEFAULT_MOUNT_COLOR, DEFAULT_OBJECTIVE_COLOR,
  OBJECTIVE_LENGTH_RANGE_MM,
} from "@/components/builder/types";
import {
  collimatorStubPoints, AOM_CRYSTAL, AOM_SMA_RISE_MM, EOM_SIDE, EOM_LENGTH, EOM_SMA_RISE_MM, NONLINEAR_CRYSTAL_MM,
} from "@/components/builder/model-dimensions";
import { Stand,
  ACOUSTIC_TEAL, annulus, Anodised, Bevelled, boredPlate, componentBodyColor, CRYSTAL_AMBER, CRYSTAL_CLEAR, CRYSTAL_GREEN, DICHROIC_VIOLET,
  Enamel, FIBER_JACKET, FILTER_TEAL, Glass, GLASS_BLUE, GOLD, Hardware, type ModelProps, NO_RAYCAST, OPTIC_D,
  Pillar, PLATE_AMBER, PostsVisible, RoundedBox, SlimRod, SmaConnector, Stainless, stubCurve,
} from "@/components/builder/model-kit";
import { StageBase } from "@/components/builder/model-stages";

/** SR100 front plate: 49 mm square, 25.4 mm clear aperture, 8 mm thick. */
/** Filter holder: smaller plate, square window cut by a generous bore. */
const FILTER_PLATE_GEOMETRY = boredPlate(38, 5, 22, 6);

const DICHROIC_PLATE_GEOMETRY = boredPlate(42, 5, OPTIC_D + 1, 4);
const ROTATION_BODY_GEOMETRY = annulus(24, OPTIC_D / 2 + 0.6, 10);
const ROTATION_DIAL_GEOMETRY = annulus(21, OPTIC_D / 2 + 1.2, 3);
const COLLIMATOR_PLATE_GEOMETRY = boredPlate(32, 4, 12, 8);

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

export function Lens({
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
export function Waveplate({ palette, color, axis, tint = PLATE_AMBER }: ModelProps & { tint?: string }) {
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
          color={tint}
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

/** A coloured plate in an open ring, so the light it passes is seen going through. Its coated face is local +x. */
export function DichroicMirror({ palette, color, axis }: ModelProps) {
  return (
    <group>
      <Stand><Pillar palette={palette} top={axis - 20} /></Stand>
      <mesh geometry={DICHROIC_PLATE_GEOMETRY} position={[0, axis, 0]} rotation={[0, -Math.PI / 2, 0]}>
        <Anodised color={componentBodyColor(palette, color, DEFAULT_MOUNT_COLOR)} />
      </mesh>
      <mesh position={[-1.5, axis, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[OPTIC_D / 2, OPTIC_D / 2, 3, 40]} />
        <meshStandardMaterial color={DICHROIC_VIOLET} roughness={0.08} metalness={0.5} transparent opacity={0.6} depthWrite={false} />
      </mesh>
    </group>
  );
}

export function Filter({ palette, color, axis }: ModelProps) {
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

export function Iris({ palette, color, axis }: ModelProps) {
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
 * A fiber collimator: the barrel through a small plate on the pillar, its
 * connector out the back and the jacket curling down to the table. A beam can
 * start here (fiber out) or end here (fiber in).
 */
export function FiberCollimator({ palette, color, axis, stub }: ModelProps & { stub: boolean }) {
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

export function Objective({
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
 * An acousto-optic modulator, drawn bare: the crystal with the beam along x
 * and a piezo transducer bonded to its +z side that launches the sound wave
 * across it toward -z. The wavefronts are faint sheets, so the grating the beam
 * diffracts off can be seen. The transducer sits on the side so the orders part
 * flat on the table.
 */
export function Aom({ palette, axis }: ModelProps) {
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

/** A small polished crystal on a block, held from above by a slim clamp, its two faces open to the light. */
export function NonlinearCrystal({ palette, axis }: ModelProps) {
  const [length, height, width] = NONLINEAR_CRYSTAL_MM;
  const base = axis - height / 2;
  return (
    <group>
      <Stand><Pillar palette={palette} top={base - 5} /></Stand>
      <RoundedBox args={[length + 6, 5, width + 16]} radius={1} smoothness={2} position={[0, base - 2.5, 0]}>
        <Anodised color={palette.anodise} />
      </RoundedBox>
      <Bevelled args={NONLINEAR_CRYSTAL_MM} radiusMm={0.4} position={[0, axis, 0]}>
        <Glass tint={CRYSTAL_GREEN} dense thickness={width} />
      </Bevelled>
      <RoundedBox args={[length - 4, 2.5, width + 16]} radius={0.8} smoothness={2} position={[0, axis + height / 2 + 1.25, 0]}>
        <Anodised color={palette.anodise} />
      </RoundedBox>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[0, axis + 1, side * (width / 2 + 5)]}>
          <cylinderGeometry args={[1.4, 1.4, height + 5, 14]} />
          <Stainless palette={palette} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * An electro-optic modulator, drawn bare: a long crystal bar along the beam
 * between gold electrodes top and bottom, wired up to an SMA.
 */
export function Eom({ palette, axis }: ModelProps) {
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
