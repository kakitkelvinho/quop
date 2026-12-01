"use client";

import { Html, OrbitControls, OrthographicCamera, useCursor } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState, type RefObject } from "react";
import { BoxGeometry, Quaternion, Vector3 } from "three";

import { publishCameraOrientation } from "@/components/builder/camera-orientation";
import { useScenePalette } from "@/components/builder/scene-theme";

import { BEAM_COLOURS } from "./beam-colours";
import { SideLoupe } from "./side-loupe";
import type { Slice } from "./slices";
import { Tex } from "./tex";

export type ViewId = "iso" | "face" | "edge";

// millimetres; the beam runs along +x and the film faces -x
const CHIP = { sideMm: 10, thicknessMm: 1 } as const;
const BEAM_LENGTH_MM = 9;
/** a press that moves less than this, in pixels, is a click; more is a drag of the view */
const CLICK_SLOP_PX = 4;
const chipBox = new BoxGeometry(CHIP.thicknessMm, CHIP.sideMm, CHIP.sideMm);


const VIEWS: Record<ViewId, [number, number, number]> = {
  iso: [-30, 16, 30],
  face: [-40, 0, 0],
  edge: [0, 0, 40],
};

// the beams are drawn, not picked: a click on one is a click on the empty table
const noRaycast = () => null;

// how far past the end of its arrow a label sits, mm
const LABEL_GAP_MM = 0.9;

/** `labelAt` puts the label in line with the arrow, past its butt (the incident beam) or past its tip (R and T). */
function Beam({ fromX, toX, y, colour, label, labelAt }: { fromX: number; toX: number; y: number; colour: string; label: string; labelAt: "butt" | "tip" }) {
  const direction = Math.sign(toX - fromX);
  return (
    <group position={[0, y, 0]}>
      <mesh position={[(fromX + toX) / 2, 0, 0]} rotation={[0, 0, Math.PI / 2]} raycast={noRaycast}>
        <cylinderGeometry args={[0.12, 0.12, Math.abs(toX - fromX) - 0.8, 16]} />
        <meshBasicMaterial color={colour} />
      </mesh>
      <mesh position={[toX - direction * 0.4, 0, 0]} rotation={[0, 0, -direction * Math.PI / 2]} raycast={noRaycast}>
        <coneGeometry args={[0.38, 0.8, 24]} />
        <meshBasicMaterial color={colour} />
      </mesh>
      <Html position={[labelAt === "butt" ? fromX - direction * LABEL_GAP_MM : toX + direction * LABEL_GAP_MM, 0, 0]} center className="thinFilmBeamLabel" style={{ pointerEvents: "none" }}>
        <Tex source={label} />
      </Html>
    </group>
  );
}

function CameraOrientationPublisher() {
  useFrame(({ camera }) => {
    publishCameraOrientation([camera.quaternion.x, camera.quaternion.y, camera.quaternion.z, camera.quaternion.w]);
  });
  return null;
}

/** How much of the visible height the chip fills when a view is set; the rest is empty space above and below. */
const FILL = 0.75;
const STATUS_BAR_REM = 2.5;
/** the Spectrum drawer's height as a share of the workspace; the page's CSS (.thinFilmDrawer) has the same number */
const DRAWER_SHARE = 0.3;

type Controls = { target: Vector3; update: () => void };

function ViewSetter({ view, drawerOpen }: { view: ViewId; drawerOpen: boolean }) {
  const get = useThree((s) => s.get);
  const controls = useThree((s) => s.controls) as Controls | null;
  const ready = useThree((s) => s.size.height > 0);
  const lastView = useRef<ViewId | null>(null);
  useEffect(() => {
    if (!ready || !controls) return;
    const { camera, size } = get();
    // a new view starts from its own direction; opening or closing the drawer keeps the way the camera is turned
    const offset = lastView.current === view ? camera.position.clone().sub(controls.target) : new Vector3(...VIEWS[view]);
    lastView.current = view;
    camera.position.copy(offset);
    camera.lookAt(0, 0, 0);
    // the chip's height on screen, in mm: its box projected on the camera's up direction
    const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const heightMm = Math.abs(up.x) * CHIP.thicknessMm + Math.abs(up.y) * CHIP.sideMm + Math.abs(up.z) * CHIP.sideMm;
    // the chip is centred in what the status bar and the drawer leave free, not in the whole canvas
    const coveredPx = STATUS_BAR_REM * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) + (drawerOpen ? DRAWER_SHARE * size.height : 0);
    const zoom = (FILL * (size.height - coveredPx)) / heightMm;
    const target = up.clone().multiplyScalar(-(coveredPx / 2) / zoom);
    camera.position.copy(target).add(offset);
    controls.target.copy(target);
    camera.lookAt(target);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    controls.update();
  }, [view, drawerOpen, ready, get, controls]);
  return null;
}

/** The loupe never gets thinner than this fraction of its width, so it stays readable when the face is nearly edge-on. */
const LOUPE_MIN_SQUASH = 0.3;

/**
 * Tilts the loupe's lens like the side face it is on. The face is flat and the camera orthographic,
 * so the face maps to the screen by one affine transform: its two axes (along the beam, and up) land
 * on the screen as two vectors, and CSS applies them to the lens as a matrix. It follows the camera
 * every frame, so orbiting while the loupe is open turns it with the sample.
 */
