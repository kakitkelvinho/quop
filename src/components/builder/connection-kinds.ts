// Fibres and cables: their kinds, indices and signal delays.

import type { Connection, ConnectionKind } from "./scene-model.ts";
import { lengthToPicoseconds } from "./builder-constants.ts";

// ---------------------------------------------------------------------------
// Connections
// ---------------------------------------------------------------------------
//
// A fibre or cable is not a beam: no path length counts it, and no mirror or
// detector takes its angle from it. Its delay comes from the length the author
// types, never from the route drawn on the table.

/** A silica fibre's group index. */
export const DEFAULT_FIBER_INDEX = 1.468;
/** Solid-polyethylene coax, such as RG-58. */
export const DEFAULT_VELOCITY_FACTOR = 0.66;
/** m: from a patch cord to a fibre delay spool */
export const CONNECTION_LENGTH_RANGE_M: [number, number] = [0, 100_000];

export type ConnectionSpec = {
  label: string;
  color: string;
  /** drawn tube radius, mm */
  radius: number;
  /** what slows the signal down: a fibre's refractive index, a cable's velocity factor */
  index: {
    key: "refractiveIndex" | "velocityFactor";
    label: string;
    fallback: number;
    range: [number, number];
    step: number;
    /** how many times longer than light in vacuum the signal takes over the same length */
    slowdown: (value: number) => number;
  };
  /** at a part that draws its own fibre stub (a collimator, a photodiode), it leaves from that stub's connector */
  usesFiberStub: boolean;
};

export const CONNECTION_KINDS: Record<ConnectionKind, ConnectionSpec> = {
  fiber: {
    label: "Fibre",
    color: "#eab308",
    radius: 1.6,
    index: {
      key: "refractiveIndex",
      label: "Refractive index",
      fallback: DEFAULT_FIBER_INDEX,
      range: [1, 3],
      step: 0.001,
      slowdown: (index) => index,
    },
    usesFiberStub: true,
  },
  cable: {
    label: "Cable",
    color: "#64748b",
    radius: 2.4,
    index: {
      key: "velocityFactor",
      label: "Velocity factor",
      fallback: DEFAULT_VELOCITY_FACTOR,
      range: [0.1, 1],
      step: 0.01,
      slowdown: (factor) => 1 / factor,
    },
    usesFiberStub: false,
  },
};

export const CONNECTION_KIND_IDS = Object.keys(CONNECTION_KINDS) as ConnectionKind[];

/** The connection's refractive index (fibre) or velocity factor (cable). */
export function connectionIndex(connection: Connection): number {
  const { index } = CONNECTION_KINDS[connection.kind];
  return connection[index.key] ?? index.fallback;
}

/** The signal's delay along the connection, ps; undefined while its length is unknown. */
export function connectionDelayPs(connection: Connection): number | undefined {
  if (connection.lengthM === undefined) return undefined;
  const { index } = CONNECTION_KINDS[connection.kind];
  return lengthToPicoseconds(connection.lengthM * 1000) * index.slowdown(connectionIndex(connection));
}

/**
 * The edit that turns a connection into the other kind. The old kind's index
 * goes, and a colour still at the old kind's default follows the kind; one
 * picked by hand stays.
 */
export function switchConnectionKind(connection: Connection, kind: ConnectionKind): Partial<Omit<Connection, "id">> {
  if (kind === connection.kind) return {};
  return {
    kind,
    refractiveIndex: undefined,
    velocityFactor: undefined,
    ...(connection.color === CONNECTION_KINDS[connection.kind].color ? { color: CONNECTION_KINDS[kind].color } : {}),
  };
}

/** A deleted part takes its connections with it. */
export function dropComponentFromConnections(connections: Connection[], id: string): Connection[] {
  return connections.filter((connection) => connection.from !== id && connection.to !== id);
}
