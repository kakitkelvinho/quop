"use client";

// Beams on the table: drawn paths with their halo, hit targets, trace guides and polarization marks.

import { Line } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { useMemo, useEffect, memo, useRef } from "react";
import { AdditiveBlending, Color, Vector3, NormalBlending, ShaderMaterial, Quaternion, Vector2, LatheGeometry, DoubleSide } from "three";
import { beamPoints } from "@/components/builder/beam-measurement";
import { beamsHit } from "@/components/builder/beam-pick";
import { partInBeam } from "@/components/builder/part-reach";
import { useLabelObstaclePath } from "@/components/builder/tabletop-labels";
import type { TraceResult } from "@/components/builder/trace-scene";
import { traceGuideGeometry } from "@/components/builder/trace-guide";
import { type TubeRing, SELECTED_HALO_MARGIN_MM, HALO_MARGIN_MM } from "@/components/builder/beam-drawing";
import { polarizationMarkGeometry } from "@/components/builder/polarization-marks";
import { beamForTracePath } from "@/components/builder/beam-branches";
import {
  type Beam, type BuilderComponent, laserLightColor, LASER_LIGHT_COLORS, BEAM_WIDTH_MM, type Vec3,
} from "@/components/builder/types";
import { pressSlopPx } from "@/components/builder/canvas-table";

export function TraceGuides({ trace, beams, components, blueprintInk }: { trace: TraceResult; beams: Beam[]; components: BuilderComponent[]; blueprintInk?: string }) {
  const guide = useMemo(() => {
    const data = traceGuideGeometry(trace, beams);
    const laserColors = new Map(components.filter((component) => component.type === "laser-source").map((component) => [component.id, new Color(laserLightColor(component))]));
    const points: [number, number, number][] = [];
    const colors: [number, number, number, number][] = [];
    for (let at = 0; at < data.opacity.length; at++) {
      const color = laserColors.get(data.laserIds[at]) ?? new Color(LASER_LIGHT_COLORS[0]);
      points.push([data.positions[at * 3], data.positions[at * 3 + 1], data.positions[at * 3 + 2]]);
      colors.push([color.r, color.g, color.b, data.opacity[at]]);
    }
    return { points, colors };
  }, [trace, beams, components]);
  if (guide.points.length === 0) return null;
  if (blueprintInk) return <Line segments points={guide.points} color={blueprintInk} lineWidth={1} dashed dashSize={6} gapSize={4} depthTest depthWrite={false} />;
  return <Line segments points={guide.points} vertexColors={guide.colors} lineWidth={2.5} depthTest depthWrite={false} />;
}

/**
 * The polarization marks on the guides, in the laser's colour. A hidden
 * Beam's segments carry none.
 */
export function PolarizationMarks({ trace, beams, components, isDrawn, blueprintInk }: { trace: TraceResult; beams: Beam[]; components: BuilderComponent[]; isDrawn: (beam: Beam) => boolean; blueprintInk?: string }) {
  const marks = useMemo(() => {
    const data = polarizationMarkGeometry(trace, (segment) => {
      const beam = beamForTracePath(beams, segment.path, segment.toId === null);
      return Boolean(beam && !isDrawn(beam));
    });
    const laserColors = new Map(components.filter((component) => component.type === "laser-source").map((component) => [component.id, new Color(laserLightColor(component))]));
    const points: [number, number, number][] = [];
    const colors: [number, number, number][] = [];
    for (let at = 0; at < data.laserIds.length; at++) {
      const color = laserColors.get(data.laserIds[at]) ?? new Color(LASER_LIGHT_COLORS[0]);
      points.push([data.positions[at * 3], data.positions[at * 3 + 1], data.positions[at * 3 + 2]]);
      colors.push([color.r, color.g, color.b]);
    }
    return { points, colors };
  }, [trace, beams, components, isDrawn]);
  if (marks.points.length === 0) return null;
  if (blueprintInk) return <Line segments points={marks.points} color={blueprintInk} lineWidth={1.2} depthTest depthWrite={false} />;
  return <Line segments points={marks.points} vertexColors={marks.colors} lineWidth={1.8} depthTest depthWrite={false} />;
}

