"use client";

import { Html } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { memo, useMemo } from "react";

import { connectionCurve, connectionRouteHandle } from "@/components/builder/connection-geometry";
import { useLabelObstaclePath } from "@/components/builder/tabletop-labels";
import { CONNECTION_KINDS, type BuilderComponent, type Connection } from "@/components/builder/types";

/** how much wider than the drawn tube a click may land and still pick it, mm */
const HIT_RADIUS_MM = 5;

/**
 * A connection drawn as a tube resting on the table: no arrows and no glow,
 * which is what tells it apart from a beam. A selected one is drawn thicker.
 * Its label, if it has one, sits at the middle of the run.
 */
export const ConnectionPath = memo(function ConnectionPath({
  connection,
  from,
  to,
  selected,
  showLabel,
  onPointerDown,
}: {
  connection: Connection;
  /** the parts at its ends, passed alone so moving any other part leaves it be */
  from: BuilderComponent | undefined;
  to: BuilderComponent | undefined;
  selected: boolean;
  showLabel: boolean;
  /** handed the connection's id, so one stable handler serves every connection */
  onPointerDown: (id: string, event: ThreeEvent<PointerEvent>) => void;
}) {
  const { kind } = connection;
  const curve = useMemo(() => (from && to ? connectionCurve(from, to, kind, connection.routeOffsetMm) : null), [from, to, kind, connection.routeOffsetMm]);
  const handle = useMemo(() => from && to ? connectionRouteHandle(from, to, kind, connection.routeOffsetMm) : null, [from, to, kind, connection.routeOffsetMm]);
  const middle = useMemo(() => curve?.getPointAt(0.5), [curve]);
  // enough points that a gentle bend stays within a few pixels of the drawn tube
  const run = useMemo(() => curve?.getSpacedPoints(24) ?? null, [curve]);
  useLabelObstaclePath(run);
  if (!curve || !middle) return null;

  const { radius } = CONNECTION_KINDS[kind];
  const segments = Math.max(64, Math.round(curve.getLength() / 4));
  const label = connection.label?.trim();

  return (
    <group>
      <mesh castShadow receiveShadow raycast={() => null}>
        <tubeGeometry args={[curve, segments, selected ? radius * 1.6 : radius, 12]} />
        <meshStandardMaterial color={connection.color} roughness={0.42} metalness={0} />
      </mesh>
      {/* a fatter, unseen tube catches the click: the drawn one is a few pixels wide */}
      <mesh onPointerDown={(event) => onPointerDown(connection.id, event)}>
        <tubeGeometry args={[curve, Math.round(segments / 2), HIT_RADIUS_MM, 6]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
      {selected && handle ? (
        <group position={handle}>
          <mesh onPointerDown={(event) => onPointerDown(connection.id, event)}>
            <sphereGeometry args={[7, 16, 12]} />
            <meshStandardMaterial color={connection.color} roughness={0.42} />
          </mesh>
          <Html center zIndexRange={[0, 0]} style={{ pointerEvents: "none" }} className="builderHtmlLayer">
            <span data-connection-route-handle={connection.id} title="Drag to move the connection route" style={{ display: "block", width: 14, height: 14 }} />
          </Html>
        </group>
      ) : null}
      {showLabel && label ? (
        <Html position={[middle.x, middle.y + 4, middle.z]} center zIndexRange={[0, 0]} className="builderHtmlLayer">
          <span className={`builderLabel${selected ? " is-selected" : ""}`}>{label}</span>
        </Html>
      ) : null}
    </group>
  );
});
