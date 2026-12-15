"use client";

import { useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useState } from "react";
import { Color } from "three";

import { laserLengthMm, laserLightColor, type BuilderComponent } from "@/components/builder/types";

// The laser's switch: a rocker on top of its head, near the back, as a lab
// laser's key switch sits on its housing. It is drawn on every laser, not only
// a selected one, so light can be switched off and on where it starts. A click
// flips it and leaves the selection alone. Drawn in the laser's frame, about
// its beam axis, so it turns and rises with it.

/** the head is 40 mm square about the beam, in both Station and Space */
const HEAD_HALF_MM = 20;
/** how far in from the head's back the switch sits, mm */
const FROM_BACK_MM = 16;
const BEZEL_MM: [number, number, number] = [16, 2, 11];
const ROCKER_MM: [number, number, number] = [12, 3, 8];
/** the rocker's tilt either way, radians: down at the front when on, as a rocker reads */
const ROCKER_TILT = 0.28;
const LED_RADIUS_MM = 1.6;
/** the LED sits ahead of the switch, toward the beam's way out */
const LED_AHEAD_MM = 12;
/** the click target, a box round the bezel and LED: easy to hit from the table's usual zoom */
const HIT_MM: [number, number, number] = [30, 12, 18];
const OFF_GREY = "#3a3d42";

export type LaserSwitchProps = {
  component: BuilderComponent;
  /** the hover tint: the theme's accent, or Space's trace */
  accent: string;
  bezel: string;
  onToggle: (laserId: string) => void;
};

export function LaserSwitch({ component, accent, bezel, onToggle }: LaserSwitchProps) {
  const [hover, setHover] = useState(false);
  const get = useThree((state) => state.get);
  useEffect(() => {
    if (!hover) return;
    const { style } = get().gl.domElement;
    style.cursor = "pointer";
    return () => {
      style.cursor = "";
    };
  }, [hover, get]);

  const on = component.on !== false;
  const light = laserLightColor(component);
  const rocker = useMemo(() => {
    const base = new Color(on ? light : OFF_GREY);
    return hover ? base.lerp(new Color(accent), 0.35) : base;
  }, [on, light, hover, accent]);

  const [x, y, z] = component.position;
  const at = -laserLengthMm(component) / 2 + FROM_BACK_MM;
  const top = HEAD_HALF_MM;
  return (
    <group position={[x, y, z]} quaternion={component.orientation}>
      <mesh position={[at, top + BEZEL_MM[1] / 2, 0]}>
        <boxGeometry args={BEZEL_MM} />
        <meshStandardMaterial color={bezel} roughness={0.5} metalness={0.2} />
      </mesh>
      <mesh position={[at, top + BEZEL_MM[1] + ROCKER_MM[1] / 2 - 0.6, 0]} rotation={[0, 0, on ? -ROCKER_TILT : ROCKER_TILT]}>
        <boxGeometry args={ROCKER_MM} />
        <meshStandardMaterial color={rocker} emissive={on ? light : "#000000"} emissiveIntensity={on ? 0.35 : 0} roughness={0.35} />
      </mesh>
      <mesh position={[at + LED_AHEAD_MM, top + 0.8, 0]}>
        <sphereGeometry args={[LED_RADIUS_MM, 12, 8]} />
        <meshStandardMaterial color={on ? light : OFF_GREY} emissive={on ? light : "#000000"} emissiveIntensity={on ? 1.2 : 0} toneMapped={!on} />
      </mesh>
      <mesh
        position={[at + LED_AHEAD_MM / 2, top + HIT_MM[1] / 2 - 2, 0]}
        userData={{ laserSwitch: component.id }}
        onPointerDown={(event: ThreeEvent<PointerEvent>) => event.stopPropagation()}
        onClick={(event: ThreeEvent<MouseEvent>) => {
          event.stopPropagation();
          onToggle(component.id);
        }}
        onPointerOver={(event: ThreeEvent<PointerEvent>) => {
          event.stopPropagation();
          setHover(true);
        }}
        onPointerOut={() => setHover(false)}
      >
        <boxGeometry args={HIT_MM} />
        <meshBasicMaterial visible={false} />
      </mesh>
    </group>
  );
}