// ---------------------------------------------------------------------------
// Beams
// ---------------------------------------------------------------------------

const UP = new Vector3(0, 1, 0);

/**
 * The halo is a wider translucent tube around the core. It is densest where
 * its surface faces the camera and fades to nothing at the silhouette, so it
 * reads as a round glow with depth rather than a flat band of one colour.
 */
const HALO_VERTEX = /* glsl */ `
  varying float vFacing;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vec3 viewNormal = normalize(normalMatrix * normal);
    vec3 toCamera = isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(-mvPosition.xyz);
    vFacing = abs(dot(viewNormal, toCamera));
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const HALO_FRAGMENT = /* glsl */ `
  uniform vec3 color;
  uniform float opacity;
  varying float vFacing;
  void main() {
    gl_FragColor = vec4(color, opacity * vFacing * vFacing);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** One per halo mesh; every copy shares the same compiled shader program. */
function HaloMaterial({ color, opacity, additive = false }: { color: string; opacity: number; additive?: boolean }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: { color: { value: new Color() }, opacity: { value: 1 } },
        vertexShader: HALO_VERTEX,
        fragmentShader: HALO_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: additive ? AdditiveBlending : NormalBlending,
      }),
    [additive],
  );
  const tint = useMemo(() => new Color(color), [color]);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <primitive
      object={material}
      attach="material"
      uniforms-color-value={tint}
      uniforms-opacity-value={opacity}
    />
  );
}

/**
 * The halo's width (× the beam's) and opacity (× its alpha). Under a core it
 * is a faint glow; alone it has to carry the beam, so it is stronger.
 */
/**
 * The target look's light: the core is unlit and lifted toward white, as a
 * beam's centre reads on a card, and at night pushed well past 1 so the
 * bloom pass catches only the light, never a lit part.
 */
const GLOW_CORE = { light: { toWhite: 0, gain: 1 }, dark: { toWhite: 0.45, gain: 10 } } as const;
/**
 * By day light is drawn deeper than its colour, as a pale tint on a pale
 * sweep reads as salmon rather than as a laser
 */
const DAYLIGHT_DEEPEN = { saturation: 0.15, lightness: -0.1 } as const;

function lightTint(color: string, mode: "light" | "dark"): Color {
  const tint = new Color(color);
  return mode === "light" ? tint.offsetHSL(0, DAYLIGHT_DEEPEN.saturation, DAYLIGHT_DEEPEN.lightness) : tint;
}
/** above the brightest specular glint on a lit part, below the light's core */
export const GLOW_BLOOM_THRESHOLD = 7;
const GLOW_MARGIN_MM = { shown: 4, selected: 6 } as const;
const GLOW_HALO_OPACITY = { light: 0.55, dark: 0.7 } as const;
/**
 * By day there is no bloom, and a core of one flat colour reads as a solid
 * ribbon, not light. Light on a bright table reads as light because its centre
 * is hotter than its rim: near white down the middle, saturated at the edge,
 * soft where it meets the table. Power sets how hot and how wide that centre
 * is (none for Class 2, a broad one for Class 4), and Class 4's halo grows
 * wider and denser than the halo's plain scaling gives.
 */
const DAYLIGHT_POWER = {
  hotMax: 1,
  hotToWhite: 0.22,
  /** higher is a thinner hot line: pow(facing, sharpness); a thin white one reads as a glass rod */
  sharpness: 2.5,
  rimSaturation: 0.25,
  rimLightness: 0,
  /** the rim's alpha against the centre's: light is not a solid, so its edge lets the table through */
  rimAlpha: 0.1,
  haloWidthPower: 1.6,
  haloOpacityMax: 1.35,
} as const;

const DAYLIGHT_CORE_FRAGMENT = /* glsl */ `
  uniform vec3 rim;
  uniform vec3 hot;
  uniform float hotness;
  uniform float sharpness;
  uniform float rimAlpha;
  uniform float opacity;
  varying float vFacing;
  void main() {
    vec3 color = mix(rim, hot, hotness * pow(vFacing, sharpness));
    gl_FragColor = vec4(color, opacity * mix(rimAlpha, 1.0, vFacing * vFacing));
    #include <colorspace_fragment>
  }
`;

