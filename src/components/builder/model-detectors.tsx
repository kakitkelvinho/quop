"use client";

// Detectors and their kin: monitor card, beam block, photodiode, camera, spectrometer, SPCM, time tagger.

import { Edges } from "@react-three/drei";
import { DoubleSide } from "three";
import { useMemo } from "react";
import { BlockSymbolFaces } from "@/components/builder/block-symbol";
import { MONITOR_CARD_RADIUS_MM } from "@/components/builder/monitor";
import { HalEye } from "@/components/builder/theme-space-parts";
import { type Vec3, type BlockSymbol, DEFAULT_BLOCK_COLOR, DEFAULT_PHOTODIODE_COLOR } from "@/components/builder/types";
import {
  PD_RADIUS, photodiodeStubPoints, PD_CHIP_SIDE_MM, exposedBarrel, CAMERA_FRONT_X, CAMERA_MOUNT_RING,
  CAMERA_DEPTH_MM, CAMERA_OPENING_RADIUS_MM, SPECTROMETER_BODY_MM, SPECTROMETER_PORT,
  SPECTROMETER_PORT_RADIUS_MM, SPCM_FACE_X, FC_FLANGE_DEPTH_MM, FC_BARREL_LENGTH_MM, FC_TIP_LENGTH_MM,
  SPCM_DEPTH_MM, FC_TIP_RADIUS_MM, SPCM_JACK_Z_MM, SPCM_JACK_DROP_MM, TAGGER_DEPTH_MM, TAGGER_PANEL_MM,
  TAGGER_INPUTS, taggerInputZ, TAGGER_NUT_MM,
} from "@/components/builder/model-dimensions";
import { Stand,
  annulus, Bevelled, CERAMIC, componentBodyColor, Enamel, FIBER_JACKET, GOLD, Hardware, type ModelProps,
  Pillar, RoundedBox, SENSOR_SILICON, SmaConnector, Stainless, stubCurve, Support,
} from "@/components/builder/model-kit";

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
export function MonitorCard({ palette, axis }: ModelProps) {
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

export function BeamBlock({ palette, axis }: ModelProps) {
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
 * A plain box for any part the builder doesn't draw: the user sets its
 * dimensions, colour and label. A Faraday rotator is this block between two
 * beam cubes.
 */
export function GenericBlock({ palette, color, axis, size, symbol, yaw }: ModelProps & { size: Vec3; symbol?: BlockSymbol; yaw?: number }) {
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

export function Photodiode({ palette, color, axis, stub }: ModelProps & { stub: boolean }) {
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
 * A scientific CMOS camera: a flat box, shallow along the beam, with the
 * C-mount on the axis in the middle of the front face (-x).
 */
const CAMERA_HALF_MM = 25;

export function CameraBody({ palette, color, axis }: ModelProps) {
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

export function Spectrometer({ palette, color, axis }: ModelProps) {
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

export function SinglePhotonDetector({ palette, color, axis }: ModelProps) {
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

export function TimeTagger({ palette, axis }: ModelProps) {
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