function LoupeTilt({ lens }: { lens: RefObject<HTMLDivElement | null> }) {
  useFrame(({ camera }) => {
    const element = lens.current;
    if (!element) return;
    const toCamera = new Quaternion().copy(camera.quaternion).invert();
    const along = new Vector3(1, 0, 0).applyQuaternion(toCamera);
    const up = new Vector3(0, 1, 0).applyQuaternion(toCamera);
    // the drawing's x runs along the beam and its y runs down, screen y runs down too
    let a = along.x;
    let b = -along.y;
    const c = -up.x;
    const d = up.y;
    const length = Math.hypot(a, b);
    if (length < LOUPE_MIN_SQUASH) {
      a = length === 0 ? LOUPE_MIN_SQUASH : (a / length) * LOUPE_MIN_SQUASH;
      b = length === 0 ? 0 : (b / length) * LOUPE_MIN_SQUASH;
    }
    element.style.setProperty("transform", `matrix(${a}, ${b}, ${c}, ${d}, 0, 0)`);
  });
  return null;
}

export default function ChipScene({ view, drawerOpen, slices, selected, onSelect, onDeselect }: { view: ViewId; drawerOpen: boolean; slices: Slice[]; selected: boolean; onSelect: () => void; onDeselect: () => void }) {
  const dark = useScenePalette().mode === "dark";
  const ink = dark ? "#ffffff" : "#000000";
  const [hovered, setHovered] = useState(false);
  // where the pointer is on a side face, in the scene: the loupe opens there
  const [loupeAt, setLoupeAt] = useState<[number, number, number] | null>(null);
  const lens = useRef<HTMLDivElement>(null);
  useCursor(hovered);
  return (
    <Canvas className="thinFilmCanvas" gl={{ alpha: true }} onPointerMissed={onDeselect}>
      <OrthographicCamera makeDefault position={VIEWS.iso} zoom={20} near={0.1} far={500} />
      <OrbitControls makeDefault enableDamping target={[0, 0, 0]} />
      <ViewSetter view={view} drawerOpen={drawerOpen} />
      <CameraOrientationPublisher />
      <LoupeTilt lens={lens} />

      <ambientLight intensity={dark ? 0.7 : 1.1} />
      <directionalLight position={[-12, 18, 20]} intensity={dark ? 2.2 : 1.8} />
      <directionalLight position={[15, -6, -12]} intensity={0.8} color={dark ? "#8fb4ff" : "#ffffff"} />

      {/* the sample: a click opens its layers, a drag (more than a few pixels) only turns the view */}
      <group
        onClick={(event) => {
          if (event.delta > CLICK_SLOP_PX) return;
          event.stopPropagation();
          onSelect();
        }}
        onPointerOver={(event) => {
          event.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={() => setHovered(false)}
      >
        {/* the two 1 mm side faces, where the layers show in section: hovering one opens the loupe */}
        {([1, -1] as const).map((side) => (
          <mesh
            key={side}
            position={[CHIP.thicknessMm / 2, 0, (side * CHIP.sideMm) / 2 + side * 0.005]}
            onClick={(event) => {
              if (event.delta > CLICK_SLOP_PX) return;
              event.stopPropagation();
              onSelect();
            }}
            onPointerOver={(event) => {
              event.stopPropagation();
              setHovered(true);
            }}
            onPointerMove={(event) => {
              event.stopPropagation();
              setLoupeAt([event.point.x, event.point.y, event.point.z]);
            }}
            onPointerOut={() => {
              setHovered(false);
              setLoupeAt(null);
            }}
          >
            <planeGeometry args={[CHIP.thicknessMm, CHIP.sideMm]} />
            <meshBasicMaterial visible={false} />
          </mesh>
        ))}
        {/* the glass substrate */}
        <mesh position={[CHIP.thicknessMm / 2, 0, 0]}>
          <boxGeometry args={[CHIP.thicknessMm, CHIP.sideMm, CHIP.sideMm]} />
          <meshPhysicalMaterial color="#cfe6ef" transparent opacity={hovered ? 0.7 : 0.55} roughness={0.05} metalness={0} clearcoat={1} clearcoatRoughness={0.05} />
        </mesh>
        {/* the dielectric mirror on its air-facing face; a stop band in blue-green reflects teal */}
        <mesh position={[-0.01, 0, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <planeGeometry args={[CHIP.sideMm, CHIP.sideMm]} />
          <meshPhysicalMaterial color="#4fb0c6" metalness={0.35} roughness={0.12} clearcoat={1} clearcoatRoughness={0.04} transparent opacity={hovered ? 1 : 0.85} />
        </mesh>
      </group>
      <lineSegments position={[CHIP.thicknessMm / 2, 0, 0]} raycast={noRaycast}>
        <edgesGeometry args={[chipBox]} />
        <lineBasicMaterial color={selected ? ink : dark ? "#9fc3d6" : "#5d7f93"} />
      </lineSegments>

      {loupeAt && !selected ? (
        <Html position={loupeAt} zIndexRange={[8, 0]} style={{ pointerEvents: "none" }}>
          <SideLoupe slices={slices} lensRef={lens} />
        </Html>
      ) : null}

      <Beam fromX={-BEAM_LENGTH_MM} toX={-0.1} y={0} colour={BEAM_COLOURS.incident} label={String.raw`\mathrm{in}`} labelAt="butt" />
      <Beam fromX={-0.1} toX={-BEAM_LENGTH_MM} y={1} colour={BEAM_COLOURS.reflected} label="R" labelAt="tip" />
      <Beam fromX={CHIP.thicknessMm + 0.1} toX={BEAM_LENGTH_MM} y={0} colour={BEAM_COLOURS.transmitted} label="T" labelAt="tip" />
    </Canvas>
  );
}