/** The daylight target look's core: hot down the middle, saturated and soft at the rim. */
function DaylightCoreMaterial({ color, opacity, strength }: { color: string; opacity: number; strength: number }) {
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          rim: { value: new Color() }, hot: { value: new Color() }, hotness: { value: 0 },
          sharpness: { value: DAYLIGHT_POWER.sharpness }, rimAlpha: { value: DAYLIGHT_POWER.rimAlpha }, opacity: { value: 1 },
        },
        vertexShader: HALO_VERTEX,
        fragmentShader: DAYLIGHT_CORE_FRAGMENT,
        transparent: true,
      }),
    [],
  );
  const { rim, hot } = useMemo(() => {
    const deeper = Math.max(1, strength);
    const rim = lightTint(color, "light").offsetHSL(0, DAYLIGHT_POWER.rimSaturation * deeper, DAYLIGHT_POWER.rimLightness * deeper);
    return { rim, hot: rim.clone().lerp(new Color("#ffffff"), DAYLIGHT_POWER.hotToWhite) };
  }, [color, strength]);
  useEffect(() => () => material.dispose(), [material]);
  return (
    <primitive
      object={material}
      attach="material"
      uniforms-rim-value={rim}
      uniforms-hot-value={hot}
      uniforms-hotness-value={DAYLIGHT_POWER.hotMax * Math.min(1, strength)}
      // Class 4 widens the hot line
      uniforms-sharpness-value={DAYLIGHT_POWER.sharpness / Math.max(1, strength)}
      uniforms-opacity-value={opacity}
    />
  );
}

/** `strength` 0 keeps the core out of the night bloom (a Class 2 beam); 1 is the full glow; above 1, Class 4 */
function GlowCoreMaterial({ color, mode, opacity, strength }: { color: string; mode: "light" | "dark"; opacity: number; strength: number }) {
  const hot = useMemo(() => {
    const { toWhite, gain } = GLOW_CORE[mode];
    return lightTint(color, mode).lerp(new Color("#ffffff"), toWhite * Math.min(1, strength)).multiplyScalar(1 + (gain - 1) * strength);
  }, [color, mode, strength]);
  // at night light adds to what is behind it, as light does; blended over it, faint light reads as tinted plastic
  const adds = mode === "dark";
  return <meshBasicMaterial key={adds ? "adds" : "blends"} color={hot} toneMapped={false} transparent={adds || opacity < 1} opacity={opacity} blending={adds ? AdditiveBlending : NormalBlending} depthWrite={!adds} />;
}

const HALO = {
  underCore: { width: 3, opacity: 0.35 },
  underCoreSelected: { width: 4, opacity: 0.55 },
  alone: { width: 2.6, opacity: 0.8 },
  aloneSelected: { width: 3.6, opacity: 1 },
};

/** × a Beam's opacity, and its floor arrow's, while it runs through faded parts */
export const FADED_BEAM_FACTOR = 0.25;
/** a sketch shows where light would run, faint and without a core so it never passes for light */
export const SKETCH_OPACITY = 0.3;

/** A selected hidden beam's glow, × the halo's own opacity: enough to see where it runs, far short of a shown beam. */
const GHOST_OPACITY = 0.5;

/** The least a selected beam's halo is scaled by, so even a 10% beam is findable when selected. */
const SELECTED_HALO_FLOOR = 0.35;

/**
 * A beam, drawn in millimetres on the table: its width scales with the zoom
 * like the parts do. The core is a lit tube, one per leg with a ball at each
 * turn, so it reads as a round beam passing through the parts rather than a
 * flat stroke. A selected beam keeps its own opacity, so the
 * inspector's slider shows while it drags, and gets a stronger halo, scaled
 * by that opacity down to a floor, so even a faint one can be found.
 */
