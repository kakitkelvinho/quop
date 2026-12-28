// The controller's edit modes, and the state each drag or turn keeps while the pointer is down.

import type { ConnectDraft } from "@/components/builder/builder-hud-props";
import type { Pose } from "@/components/builder/group-edits";
import type { FrameGrip } from "@/components/builder/frame-reshape";
import {
  type Vec3, type Corner, type ComponentType, type BlockSymbol, clampToTable, type BuilderComponent,
} from "@/components/builder/types";

/** A turn by the rotation handle in flight. */
export type TurnState = {
  /** each part the turn carries, as it stood at the press */
  origins: Record<string, Pose>;
  /** the point it turns about, [x, z] mm: one part's reference point, or a group's centre */
  centre: [number, number];
  /** the pointer's angle about the centre at the press, degrees */
  startAngle: number;
  /** how far it has turned, snapped */
  turned: number;
  started: boolean;
};

/** A delay line's stage being slid by its handle. */
export type SlideState = {
  id: string;
  /** how far the stage had travelled at the press, mm */
  startStage: number;
  /** how far down the rail the press was, mm (see delayRailOffset) */
  grab: number;
  started: boolean;
};

/** The angle of (x, z) about `centre`, degrees, counter-clockwise from above as yaw is. */
export function angleAbout([centreX, centreZ]: [number, number], x: number, z: number): number {
  return (Math.atan2(-(z - centreZ), x - centreX) * 180) / Math.PI;
}

export type DragState = {
  id: string;
  offsetX: number;
  offsetZ: number;
  started: boolean;
  /** where the press landed, client px */
  pressX: number;
  pressY: number;
  /** the selection it drags along, when the part was pressed as one of several */
  group: string[] | null;
  /** the group's positions at its first move; every step is measured from these */
  origins: Record<string, Vec3> | null;
  /** pressed on a selected part while picking by touch: a tap with no drag takes it out of the selection */
  tapToggle: boolean;
  /** pressed beside the part, not on it, so a finger that rests there draws a box instead */
  fromBeside: boolean;
};

export type FrameDragState = {
  id: string;
  /** from the grab point to the frame's first corner, mm */
  offsetX: number;
  offsetZ: number;
  started: boolean;
};

/** A side or corner of the selected frame being dragged to reshape it. */
export type FrameReshapeState = {
  id: string;
  grip: FrameGrip;
  /** the outline at the press; every step is measured from it */
  corners: Corner[];
  /** from the grab point to the grip's corner, mm */
  offsetX: number;
  offsetZ: number;
  /** where the grip's corner last got to: a drag stops at the last valid outline */
  reached: Corner;
  started: boolean;
};

/** A frame being drawn, from "Add a frame" until it is finished or cancelled. */
type FrameDrawing = {
  /** placed so far, in click order */
  corners: Corner[];
  /** the pointer over the table, the grid it snaps to, and whether it is on the first corner on screen */
  pointer: { point: Corner; step: number; onFirst: boolean } | null;
  /** dragged out from a press before the first corner */
  rectangle: { corners: Corner[]; reason: string | null } | null;
  /** the last click was refused, so the double-click it starts doesn't finish */
  refused: boolean;
};

export const NEW_DRAWING: FrameDrawing = { corners: [], pointer: null, rectangle: null, refused: false };

export type EditMode =
  | { kind: "idle" }
  | { kind: "place"; type: ComponentType; symbol: BlockSymbol | null }
  | { kind: "beam"; stops: string[]; color: string; colorSet?: true }
  | { kind: "connection"; draft: ConnectDraft }
  | { kind: "frame"; drawing: FrameDrawing }
  | { kind: "add-stops"; beamId: string }
  | { kind: "aim-pick"; aimerId: string }
  | { kind: "group-pick" }
  // touch: taps add parts to the selection, a held box adds too (#486)
  | { kind: "select-more" };

export const IDLE: EditMode = { kind: "idle" };

/** The modes in which a click on a part picks it for the mode instead of selecting it. */
export const picksParts = ({ kind }: EditMode) =>
  kind === "aim-pick" || kind === "beam" || kind === "connection" || kind === "add-stops";

/** How near the first corner, client px, a click closes the outline. */
export const FIRST_CORNER_PX = 10;
/** The same for a fingertip, which hides what it taps. */
export const FIRST_CORNER_TOUCH_PX = 24;

export function clampXZ(x: number, y: number, z: number): [number, number, number] {
  const [clampedX, clampedZ] = clampToTable(x, z);
  return [clampedX, y, clampedZ];
}

export function positionsOf(components: BuilderComponent[], ids: string[]): Record<string, Vec3> {
  const wanted = new Set(ids);
  return Object.fromEntries(
    components
      .filter((component) => wanted.has(component.id))
      .map((component) => [component.id, component.position]),
  );
}