type BeamPathProps = {
  points: Vector3[];
  color: string;
  width?: number;
  opacity?: number;
  selected?: boolean;
  /** off leaves only the halo, no tube core: a Beam's Direction arrow Off (#466) */
  core?: boolean;
  /** a hidden beam that is selected: only a faint glow, so it can be found and edited */
  ghost?: boolean;
  blueprintInk?: string;
  /** false for a beam being drawn or a route shown only while its row is hovered, so labels hold still */
  labelsAvoid?: boolean;
};

export const BeamPath = memo(function BeamPath({
  points,
  color,
  width = BEAM_WIDTH_MM,
  opacity = 1,
  selected = false,
  core: coreWanted = true,
  ghost = false,
  blueprintInk,
  labelsAvoid = true,
}: BeamPathProps) {
  useLabelObstaclePath(labelsAvoid && !ghost ? points : null);
  const core = coreWanted && !ghost;
  const alpha = ghost ? GHOST_OPACITY : opacity;
  const haloAlpha = selected && !ghost ? Math.max(alpha, SELECTED_HALO_FLOOR) : alpha;
  const halo = core
    ? selected
      ? HALO.underCoreSelected
      : HALO.underCore
    : selected
      ? HALO.aloneSelected
      : HALO.alone;
  const radius = width / 2;
  const haloRadius = radius * halo.width;
  const haloMaterial = <HaloMaterial color={color} opacity={halo.opacity * haloAlpha} />;
  const legs = useMemo(() => {
    const result: {
      position: [number, number, number];
      quaternion: Quaternion;
      length: number;
    }[] = [];
    for (let index = 1; index < points.length; index += 1) {
      const from = points[index - 1];
      const to = points[index];
      const direction = new Vector3().subVectors(to, from);
      const length = direction.length();
      if (length < 1e-6) continue;
      const mid = new Vector3().addVectors(from, to).multiplyScalar(0.5);
      const quaternion = new Quaternion().setFromUnitVectors(
        UP,
        direction.normalize(),
      );
      result.push({ position: [mid.x, mid.y, mid.z], quaternion, length });
    }
    return result;
  }, [points]);
  const turns = points.slice(1, -1);


  // keyed so a fade rebuilds the material: three.js ignores a flip of `transparent`
  const coreMaterial = (
    <meshStandardMaterial
      key={alpha < 1 ? "faded" : "solid"}
      color={color}
      emissive={color}
      emissiveIntensity={0.18}
      roughness={0.15}
      metalness={0}
      transparent={alpha < 1}
      opacity={alpha}
    />
  );

  if (blueprintInk) {
    return <Line points={points} color={blueprintInk} lineWidth={1} dashed dashSize={6} gapSize={4} depthTest />;
  }

  return (
    <group>
      {/* soft halo around a round core — a beam should glow, not just be a stroke */}
      {legs.map((leg, index) => (
        <mesh
          key={`halo-${index}`}
          position={leg.position}
          quaternion={leg.quaternion}
        >
          <cylinderGeometry args={[haloRadius, haloRadius, leg.length, 20, 1, true]} />
          {haloMaterial}
        </mesh>
      ))}
      {turns.map((point, index) => (
        <mesh key={`halo-turn-${index}`} position={point}>
          <sphereGeometry args={[haloRadius, 20, 14]} />
          {haloMaterial}
        </mesh>
      ))}
      {core
        ? legs.map((leg, index) => (
            <mesh
              key={`leg-${index}`}
              position={leg.position}
              quaternion={leg.quaternion}
            >
              <cylinderGeometry args={[radius, radius, leg.length, 16, 1, true]} />
              {coreMaterial}
            </mesh>
          ))
        : null}
      {core
        ? turns.map((point, index) => (
            <mesh key={`turn-${index}`} position={point}>
              <sphereGeometry args={[radius, 16, 12]} />
              {coreMaterial}
            </mesh>
          ))
        : null}
    </group>
  );
}, sameBeamPath);

/**
 * One leg of traced light under Beam drawing v2 (#463): a tube whose radius
 * follows the beam's along the leg (a hyperboloid through a focus), in a
 * halo reaching a fixed margin past it, at the opacity its power earns.
 */
export const TracedTube = memo(function TracedTube({
  fromMm,
  toMm,
  rings,
  color,
  opacity,
  haloStrength = 1,
  glowStrength = 1,
  selected,
  core: coreWanted,
  ghost,
  labelsAvoid,
  glow,
}: {
  fromMm: Vec3;
  toMm: Vec3;
  rings: TubeRing[];
  color: string;
  opacity: number;
  /** from the leg's power (`beamLevel`): 0 draws no halo, above 1 a wider one */
  haloStrength?: number;
  /** from the leg's power (`beamLevel`): how far its core reaches into the night bloom */
  glowStrength?: number;
  selected: boolean;
  core: boolean;
  ghost: boolean;
  labelsAvoid: boolean;
  /** the target look: an unlit hot core in a wide soft glow, added to the night backdrop */
  glow?: "light" | "dark";
}) {
  const points = useMemo(() => [new Vector3(...fromMm), new Vector3(...toMm)], [fromMm, toMm]);
  useLabelObstaclePath(labelsAvoid && !ghost ? points : null);
  const core = coreWanted && !ghost;
  const alpha = ghost ? GHOST_OPACITY : opacity;
  const haloAlpha = selected && !ghost ? Math.max(alpha, SELECTED_HALO_FLOOR) : alpha;
  // a selected leg always shows a halo, or a faint Class 2 line could not be seen picked
  const haloShown = selected && !ghost ? Math.max(haloStrength, SELECTED_HALO_FLOOR) : haloStrength;
  const baseMargin = glow ? (selected ? GLOW_MARGIN_MM.selected : GLOW_MARGIN_MM.shown) : selected ? SELECTED_HALO_MARGIN_MM : HALO_MARGIN_MM;
  const daylight = glow === "light";
  const margin = baseMargin * Math.max(1, haloShown) ** (daylight ? DAYLIGHT_POWER.haloWidthPower : 1);
  const tint = useMemo(() => `#${lightTint(color, glow ?? "dark").getHexString()}`, [color, glow]);
  const halo = core ? (selected ? HALO.underCoreSelected : HALO.underCore) : selected ? HALO.aloneSelected : HALO.alone;
  const { position, quaternion, length } = useMemo(() => {
    const direction = new Vector3().subVectors(points[1], points[0]);
    const length = direction.length();
    const mid = new Vector3().addVectors(points[0], points[1]).multiplyScalar(0.5);
    return { position: mid, quaternion: new Quaternion().setFromUnitVectors(UP, direction.normalize()), length };
  }, [points]);
  // a lathe turns its profile about +y, which the quaternion lays along the leg
  const geometries = useMemo(() => {
    const profile = (extra: number) => rings.map((ring) => new Vector2(ring.radiusMm + extra, ring.alongMm - length / 2));
    return { core: new LatheGeometry(profile(0), 20), halo: new LatheGeometry(profile(margin), 20) };
  }, [rings, length, margin]);
  useEffect(() => () => { geometries.core.dispose(); geometries.halo.dispose(); }, [geometries]);
  if (length < 1e-6) return null;
  return (
    <group position={position} quaternion={quaternion}>
      {haloShown > 0 ? (
        <mesh geometry={geometries.halo}>
          <HaloMaterial color={glow ? tint : color} opacity={Math.min(1, (glow ? GLOW_HALO_OPACITY[glow] : halo.opacity) * haloAlpha * Math.min(daylight ? DAYLIGHT_POWER.haloOpacityMax : 1, haloShown))} additive={glow === "dark"} />
        </mesh>
      ) : null}
      {core && glow === "light" ? (
        <mesh geometry={geometries.core}>
          <DaylightCoreMaterial color={color} opacity={alpha} strength={glowStrength} />
        </mesh>
      ) : core && glow ? (
        <mesh geometry={geometries.core}>
          <GlowCoreMaterial color={color} mode={glow} opacity={alpha} strength={glowStrength} />
        </mesh>
      ) : core ? (
        <mesh geometry={geometries.core}>
          <meshStandardMaterial
            key={alpha < 1 ? "faded" : "solid"}
            color={color}
            emissive={color}
            emissiveIntensity={0.18}
            roughness={0.15}
            metalness={0}
            transparent={alpha < 1}
            opacity={alpha}
            side={DoubleSide}
          />
        </mesh>
      ) : null}
    </group>
  );
});

/**
 * The points are rebuilt on every render, so they are compared by value: a
 * beam a drag doesn't touch keeps its legs and skips the render.
 */
function sameBeamPath(before: BeamPathProps, after: BeamPathProps): boolean {
  for (const key of Object.keys(after) as (keyof BeamPathProps)[]) {
    if (key !== "points" && before[key] !== after[key]) return false;
  }
  if (Object.keys(before).length !== Object.keys(after).length) return false;
  const [a, b] = [before.points, after.points];
  return a.length === b.length && a.every((point, index) => point.equals(b[index]));
}

/** How far from a beam's axis a click still lands on it, mm: the drawn core is 2 mm. */
const BEAM_HIT_RADIUS_MM = 5;

/**
 * A fatter, unseen tube along each leg of a beam that takes the click. A click
 * is a press that didn't travel, so a left drag starting on a beam still pans.
 * It hands over every beam under the pointer, nearest first, so the scene can
 * cycle through beams that overlap.
 */
export const BeamHit = memo(function BeamHit({
  beamId,
  points,
  width,
  onClick,
  onPressNearSelected,
}: {
  beamId: string;
  points: Vector3[];
  width: number;
  onClick: (ids: string[], event: PointerEvent) => void;
  /** a press near the selected part, which takes it for a drag; true when it does */
  onPressNearSelected: (event: ThreeEvent<PointerEvent>) => boolean;
}) {
  const downAt = useRef<{ x: number; y: number } | null>(null);
  const legs = useMemo(() => {
    const result: { position: Vector3; quaternion: Quaternion; length: number }[] = [];
    for (let index = 1; index < points.length; index += 1) {
      const direction = new Vector3().subVectors(points[index], points[index - 1]);
      const length = direction.length();
      if (length < 1e-6) continue;
      result.push({
        position: new Vector3().addVectors(points[index - 1], points[index]).multiplyScalar(0.5),
        quaternion: new Quaternion().setFromUnitVectors(UP, direction.normalize()),
        length,
      });
    }
    return result;
  }, [points]);
  const radius = Math.max(BEAM_HIT_RADIUS_MM, width / 2 + 2);
  const userData = useMemo(() => ({ beamId }), [beamId]);

  const handleDown = (event: ThreeEvent<PointerEvent>) => {
    // the sleeve is wider than the beam drawn, so it covers a small part that the beam runs into
    if (event.nativeEvent.button !== 0 || partInBeam(event.intersections, event.distance)) return;
    // the table behind mustn't also take this press as its own click
    event.stopPropagation();
    if (onPressNearSelected(event)) return;
    downAt.current = { x: event.nativeEvent.clientX, y: event.nativeEvent.clientY };
  };
  const handleUp = (event: ThreeEvent<PointerEvent>) => {
    const start = downAt.current;
    downAt.current = null;
    if (!start) return;
    event.stopPropagation();
    const { clientX, clientY, pointerType } = event.nativeEvent;
    if (Math.hypot(clientX - start.x, clientY - start.y) > pressSlopPx(pointerType)) return;
    onClick(beamsHit(event.intersections), event.nativeEvent);
  };

  return (
    <group>
      {legs.map((leg, index) => (
        <mesh
          key={index}
          position={leg.position}
          quaternion={leg.quaternion}
          userData={userData}
          onPointerDown={handleDown}
          onPointerUp={handleUp}
        >
          <cylinderGeometry args={[radius, radius, leg.length, 6, 1]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      ))}
    </group>
  );
}, (before, after) =>
  before.beamId === after.beamId &&
  before.width === after.width &&
  before.onClick === after.onClick &&
  before.onPressNearSelected === after.onPressNearSelected &&
  before.points.length === after.points.length &&
  before.points.every((point, index) => point.equals(after.points[index])),
);

export function beamVectors(components: BuilderComponent[], path: string[]): Vector3[] {
  return beamPoints(components, path).map((point) => new Vector3(...point));
}
