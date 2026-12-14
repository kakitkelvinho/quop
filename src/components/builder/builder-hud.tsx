"use client";

import { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";

import type { CameraView } from "@/components/builder/builder-canvas";
import { measureBeam } from "@/components/builder/beam-measurement";
import { branchDepth } from "@/components/builder/beam-branches";
import { Icon, IconButton, PolarizationIcon, type IconName } from "@/components/builder/builder-icons";
import { CheatSheet, CoachMarks } from "@/components/builder/builder-guide";
import type { KeyScheme } from "@/components/builder/keys-scheme";
import PartsPanel from "@/components/builder/builder-parts-panel";
import { SCENE_TEXT_MAX_BYTES, checkSceneText } from "@/components/builder/scene-text";
import { groupShow, nextGroupShow, selectedGroup, type GroupShow } from "@/components/builder/groups";
import { setupBrief } from "@/components/builder/setup-brief";
import { useRowDrag } from "@/components/builder/use-row-drag";
import { PanelBar, PanelResize } from "@/components/builder/panel-frame";
import { PANEL_LAYER_CLASS, usePanel, usePanelsMove, useRememberedPanels } from "@/components/builder/use-panel-drag";
import { keepPanelsInside, panelState, setPanelView } from "@/components/builder/panel-store";
import { ShowBoxes, type ShowBox } from "@/components/builder/show-boxes";
import { CornerFan, type CornerFanItem } from "@/components/builder/corner-fan";
import { FileFan } from "@/components/builder/file-fan";
import { ShareMenu } from "@/components/builder/share-menu";
import { AxisGizmo } from "@/components/builder/axis-gizmo";
import { PanelRail, type RailSlot } from "@/components/builder/panel-rail";
import { toggleListPanel } from "@/components/builder/rail-slots";
import { groupModeHints, groupSlotLabel, selectMoreHints, type ModeHint } from "@/components/builder/group-mode";
import { JsonPanelFiles } from "@/components/builder/json-panel-files";
import { spotlightEntries, type Entry as SpotlightEntry } from "@/components/builder/spotlight";
import { SpotlightDialog } from "@/components/builder/spotlight-dialog";
import { isTypingTarget } from "@/components/builder/typing-target";
import {
  BeamDraftInspector,
  BeamInspector,
  ComponentInspector,
  ConnectionDraftInspector,
  ConnectionInspector,
  FrameInspector,
  GroupInspector,
  GroupsMenu,
} from "@/components/builder/builder-inspector";
import { StatusPicker, ThemeMenu } from "@/components/builder/status-pickers";
import { BRIGHTNESS_RANGE, type Lighting } from "@/components/builder/scene-theme";
import type { GraphicsQuality } from "@/components/builder/graphics-quality";
import { tracedBeamLengthMm, type TraceResult } from "@/components/builder/trace-scene";
import { looseTraceChecks, traceRoutes, type LightRoute } from "@/components/builder/trace-routes";
import { polarizationLabel, polarizationState } from "@/components/builder/polarization";
import { readMonitor, type MonitorReading } from "@/components/builder/monitor";
import { lengthLabel, timeLabel } from "@/components/builder/monitor-view";
import { rotate } from "@/components/builder/quaternion";
import { formatSignificant } from "@/components/calculators/format-quantity";
import type { AimStatus } from "@/components/builder/aim-settling";
import {
  COMPONENT_SPECS,
  CONNECTION_KINDS,
  LABEL_MAX_LENGTH,
  LABEL_SCALE_RANGE,
  laserLightColor,
  lengthToPicoseconds,
  beamDisplayName,
  componentDisplayName,
  derivedAngleBeam,
  frameDisplayName,
  type Beam,
  type BuilderComponent,
  type ComponentType,
  type BlockSymbol,
  type Connection,
  type ConnectionKind,
  type Frame,
  type Group,
  type BuilderSceneData,
  serializeScene,
} from "@/components/builder/types";
import { editJson, jsonPanelView, type JsonDraft } from "@/components/builder/json-panel-text";

const WHATS_NEW_KEY = "quop:builder:whats-new:1.2.0";

function readWhatsNew(): boolean {
  if (typeof window === "undefined") return false;
  try { return window.localStorage.getItem(WHATS_NEW_KEY) !== "dismissed"; }
  catch { return true; }
}

/** Connect mode: the kind being drawn, and the part clicked first once there is one. */
export type ConnectDraft = { kind: ConnectionKind; from: string | null };

export type BuilderHudProps = {
  components: BuilderComponent[];
  beams: Beam[];
  trace: TraceResult | null;
  frames: Frame[];
  /** the selected parts, in the order they were picked */
  selected: BuilderComponent[];
  selectedBeam: Beam | null;
  selectedConnection: Connection | null;
  selectedFrame: Frame | null;
  /** set while the Connect tool is on */
  connectDraft: ConnectDraft | null;
  placingType: ComponentType | null;
  placingSymbol: BlockSymbol | null;
  /** a part dragged from the parts panel was let go at this point on screen */
  onDropPart: (clientX: number, clientY: number) => void;
  trayOpen: boolean;
  /** a part, handle or frame is being dragged on the table */
  dragging: boolean;
  beamMode: boolean;
  /** "Add a frame" is drawing one */
  drawingFrame: boolean;
  /** how many corners the frame being drawn has so far */
  frameCorners: number;
  /** "Add stops" is on for the selected beam */
  addingStops: boolean;
  beamDraft: string[];
  beamColor: string;
  showLabels: boolean;
  showDistances: boolean;
  showGrid: boolean;
  showPosts: boolean;
  showMonitors: boolean;
  lighting: Lighting;
  /** the setup's label size, 1 being the standard */
  labelScale: number;
  view: CameraView;
  canUndo: boolean;
  canRedo: boolean;
  status: string | null;
  upgradeMessage: string | null;
  /** goes up on each plain click on empty table */
  emptyClicks: number;
  onToggleTray: () => void;
  onPickType: (type: ComponentType, symbol?: BlockSymbol) => void;
  onCloseTray: () => void;
  onCancelPlace: () => void;
  onDeselect: () => void;
  onUpdateSelected: (patch: Partial<Omit<BuilderComponent, "id" | "type">>, record?: boolean) => void;
  /** any one Component by id: the Inspector can edit a mounted optic */
  onUpdateComponent: (id: string, patch: Partial<Omit<BuilderComponent, "id" | "type">>, record?: boolean) => void;
  onSelectComponent: (id: string) => void;
  onRotateSelected: (direction: 1 | -1) => void;
  traced: boolean;
  onToggleTraced: () => void;
  aimStatuses: Map<string, AimStatus> | null;
  onSetAim: (id: string, targetId: string) => void;
  aimPickId: string | null;
  onPickAim: (id: string) => void;
  onFlipAim: (id: string) => void;
  onSnapAim: (id: string) => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  /** several parts: one height for all, or one mount colour for those with a mount */
  onSetSelectedHeight: (height: number) => void;
  onSetSelectedMountColor: (color: string) => void;
  onSetStageMount: (opticId: string, stageId: string | undefined) => void;
  onStartBeam: () => void;
  onFinishBeam: () => void;
  onCancelBeam: () => void;
  onUndoBeamStep: () => void;
  onBeamColorChange: (color: string) => void;
  onStartConnect: () => void;
  onCancelConnect: () => void;
  onConnectKindChange: (kind: ConnectionKind) => void;
  onUpdateConnection: (id: string, patch: Partial<Omit<Connection, "id">>) => void;
  onDeleteConnection: (id: string) => void;
  onSelectBeam: (id: string) => void;
  onPinRoute: (route: LightRoute) => void;
  onUnpinRoute: (id: string) => void;
  onHoverRoute: (id: string | null) => void;
  onToggleAddStops: () => void;
  onUpdateBeam: (id: string, patch: Partial<Omit<Beam, "id">>, record?: boolean) => void;
  /** snapshot the scene before a run of unrecorded edits (a slider drag) */
  onCheckpoint: () => void;
  onDeleteBeam: (id: string) => void;
  /** drop a beam at index `to` of the list; true when it moved */
  onMoveBeam: (id: string, to: number, how: "drag" | "keyboard") => boolean;
  onSetBeamHidden: (id: string, hidden: boolean) => void;
  onStartFrame: () => void;
  onCancelFrame: () => void;
  /** the selected frame was just drawn: its label field takes focus */
  focusFrameLabel: boolean;
  onFrameLabelFocused: () => void;
  onSelectFrame: (id: string) => void;
  onUpdateFrame: (id: string, patch: Partial<Omit<Frame, "id">>, record?: boolean) => void;
  onDeleteFrame: (id: string) => void;
  onMoveFrame: (id: string, to: number, how: "drag" | "keyboard") => boolean;
  onSetFrameHidden: (id: string, hidden: boolean) => void;
  groups: Group[];
  /** the group whose name is being edited in its row, if any */
  renamingGroupId: string | null;
  onSelectGroup: (id: string) => void;
  /** the row under the pointer, whose members the table outlines */
  onHoverGroup: (id: string | null) => void;
  onRenameGroupStart: (id: string) => void;
  /** null ends the edit and keeps the old name */
  onRenameGroup: (id: string, name: string | null) => void;
  /** unrecorded: a colour pick is made one undo step by onCheckpoint at its start */
  onSetGroupColor: (id: string, color: string) => void;
  /** the group's eye steps shown → faded → hidden */
  onSetGroupHidden: (id: string, show: GroupShow) => void;
  onDeleteGroup: (id: string) => void;
  /** ⌘G: the selection as a new group */
  onGroupSelected: () => void;
  /** group mode, from the empty Groups slot: pick parts, then Enter groups them */
  groupMode: boolean;
  /** touch Select mode: taps add parts to the selection (#486) */
  selectMore: boolean;
  onToggleSelectMore: () => void;
  onStartGroupMode: () => void;
  /** Enter, or the slot pressed again: groups two parts or more, else just stops */
  onFinishGroupMode: () => void;
  /** download a group as its own setup file, `<name>.json` */
  onExportGroup: (id: string) => void;
  /** a setup file's text to merge into the table; null when the file was too big to read */
  onImport: (text: string | null, fileName: string) => void;
  /** set while an import waits on what to do with a group the table already has */
  importChoice: { names: string[] } | null;
  onImportChoice: (choice: "replace" | "copy" | null) => void;
  /** set while a shared link waits on whether to replace the work on the table */
  shareChoice: boolean;
  /** true opens the shared setup, false keeps the table */
  onShareChoice: (open: boolean) => void;
  /** the page's address with the setup in its hash */
  getShareUrl: () => string;
  onCopyLink: () => void;
  /** several ids join or leave as one undo step */
  onSetGroupMembership: (groupId: string, ids: string[], isMember: boolean) => void;
  onToggleLabels: () => void;
  onToggleDistances: () => void;
  onToggleGrid: () => void;
  onTogglePosts: () => void;
  onToggleMonitors: () => void;
  onLightingChange: (patch: Partial<Lighting>) => void;
  /** unrecorded: a drag is made one undo step by onCheckpoint at its start */
  onLabelScaleChange: (scale: number) => void;
  onViewChange: (view: CameraView) => void;
  onFit: () => void;
  keyScheme: KeyScheme;
  onKeyScheme: (scheme: KeyScheme) => void;
  onToggleMode: () => void;
  quality: GraphicsQuality;
  onToggleQuality: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSave: () => void;
  /** the setup as it stands, for the JSON panel to follow */
  scene: BuilderSceneData;
  /** replace the table with a setup the JSON panel checked: one undo step */
  onApplyScene: (scene: BuilderSceneData, summary: string) => void;
  onExportPng: () => void;
  /** the setup brief: to the clipboard, or saved as a .md file */
  onCopyBrief: () => void;
  onDownloadBrief: () => void;
  onResetExample: () => void;
  onClear: () => void;
  /** ⌥0: every moved panel back to its place */
  onResetPanels: () => void;
};

type Hint = ModeHint;

/** The lists the panel rail holds. */
type ListId = "beams" | "frames" | "groups";

/** Key hints appear only inside a mode — the rest of the time the canvas stays quiet. */
function modeHints(props: BuilderHudProps): { label: string; hints: Hint[] } | null {
  if (props.aimPickId) return { label: "Aim", hints: [["Click", "target"], ["Esc", "cancel"]] };
  if (props.groupMode) return { label: "Group", hints: groupModeHints(props.selected.length) };
  if (props.selectMore) return { label: "Select", hints: selectMoreHints() };
  if (props.beamMode)
    return {
      label: "Beam",
      hints: [
        ["Click", "stop"],
        ["Enter", "done"],
        ["Esc", "cancel"],
      ],
    };
  // a drag makes a rectangle only before the first corner; after it, it pans
  if (props.drawingFrame)
    return {
      label: "Frame",
      hints:
        props.frameCorners === 0
          ? [
              ["Drag", "rectangle"],
              ["Click", "corner"],
              ["Esc", "cancel"],
            ]
          : [
              ["Click", "corner"],
              ["Enter", "done"],
              ["⌫", "undo"],
              ["Esc", "cancel"],
            ],
    };
  if (props.connectDraft)
    return {
      label: CONNECTION_KINDS[props.connectDraft.kind].label,
      hints: [
        ["Click", props.connectDraft.from ? "to" : "from"],
        ["Esc", "cancel"],
      ],
    };
  if (props.addingStops)
    return {
      label: "Stops",
      hints: [
        ["Click", "add"],
        ["Enter", "done"],
      ],
    };
  if (props.placingType)
    return {
      label: COMPONENT_SPECS[props.placingType].label,
      hints: [
        ["Click", "place"],
        ["Esc", "cancel"],
      ],
    };
  return null;
}

/**
 * A list's panel: as wide as its rows, minimised and brought back by its slot
 * on the panel rail, never maximised.
 */
const LIST_PANEL = { fitWidth: true, minimises: true, maximises: false };

/**
 * The beams box: one row per beam, in list order. Press a row to select its
 * beam, or drag it to a new place in the list (Alt+↑ / Alt+↓ moves a focused
 * row one place); its buttons hide or show it on the table, or delete it. A
 * hidden beam's row stays, dimmed. Keyboard focus follows the edit: a moved
 * beam's row keeps focus on its select button, and a deleted beam's row hands
 * focus to the beam that took its place.
 */
function BeamList({
  components,
  beams,
  trace,
  selectedId,
  besideParts,
  onSelect,
  onMove,
  onSetHidden,
  onDelete,
  onSelectComponent,
}: {
  components: BuilderComponent[];
  beams: Beam[];
  trace: TraceResult | null;
  selectedId: string | null;
  besideParts: boolean;
  onSelect: (id: string) => void;
  onMove: (id: string, to: number, how: "drag" | "keyboard") => boolean;
  onSetHidden: (id: string, hidden: boolean) => void;
  onDelete: (id: string) => void;
  onSelectComponent: (id: string) => void;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  // a row's buttons, in order: select, hide, delete; the first enabled one wanted gets focus
  const focusAfter = useRef<{ row: number; wanted: number[] } | null>(null);
  useEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    const rows = listRef.current?.children;
    if (!target || !rows?.length) return;
    const buttons = Array.from(rows[Math.min(target.row, rows.length - 1)].querySelectorAll("button"));
    target.wanted.map((at) => buttons[at]).find((button) => button && !button.disabled)?.focus();
  }, [beams]);

  const { listClass, rowProps } = useRowDrag({
    listRef,
    count: beams.length,
    onMove: (from, to, how) => {
      if (how === "keyboard") focusAfter.current = { row: to, wanted: [0] };
      return onMove(beams[from].id, to, how);
    },
  });
  const panel = usePanel("beams", LIST_PANEL);

  const list = (
    <ol
      ref={listRef}
      role="list"
      aria-label={panel.moves ? undefined : "Beams"}
      data-guide={panel.moves ? undefined : "beams"}
      className={`${panel.moves ? "" : "builderIsland "}builderHud__beams${besideParts ? " is-besideParts" : ""} ${listClass}`}
    >
      {beams.map((beam, index) => {
        const name = beamDisplayName(beam);
        const selected = selectedId === beam.id;
        const drag = rowProps(index);
        const tracedLength = trace ? tracedBeamLengthMm(trace, beam) : undefined;
        return (
          <li
            key={beam.id}
            {...drag}
            data-branch-depth={branchDepth(beams, beam.id)}
            style={{ "--beam-branch-depth": branchDepth(beams, beam.id) } as CSSProperties}
            className={`builderBeamRow${selected ? " is-selected" : ""}${beam.hidden ? " is-hidden" : ""} ${drag.className}`}
          >
            <button
              type="button"
              className="builderBeamRow__select"
              aria-pressed={selected}
              onClick={() => onSelect(beam.id)}
            >
              <span className="builderBeamRow__dot" style={{ background: beam.color }} />
              <span className="builderBeamRow__name">{beam.parentId ? "↳ " : ""}{name}</span>
              <span className="builderReadout" title={tracedLength === undefined ? "Drawn path length" : "Traced path length"}>
                {Math.round(tracedLength ?? measureBeam(components, beam).lengthMm)} mm
              </span>
            </button>
            <span className="builderBeamRow__actions" data-no-drag>
              <IconButton
                icon={beam.hidden ? "eyeOff" : "eye"}
                // a toggle: the label stays put and aria-pressed carries the state
                label={`Hide ${name}`}
                active={Boolean(beam.hidden)}
                onClick={() => onSetHidden(beam.id, !beam.hidden)}
              />
              <IconButton
                icon="trash"
                label={`Delete ${name}`}
                onClick={() => {
                  focusAfter.current = { row: index, wanted: [0] };
                  onDelete(beam.id);
                }}
              />
            </span>
          </li>
        );
      })}
    </ol>
  );
  const checks = trace ? (
    <div className="builderTraceChecks" aria-label="Traced Beam checks">
      <strong>Traced Beam checks</strong>
      {trace.checks.length ? trace.checks.map((check) => (
        <button type="button" key={`${check.kind}-${check.componentId}`} onClick={() => onSelectComponent(check.componentId)}>
          {check.message}
        </button>
      )) : <span>No checks</span>}
    </div>
  ) : null;
  // a list holds only rows, so with a title bar the island is a section around it
  if (!panel.moves) return <>{list}{checks}</>;
  return (
    <section
      {...panel.frame}
      className={`builderIsland builderHud__frames builderHud__beamsPanel${panel.className}`}
      aria-labelledby="builderBeamsTitle"
      data-guide="beams"
    >
      <PanelBar title="Beams" titleId="builderBeamsTitle" grip={false} {...panel.bar} />
      {list}
      {checks}
      {panel.resize ? <PanelResize {...panel.resize} /> : null}
    </section>
  );
}

const KEY_SCHEME_OPTIONS: { value: KeyScheme; label: string }[] = [
  { value: "default", label: "Normal" },
  { value: "vim", label: "Vim" },
];

/** a loss's share of the light: the Power sign's battery, read-only */
function PowerMeter({ power }: { power: number }) {
  const percent = Math.round(Math.min(1, Math.max(0, power)) * 100);
  return <span className="builderLightList__power" role="meter" aria-label="Power" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent}%`}>
    <span className="builderLightList__battery" aria-hidden="true" style={{ "--power": `${percent}%` } as CSSProperties}><span /></span>
    <span aria-hidden="true">{percent}%</span>
  </span>;
}

/**
 * A Monitor's row in the Light panel: power and radius with one spot; total
 * power, how many spots, and the spread in arrival time with several.
 */
function monitorHeadline({ spots, pairs, totalPower }: MonitorReading): string {
  if (spots.length === 0) return "no light here";
  const power = `${formatSignificant(totalPower * 100, 3)}%`;
  if (spots.length === 1) return spots[0].gaussian ? `${power} · r ${lengthLabel(spots[0].gaussian.radiusMm)}` : power;
  const widest = pairs.reduce((most, pair) => Math.max(most, pair.deltaTimePs), 0);
  return `${power} · ${spots.length} spots${pairs.length ? ` · Δt ${timeLabel(widest)}` : ""}`;
}

function LightList({
  components, beams, trace, selectedId, besideParts, onSelect, onPin, onUnpin, onHover,
  onSetHidden, onSelectComponent,
}: {
  components: BuilderComponent[];
  beams: Beam[];
  trace: TraceResult;
  selectedId: string | null;
  besideParts: boolean;
  onSelect: (id: string) => void;
  onPin: (route: LightRoute) => void;
  onUnpin: (id: string) => void;
  onHover: (id: string | null) => void;
  onSetHidden: (id: string, hidden: boolean) => void;
  onSelectComponent: (id: string) => void;
}) {
  const panel = usePanel("beams", LIST_PANEL);
  const [openReadout, setOpenReadout] = useState<string | null>(null);
  const routes = traceRoutes(trace, beams);
  const routed = new Set(routes.flatMap((route) => route.beam ? [route.beam.id] : []));
  const handDrawn = beams.filter((beam) => !routed.has(beam.id));
  const unpinned = routes.filter((route) => !route.beam);
  const looseChecks = looseTraceChecks(trace, routes);
  const nameOf = (id: string) => {
    const component = components.find((part) => part.id === id);
    return component ? componentDisplayName(component) : id;
  };
  const toggleReadout = (id: string) => setOpenReadout((current) => current === id ? null : id);
  const monitors = components.filter((part) => part.type === "monitor");
  const list = (
    <div className={`builderHud__beams builderLightList${besideParts ? " is-besideParts" : ""}`} aria-label="Light" data-guide="beams">
      {unpinned.length ? <button type="button" className="builderLightList__heading" onMouseEnter={() => onHover("*")} onMouseLeave={() => onHover(null)} onFocus={() => onHover("*")} onBlur={() => onHover(null)}>unpinned · {unpinned.length}</button> : null}
      {trace.trees.map((tree) => {
        const laser = components.find((part) => part.id === tree.laserId);
        const own = routes.filter((route) => route.laserId === tree.laserId);
        return <section key={tree.laserId} className="builderLightList__laser">
          <h3><span className="builderBeamRow__dot" style={{ background: laser ? laserLightColor(laser) : undefined }} />{nameOf(tree.laserId)}</h3>
          {own.map((route) => <div key={route.id} className="builderLightList__route" onMouseEnter={() => onHover(route.id)} onMouseLeave={(event) => { if (!event.currentTarget.contains(document.activeElement)) onHover(null); }} onFocus={() => onHover(route.id)} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) onHover(null); }}>
            <div className="builderLightList__row">
              {route.beam ? (
                <button type="button" className="builderLightList__beam" aria-pressed={selectedId === route.beam.id} onClick={() => onSelect(route.beam!.id)}>
                  <span className="builderBeamRow__dot" style={{ background: route.beam.color }} />{beamDisplayName(route.beam)}
                </button>
              ) : (
                <button type="button" className="builderLightList__endpoint" aria-label={`Highlight route to ${route.endId ? nameOf(route.endId) : "open light"}`} onClick={() => onHover(route.id)}><span className="builderBeamRow__dot" style={{ background: laser ? laserLightColor(laser) : undefined }} /><span className="builderLightList__endpointName">{nameOf(tree.laserId)} → {route.endId ? nameOf(route.endId) : "open light"}</span></button>
              )}
              <span className="builderLightList__readouts">
                {([
                  { kind: "wavelength", label: "Wavelength", value: "—", icon: "ruler" as const },
                  { kind: "length", label: "Path length", value: `${Math.round(route.lengthMm)} mm`, icon: "clock" as const },
                  { kind: "power", label: "Power", value: `${Math.round(route.power * 100)}%`, icon: null },
                ]).map((readout) => {
                  const id = `${route.id}:${readout.kind}`;
                  return <button
                    key={readout.kind}
                    type="button"
                    className="builderLightList__readout"
                    aria-label={`${readout.label}: ${readout.value === "—" ? "unavailable" : readout.value}`}
                    aria-pressed={openReadout === id}
                    title={readout.kind === "length" ? `Path length · ${lengthToPicoseconds(route.lengthMm).toFixed(1)} ps travel time` : readout.label}
                    onClick={() => toggleReadout(id)}
                  >
                    {readout.icon ? <Icon name={readout.icon} size={16} /> : <span className="builderLightList__battery" style={{ "--power": `${Math.max(0, Math.min(100, route.power * 100))}%` } as CSSProperties}><span /></span>}
                    <span className="builderLightList__readoutValue">{readout.value}</span>
                  </button>;
                })}
                {(() => {
                  const end = route.segments.at(-1);
                  if (!end?.field || !end.direction) return null;
                  const id = `${route.id}:polarization`;
                  const value = polarizationLabel(end.field, end.direction);
                  return <button
                    type="button"
                    className="builderLightList__readout"
                    aria-label={`Polarization: ${value}`}
                    aria-pressed={openReadout === id}
                    title={`Polarization · ${value}`}
                    onClick={() => toggleReadout(id)}
                  >
                    <PolarizationIcon state={polarizationState(end.field, end.direction)} size={16} />
                    <span className="builderLightList__readoutValue">{value}</span>
                  </button>;
                })()}
              </span>
              {route.beam ? <IconButton icon={route.beam.hidden ? "eyeOff" : "eye"} label={`${route.beam.hidden ? "Show" : "Hide"} ${beamDisplayName(route.beam)}`} active={Boolean(route.beam.hidden)} onClick={() => onSetHidden(route.beam!.id, !route.beam!.hidden)} /> : null}
              <IconButton
                icon="pin"
                off={!route.beam}
                label={route.beam ? `Unpin ${beamDisplayName(route.beam)}` : `Pin route to ${route.endId ? nameOf(route.endId) : "open light"}`}
                active={Boolean(route.beam)}
                disabled={!route.beam && route.path.length < 2}
                onClick={() => route.beam ? onUnpin(route.beam.id) : onPin(route)}
              />
            </div>
            {route.checks.map((check) => <button type="button" className="builderLightList__check" key={`${check.kind}-${check.componentId}`} onClick={() => onSelectComponent(check.componentId)}>{check.message}</button>)}
          </div>)}
          {trace.losses?.filter((loss) => loss.laserId === tree.laserId).map((loss, index) => (
            <div key={`${loss.routeId}-${loss.componentId}-${index}`} className="builderLightList__route">
              <div className="builderLightList__readouts">
                <span>Absorbed by {nameOf(loss.componentId)}</span>
                <span>{Math.round(loss.power * 100)}%</span>
              </div>
            </div>
          ))}
        </section>;
      })}
      {monitors.length ? <section className="builderLightList__monitors" aria-label="Monitors"><h3>Monitors</h3>{monitors.map((monitor) => (
        <button key={monitor.id} type="button" className="builderLightList__monitor" onClick={() => onSelectComponent(monitor.id)}>
          <span className="builderLightList__monitorName">{componentDisplayName(monitor)}</span>
          <span className="builderLightList__monitorValue">{monitorHeadline(readMonitor(trace, monitor.position, rotate(monitor.orientation, [1, 0, 0]), nameOf))}</span>
        </button>
      ))}</section> : null}
      {looseChecks.length ? <section className="builderLightList__loose"><h3>Other checks</h3>{looseChecks.map((check) => <button type="button" className="builderLightList__check" key={`${check.kind}-${check.componentId}`} onClick={() => onSelectComponent(check.componentId)}>{check.message}</button>)}</section> : null}
      {handDrawn.length ? <section className="builderLightList__legacy" aria-label="Legacy"><h3>Legacy</h3><div className="builderLightList__drawn" role="list">{handDrawn.map((beam) => {
        const reason = trace.matchedDrawnBeamIds.includes(beam.id)
          ? "No separate traced route for this Beam"
          : trace.checks.find((check) => check.message.startsWith(`${beam.label || beam.id}: `))?.message ?? "Drawn path differs from traced light";
        return <div key={beam.id} className="builderLightList__drawnRow" role="listitem">
          <button type="button" onClick={() => onSelect(beam.id)}><span className="builderBeamRow__dot" style={{ background: beam.color }} />{beamDisplayName(beam)}</button>
          <IconButton icon={beam.hidden ? "eyeOff" : "eye"} label={`${beam.hidden ? "Show" : "Hide"} ${beamDisplayName(beam)}`} active={Boolean(beam.hidden)} onClick={() => onSetHidden(beam.id, !beam.hidden)} />
          <small>{reason}</small>
        </div>;
      })}</div></section> : null}
    </div>
  );
  if (!panel.moves) return <div className="builderIsland builderLightList__panel">{list}</div>;
  return <section {...panel.frame} className={`builderIsland builderHud__frames builderHud__beamsPanel builderLightList__panel${panel.className}`} aria-labelledby="builderLightTitle" data-guide="beams">
    <PanelBar title="Light" titleId="builderLightTitle" grip={false} {...panel.bar} />
    {list}
    {panel.resize ? <PanelResize {...panel.resize} /> : null}
  </section>;
}

/**
 * The frames section, under the beams box: one row per frame, to select it,
 * drag it to a new place in the list (Alt+↑ / Alt+↓ moves a focused row), hide
 * or show it, or delete it. Focus follows the edit as in the beams box.
 */
function FrameList({
  frames,
  selectedId,
  onSelect,
  onMove,
  onSetHidden,
  onDelete,
}: {
  frames: Frame[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onMove: (id: string, to: number, how: "drag" | "keyboard") => boolean;
  onSetHidden: (id: string, hidden: boolean) => void;
  onDelete: (id: string) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  // a moved frame's row keeps focus, and a deleted frame's row hands it to the one that took its place
  const focusRow = useRef<number | null>(null);
  useEffect(() => {
    const row = focusRow.current;
    focusRow.current = null;
    const rows = listRef.current?.children;
    if (row === null || !rows?.length) return;
    rows[Math.min(row, rows.length - 1)].querySelector("button")?.focus();
  }, [frames]);

  const { listClass, rowProps } = useRowDrag({
    listRef,
    count: frames.length,
    onMove: (from, to, how) => {
      if (how === "keyboard") focusRow.current = to;
      return onMove(frames[from].id, to, how);
    },
  });
  const panel = usePanel("frames", LIST_PANEL);

  return (
    <section
      {...panel.frame}
      className={`builderIsland builderHud__frames${panel.className}`}
      aria-labelledby="builderFramesTitle"
      data-guide="frames"
    >
      {panel.moves ? (
        <PanelBar title="Frames" titleId="builderFramesTitle" grip={false} {...panel.bar} />
      ) : (
        <h2 id="builderFramesTitle" className="builderHud__listTitle">
          Frames
        </h2>
      )}
      <ul ref={listRef} role="list" className={`builderHud__frameRows ${listClass}`}>
        {frames.map((frame, index) => {
          const name = frameDisplayName(frame);
          const selected = selectedId === frame.id;
          const drag = rowProps(index);
          return (
            <li
              key={frame.id}
              {...drag}
              className={`builderBeamRow${selected ? " is-selected" : ""}${frame.hidden ? " is-hidden" : ""} ${drag.className}`}
            >
              <button type="button" className="builderBeamRow__select" aria-pressed={selected} onClick={() => onSelect(frame.id)}>
                <span className="builderBeamRow__dot builderBeamRow__dot--square" style={{ background: frame.color }} />
                <span className="builderBeamRow__name">{name}</span>
              </button>
              <span className="builderBeamRow__actions" data-no-drag>
                <IconButton
                  icon={frame.hidden ? "eyeOff" : "eye"}
                  // a toggle: the label stays put and aria-pressed carries the state
                  label={`Hide ${name}`}
                  active={Boolean(frame.hidden)}
                  onClick={() => onSetHidden(frame.id, !frame.hidden)}
                />
                <IconButton
                  icon="trash"
                  label={`Delete ${name}`}
                  onClick={() => {
                    focusRow.current = index;
                    onDelete(frame.id);
                  }}
                />
              </span>
            </li>
          );
        })}
      </ul>
      {panel.resize ? <PanelResize {...panel.resize} /> : null}
    </section>
  );
}

/**
 * A group row's ⋯ menu: rename, save it as its own file, ungroup. Closes on a
 * pick, a click outside or Esc.
 */
function GroupRowMenu({
  name,
  onRename,
  onExport,
  onDelete,
}: {
  name: string;
  onRename: () => void;
  onExport: () => void;
  onDelete: () => void;
}) {
  // the list is fixed to the viewport, opening up from the button: the box it
  // sits in scrolls, and would clip it
  const [place, setPlace] = useState<{ left: number; bottom: number } | null>(null);
  const open = place !== null;
  const listRef = useRef<HTMLSpanElement>(null);
  const ref = useBubbleDismiss<HTMLSpanElement>(open, useCallback(() => setPlace(null), []), listRef);
  const run = (action: () => void) => () => {
    setPlace(null);
    action();
  };
  return (
    <span className="builderMenu builderGroupMenu" ref={ref}>
      <button
        type="button"
        className={`builderIconBtn${open ? " is-active" : ""}`}
        aria-label={`More for ${name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title="More"
        onClick={(event) => {
          if (open) return setPlace(null);
          const box = event.currentTarget.getBoundingClientRect();
          setPlace({ left: box.left, bottom: window.innerHeight - box.top + 4 });
        }}
      >
        <Icon name="more" />
      </button>
      {place
        ? createPortal(
            <span ref={listRef} className="builderMenu__list builderGroupMenu__list" role="menu" style={place}>
              <button type="button" role="menuitem" onClick={run(onRename)}>
                Rename
              </button>
              <button type="button" role="menuitem" onClick={run(onExport)}>
                Export group…
              </button>
              <button type="button" role="menuitem" onClick={run(onDelete)}>
                Delete group
              </button>
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}

/** A group's name, edited in place: Enter or leaving the field keeps it, Esc puts the old one back. */
function GroupNameInput({
  name,
  onDone,
}: {
  name: string;
  onDone: (name: string | null) => void;
}) {
  const [draft, setDraft] = useState(name);
  const done = useRef(false);
  const finish = (value: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(value);
  };
  return (
    <input
      className="builderGroupRow__nameInput"
      aria-label="Group name"
      value={draft}
      maxLength={LABEL_MAX_LENGTH}
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") finish(draft);
        else if (event.key === "Escape") {
          event.stopPropagation();
          finish(null);
        }
      }}
      onBlur={() => finish(draft)}
    />
  );
}

/**
 * The Groups box, under the frames: one row per group, with its colour (click
 * to change), its name (double-click or ⋯ → Rename to edit it in place), how
 * many members it has, an eye to hide or show it, and a ⋯ menu. Press a row to
 * select its parts; hover it to outline its members on the table.
 */
function GroupList({
  groups,
  renamingId,
  onSelect,
  onHover,
  onRename,
  onRenameStart,
  onSetColor,
  onCheckpoint,
  onSetHidden,
  onExport,
  onDelete,
}: {
  groups: Group[];
  /** the group whose name is being edited, if any */
  renamingId: string | null;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
  /** null leaves the name as it was */
  onRename: (id: string, name: string | null) => void;
  onRenameStart: (id: string) => void;
  /** unrecorded: a picker's drag is one undo step by onCheckpoint at its start */
  onSetColor: (id: string, color: string) => void;
  onCheckpoint: () => void;
  onSetHidden: (id: string, show: GroupShow) => void;
  /** download the group as its own setup file */
  onExport: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const picking = useRef<string | null>(null);
  const panel = usePanel("groups", LIST_PANEL);
  return (
    <section
      {...panel.frame}
      className={`builderIsland builderHud__frames${panel.className}`}
      aria-labelledby="builderGroupsTitle"
      data-guide="groups"
    >
      {panel.moves ? (
        <PanelBar title="Groups" titleId="builderGroupsTitle" grip={false} {...panel.bar} />
      ) : (
        <h2 id="builderGroupsTitle" className="builderHud__listTitle">
          Groups
        </h2>
      )}
      <ul role="list" className="builderHud__frameRows" onPointerLeave={() => onHover(null)}>
        {groups.map((group) => {
          const show = groupShow(group);
          const next = nextGroupShow(show);
          return (
          <li
            key={group.id}
            className={`builderBeamRow builderGroupRow${show === "hidden" ? " is-hidden" : show === "faded" ? " is-faded" : ""}`}
            onPointerEnter={() => onHover(group.id)}
            onFocus={() => onHover(group.id)}
            onBlur={() => onHover(null)}
          >
            <label className="builderGroupRow__swatch" title="Colour" style={{ background: group.color }}>
              <input
                type="color"
                aria-label={`${group.name} colour`}
                value={group.color}
                onChange={(event) => {
                  if (picking.current !== group.id) {
                    picking.current = group.id;
                    onCheckpoint();
                  }
                  onSetColor(group.id, event.target.value);
                }}
                onBlur={() => {
                  picking.current = null;
                }}
              />
            </label>
            {renamingId === group.id ? (
              <GroupNameInput name={group.name} onDone={(name) => onRename(group.id, name)} />
            ) : (
              <button
                type="button"
                className="builderBeamRow__select"
                title="Select its parts · double-click to rename"
                onClick={() => onSelect(group.id)}
                onDoubleClick={() => onRenameStart(group.id)}
              >
                <span className="builderBeamRow__name">{group.name}</span>
                <span className="builderReadout">{group.members.length}</span>
              </button>
            )}
            <span className="builderBeamRow__actions">
              {/* one eye, three steps; the label says what the next click does */}
              <IconButton
                icon={show === "hidden" ? "eyeOff" : show === "faded" ? "eyeFaded" : "eye"}
                label={`${next === "faded" ? "Fade" : next === "hidden" ? "Hide" : "Show"} ${group.name}`}
                active={show !== "shown"}
                onClick={() => onSetHidden(group.id, next)}
              />
              <GroupRowMenu
                name={group.name}
                onRename={() => onRenameStart(group.id)}
                onExport={() => onExport(group.id)}
                onDelete={() => onDelete(group.id)}
              />
            </span>
          </li>
          );
        })}
      </ul>
      {panel.resize ? <PanelResize {...panel.resize} /> : null}
    </section>
  );
}

/**
 * Asked when an imported file brings a group the table already has: replace
 * it with the file's, add the file's as a copy, or cancel. Esc cancels.
 */
function ImportChoiceDialog({
  names,
  onChoose,
}: {
  names: string[];
  onChoose: (choice: "replace" | "copy" | null) => void;
}) {
  useEscapeCloses(useCallback(() => onChoose(null), [onChoose]));
  const which = names.length === 1 ? names[0] : `${names.length} groups`;
  return (
    <div className="builderImportChoice__backdrop">
      <section
        className="builderIsland builderImportChoice"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="builderImportChoiceTitle"
        aria-describedby="builderImportChoiceText"
      >
        <h2 id="builderImportChoiceTitle" className="builderAbout__title">
          {names.length === 1 ? `${names[0]} is already on the table` : "These groups are already on the table"}
        </h2>
        <p id="builderImportChoiceText" className="builderAbout__description">
          {names.length === 1
            ? "Replace it with the file's, or add the file's beside it as a copy."
            : `${names.join(", ")}. Replace them with the file's, or add the file's beside them as copies.`}
        </p>
        <div className="builderBrief__actions">
          <button type="button" className="builderButton builderButton--primary" autoFocus onClick={() => onChoose("replace")}>
            Replace {which}
          </button>
          <button type="button" className="builderButton" onClick={() => onChoose("copy")}>
            Add as a copy
          </button>
          <button type="button" className="builderButton" onClick={() => onChoose(null)}>
            Cancel
          </button>
        </div>
      </section>
    </div>
  );
}

/**
 * Asked when a shared link arrives while the table holds work of its own:
 * open the shared setup in its place (one undo step), or keep the table. Esc keeps it.
 */
function ShareChoiceDialog({ onChoose }: { onChoose: (open: boolean) => void }) {
  useEscapeCloses(useCallback(() => onChoose(false), [onChoose]));
  return (
    <div className="builderImportChoice__backdrop">
      <section
        className="builderIsland builderImportChoice"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="builderShareChoiceTitle"
        aria-describedby="builderShareChoiceText"
      >
        <h2 id="builderShareChoiceTitle" className="builderAbout__title">
          Open the shared setup?
        </h2>
        <p id="builderShareChoiceText" className="builderAbout__description">
          It replaces what is on your table. ⌘Z brings yours back.
        </p>
        <div className="builderBrief__actions">
          <button type="button" className="builderButton builderButton--primary" autoFocus onClick={() => onChoose(true)}>
            Open shared setup
          </button>
          <button type="button" className="builderButton" onClick={() => onChoose(false)}>
            Keep mine
          </button>
        </div>
      </section>
    </div>
  );
}

/**
 * Esc closes the panel. Capture, and stop, so this Esc closes only the panel:
 * the scene's Esc chain peels one layer per press and would otherwise also deselect.
 */
function useEscapeCloses(onClose: () => void) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);
}

/** The setup brief, to copy into an AI assistant or save. */
function BriefPanel({
  onCopy,
  onDownload,
  onClose,
}: {
  onCopy: () => void;
  onDownload: () => void;
  onClose: () => void;
}) {
  const brief = useMemo(() => setupBrief(), []);
  useEscapeCloses(onClose);
  const panel = usePanel("brief", { keepHeight: true, opensRestored: true });

  return (
    <aside
      {...panel.frame}
      className={`builderIsland builderAbout builderBrief builderBrief--right${panel.className}`}
      aria-labelledby="builder-brief-title"
    >
      {panel.moves ? (
        <PanelBar title="Setup brief" titleId="builder-brief-title" onClose={onClose} {...panel.bar} />
      ) : (
        <h2 id="builder-brief-title" className="builderAbout__title">
          Setup brief
        </h2>
      )}
      <p className="builderAbout__description">
        For an AI assistant. Open its reply in the Setup JSON panel: QUOP ▾, then .json.
      </p>
      <div className="builderBrief__actions">
        <button type="button" className="builderButton builderButton--primary" onClick={onCopy}>
          Copy
        </button>
        <button type="button" className="builderButton" onClick={onDownload}>
          Download .md
        </button>
      </div>
      <pre className="builderBrief__text" tabIndex={0} aria-label="The setup brief, in Markdown">
        {brief}
      </pre>
      {panel.moves ? null : (
        <button
          type="button"
          className="builderHud__close"
          aria-label="Close panel"
          title="Close (Esc)"
          onClick={onClose}
        >
          <Icon name="close" size={16} />
        </button>
      )}
      {panel.resize ? <PanelResize {...panel.resize} /> : null}
    </aside>
  );
}

/** How long the table must be still before the JSON panel writes it out again, ms. */
const JSON_SETTLE_MS = 120;

/**
 * The setup as JSON, to read, tweak, copy, paste over or fill from a file,
 * in the parts panel's place. The box follows the table until the author
 * edits it; then it holds their draft (see json-panel-text). Typed or pasted
 * edits reach the table through Apply; opening a valid file replaces it at once.
 * Both paths take only text checkSceneText passed:
 * within its size, valid JSON, a setup's shape and counts, colours and labels
 * made safe by parseScene.
 */
function JsonPanel({
  scene,
  emptyClicks,
  onApply,
  onClose,
  onSave,
  onImport,
}: {
  scene: BuilderSceneData;
  emptyClicks: number;
  onApply: (scene: BuilderSceneData, summary: string) => void;
  onClose: () => void;
  onSave: () => void;
  onImport: BuilderHudProps["onImport"];
}) {
  // A drag previews a new scene on every pointer move, so the box writes the
  // table out once it has been still for a moment, not on every frame.
  const [live, setLive] = useState(() => serializeScene(scene));
  useEffect(() => {
    const timer = window.setTimeout(() => setLive(serializeScene(scene)), JSON_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [scene]);
  const [draft, setDraft] = useState<JsonDraft | null>(null);
  const view = jsonPanelView(live, draft);
  const { text, edited } = view;
  const [note, setNote] = useState<string | null>(null);
  // a large paste is checked once typing settles, not on every keystroke
  const settled = useDeferredValue(text);
  const check = useMemo(() => checkSceneText(settled), [settled]);
  const edit = (next: string) => setDraft(editJson(live, draft, next));
  // an open dialog (open a .json, or a group already on the table) takes its own Esc
  useEscapeCloses(
    useCallback(() => {
      if (!document.querySelector('[role="alertdialog"]')) onClose();
    }, [onClose]),
  );
  // a click on empty table closes the panel, unless it holds edits not yet applied
  const seenClicks = useRef(emptyClicks);
  useEffect(() => {
    if (emptyClicks === seenClicks.current) return;
    seenClicks.current = emptyClicks;
    if (!edited) onClose();
  }, [emptyClicks, edited, onClose]);

  const copy = async () => {
    try {
      // the table as it is this moment, even mid-settle, unless there's a draft
      await navigator.clipboard.writeText(draft ? draft.text : serializeScene(scene));
      setNote("Copied.");
    } catch {
      setNote("Copy blocked: use ⌘C.");
    }
  };
  const paste = async () => {
    try {
      const pasted = await navigator.clipboard.readText();
      if (pasted.length > SCENE_TEXT_MAX_BYTES) setNote("Too long.");
      else {
        edit(pasted);
        setNote("Pasted.");
      }
    } catch {
      setNote("Paste blocked: use ⌘V.");
    }
  };
  // the folder's Replace applies a checked file in one undo step
  const replaceFrom = async (file: File) => {
    if (file.size > SCENE_TEXT_MAX_BYTES) {
      setNote(`${file.name} is over ${SCENE_TEXT_MAX_BYTES / 1_000_000} MB.`);
      return;
    }
    const fileText = await file.text();
    const opened = checkSceneText(fileText);
    if (!opened.ok) {
      edit(fileText);
      setNote(`Couldn't open ${file.name}: ${opened.error}`);
      return;
    }
    setLive(serializeScene(opened.scene));
    setDraft(null);
    setNote(`Opened ${file.name}.`);
    onApply(opened.scene, opened.summary);
  };
  // the folder's Add: merged into the table as it stands (merge-setup)
  const addFrom = async (file: File) => {
    if (file.size > SCENE_TEXT_MAX_BYTES) {
      onImport(null, file.name);
      return;
    }
    onImport(await file.text(), file.name);
  };
  const panel = usePanel("json", { keepHeight: true, opensRestored: true });

  return (
    <aside
      {...panel.frame}
      className={`builderIsland builderAbout builderBrief builderJson${panel.className}`}
      aria-labelledby="builder-json-title"
    >
      {panel.moves ? (
        <PanelBar title="Setup JSON" titleId="builder-json-title" onClose={onClose} {...panel.bar} />
      ) : (
        <h2 id="builder-json-title" className="builderAbout__title">
          Setup JSON
        </h2>
      )}
      <div className="builderBrief__actions">
        <button
          type="button"
          className="builderButton builderButton--primary"
          disabled={!check.ok || !edited || settled !== text}
          onClick={() => {
            if (!check.ok) return;
            onApply(check.scene, check.summary);
            // follow the table again, from the setup just applied rather than
            // the one it replaced
            setLive(serializeScene(check.scene));
            setDraft(null);
          }}
        >
          Apply
        </button>
        <JsonPanelFiles
          onCopy={() => void copy()}
          onPaste={() => void paste()}
          onSave={onSave}
          onReplace={(file) => void replaceFrom(file)}
          onAdd={(file) => void addFrom(file)}
        />
      </div>
      <textarea
        className="builderBrief__text builderJson__text"
        value={text}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        aria-label="The setup, as JSON"
        aria-describedby="builder-json-check"
        aria-invalid={!check.ok}
        onChange={(event) => {
          edit(event.target.value);
          setNote(null);
        }}
      />
      <p id="builder-json-check" className={`builderJson__check${check.ok ? "" : " is-error"}`} role="status">
        {check.ok
          ? `${edited ? "Edited, not on the table yet" : "Live"}: ${check.summary}.${check.skipped ? ` ${check.skipped} skipped.` : ""}`
          : check.error}
      </p>
      {view.behind ? (
        <p className="builderJson__note">The table has changed since you began editing; Revert shows it as it is now.</p>
      ) : null}
      {note ? <p className="builderJson__note">{note}</p> : null}
      {edited ? (
        <button type="button" className="builderJson__revert" onClick={() => setDraft(null)}>
          Revert
        </button>
      ) : null}
      {panel.moves ? null : (
        <button
          type="button"
          className="builderHud__close"
          aria-label="Close panel"
          title="Close (Esc)"
          onClick={onClose}
        >
          <Icon name="close" size={16} />
        </button>
      )}
      {panel.resize ? <PanelResize {...panel.resize} /> : null}
    </aside>
  );
}

/**
 * Close a toolbar bubble on a pointer-down outside it, or on Esc. A part of it
 * drawn elsewhere (in a portal) counts as inside when its element is in `also`.
 */
function useBubbleDismiss<T extends HTMLElement = HTMLDivElement>(
  open: boolean,
  close: () => void,
  also?: RefObject<HTMLElement | null>,
) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!ref.current?.contains(target) && !also?.current?.contains(target)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close, also]);
  return ref;
}

/** Show's order, in its row and in the strip: what's on the table, a wider gap, how it's drawn. */
const SHOW_ORDER = ["grid", "labels", "posts", "monitors", "distances", "shadows", "light-graphics"];
const SHOW_BREAK = 5;

/**
 * What Show has on, at a glance: a faint row of small icons under the search
 * field, in the weight of the old controls hint. An icon is full ink while its
 * thing is on, grey and slashed while off. The whole strip is one button, and
 * Show's only trigger; it steps aside while Show is open.
 */
function ShowStatusRow({
  ref,
  items,
  breakAfter,
  open,
  onClick,
}: {
  ref: RefObject<HTMLButtonElement | null>;
  items: { id: string; label: string; icon: IconName; on: boolean }[];
  /** a hairline after this many icons, where Show's row has its wider gap */
  breakAfter?: number;
  open: boolean;
  onClick: () => void;
}) {
  const summary = items.map((item) => `${item.label} ${item.on ? "on" : "off"}`).join(" · ");
  return (
    <button
      ref={ref}
      type="button"
      className={`builderShowStatus${open ? " is-open" : ""}`}
      aria-label={`Show: ${summary}`}
      aria-expanded={open}
      title={`${summary}\nClick to change`}
      data-guide="show"
      onClick={onClick}
    >
      {items.map((item, i) => (
        <Fragment key={item.id}>
          {breakAfter === i ? <span className="builderShowStatus__sep" aria-hidden="true" /> : null}
          <span className={`builderShowStatus__icon${item.on ? " is-on" : ""}`}>
            <Icon name={item.icon} size={13} off={!item.on} />
          </span>
        </Fragment>
      ))}
    </button>
  );
}

/**
 * Show: the status strip, and the row of boxes that fans out under the search
 * field from it, one for each thing drawn on the table besides the setup and
 * for how it is drawn: grid, labels, posts, beam lengths, then lighting,
 * shadows and simple graphics. While labels are on, their size slider shows
 * under Labels; it is saved with the setup, and a drag previews as it moves
 * and is one undo step (its first change takes the snapshot). Lighting pops
 * the brightness slider, which is neither saved nor undone. `open` is held by
 * the HUD, so a mode starting can close it.
 */
function ShowMenu({
  posts,
  monitors,
  onToggleMonitors,
  grid,
  labels,
  distances,
  onTogglePosts,
  onToggleGrid,
  onToggleLabels,
  onToggleDistances,
  scale,
  onBegin,
  onChange,
  lighting,
  onLightingChange,
  lightGraphics,
  onToggleQuality,
  open,
  setOpen,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  posts: boolean;
  monitors: boolean;
  onToggleMonitors: () => void;
  grid: boolean;
  labels: boolean;
  distances: boolean;
  onTogglePosts: () => void;
  onToggleGrid: () => void;
  onToggleLabels: () => void;
  onToggleDistances: () => void;
  scale: number;
  onBegin: () => void;
  onChange: (scale: number) => void;
  lighting: Lighting;
  onLightingChange: (patch: Partial<Lighting>) => void;
  lightGraphics: boolean;
  onToggleQuality: () => void;
}) {
  const stripRef = useRef<HTMLButtonElement>(null);
  // the strip is hidden while the row is open, so focus can only go back to it once it shows again
  const refocus = useRef(false);
  useEffect(() => {
    if (open || !refocus.current) return;
    refocus.current = false;
    stripRef.current?.focus();
  }, [open]);
  const closeAndRefocus = useCallback(() => {
    refocus.current = true;
    setOpen(false);
  }, [setOpen]);
  const dismiss = useBubbleDismiss(open, useCallback(() => setOpen(false), [setOpen]));
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeAndRefocus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeAndRefocus]);
  const toggles: Record<string, ShowBox> = {
    grid: { id: "grid", label: "Grid", description: "The grid holes on the table", icon: "grid", on: grid, onToggle: onToggleGrid },
    labels: {
      id: "labels",
      label: "Labels",
      description: "Part names on the table, and their size",
      icon: "labels",
      on: labels,
      onToggle: onToggleLabels,
      slider: { label: "Label size", range: LABEL_SCALE_RANGE, value: scale, onBegin, onChange },
    },
    posts: { id: "posts", label: "Posts", description: "Posts under the parts", icon: "posts", on: posts, onToggle: onTogglePosts },
    monitors: { id: "monitors", label: "Monitors", description: "Monitors on the table and in a PNG", icon: "monitor", on: monitors, onToggle: onToggleMonitors },
    distances: {
      id: "distances",
      label: "Lengths",
      description: "Distances between Components reached by light",
      icon: "ruler",
      on: distances,
      onToggle: onToggleDistances,
    },
    shadows: {
      id: "shadows",
      label: "Shadows",
      description: "Shadows cast by the key light",
      icon: "shadow",
      on: lighting.shadows,
      onToggle: () => onLightingChange({ shadows: !lighting.shadows }),
    },
    "light-graphics": {
      id: "light-graphics",
      label: "Simple",
      description: "Simpler drawing, for a slow computer",
      icon: "gauge",
      on: lightGraphics,
      onToggle: onToggleQuality,
    },
  };
  const lightingBox: ShowBox = {
    id: "lighting",
    label: "Lighting",
    description: "Brightness of the light",
    icon: "light",
    slider: {
      label: "Brightness",
      range: BRIGHTNESS_RANGE,
      value: lighting.brightness,
      onChange: (brightness) => onLightingChange({ brightness }),
    },
  };
  const items = [
    ...SHOW_ORDER.slice(0, SHOW_BREAK).map((id) => toggles[id]),
    lightingBox,
    ...SHOW_ORDER.slice(SHOW_BREAK).map((id) => toggles[id]),
  ];

  return (
    <div className="builderShow" ref={dismiss}>
      <ShowStatusRow
        ref={stripRef}
        open={open}
        onClick={() => setOpen(!open)}
        breakAfter={SHOW_BREAK}
        items={[
          { id: "grid", label: "Grid holes", icon: "grid", on: grid },
          { id: "labels", label: "Labels", icon: "labels", on: labels },
          { id: "posts", label: "Posts", icon: "posts", on: posts },
          { id: "monitors", label: "Monitors", icon: "monitor", on: monitors },
          { id: "distances", label: "Distances between Components", icon: "ruler", on: distances },
          { id: "shadows", label: "Shadows", icon: "shadow", on: lighting.shadows },
          { id: "light-graphics", label: "Light graphics", icon: "gauge", on: lightGraphics },
        ]}
      />
      {open ? <ShowBoxes items={items} breakAfter={SHOW_BREAK} onClose={closeAndRefocus} /> : null}
    </div>
  );
}

/** ⌘ on a Mac, Ctrl elsewhere, read on the client only: the export is built without a navigator. */
function useCommandKeyLabel() {
  return useSyncExternalStore(
    noSubscription,
    () => (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"),
    () => "Ctrl K",
  );
}

function noSubscription() {
  return () => {};
}

/**
 * The search field, top centre: a button dressed as a text field, which opens
 * the Spotlight dialog as ⌘K and / do. Below 640 px it is the magnifier alone.
 */
function SearchField({ onOpen }: { onOpen: () => void }) {
  const shortcut = useCommandKeyLabel();
  return (
    <div className="builderIsland builderHud__search" data-guide="search">
      <button type="button" className="builderSearchField" aria-label="Search" title={`Search (${shortcut})`} onClick={onOpen}>
        <Icon name="search" size={16} />
        <span className="builderSearchField__text" aria-hidden="true">Search</span>
        <kbd className="builderSearchField__key" aria-hidden="true">{shortcut}</kbd>
      </button>
    </div>
  );
}

/** While placing, drawing, connecting or grouping: the mode and its keys, in the Show strip's place. */
function ModeBadge({ label, hints }: { label: string; hints: Hint[] }) {
  return (
    <p className="builderModeBadge">
      <span className="builderModeBadge__label">{label}</span>
      <span className="builderModeBadge__hints">
        {hints.map(([key, action]) => (
          <span key={`${key} ${action}`}>
            <kbd>{key}</kbd> {action}
          </span>
        ))}
      </span>
    </p>
  );
}

export default function BuilderHud(props: BuilderHudProps) {
  const {
    components,
    beams,
    selected,
    selectedBeam,
    placingType,
    trayOpen,
    beamMode,
    drawingFrame,
    connectDraft,
    groupMode,
    view,
  } = props;
  const mode = modeHints(props);
  // the brief and JSON panel open one at a time
  const [briefOpen, setBriefOpen] = useState(false);
  const [jsonOpen, setJsonOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const router = useRouter();
  // ⌘K / Ctrl K anywhere, as Spotlight; / where no text field has the keys, as Vim's search
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const commandK = (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k";
      const slash = event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !isTypingTarget(event.target);
      if (!commandK && !slash) return;
      event.preventDefault();
      setSearching((open) => (commandK ? !open : true));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // the checks list opens while a mouse rests on the triangle, and stays open once clicked
  const [checksOpen, setChecksOpen] = useState(false);
  const [checksHovered, setChecksHovered] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(readWhatsNew);
  const dismissWhatsNew = useCallback(() => {
    try { window.localStorage.setItem(WHATS_NEW_KEY, "dismissed"); } catch { /* storage can be unavailable */ }
    setWhatsNewOpen(false);
  }, []);
  useEffect(() => {
    if (!checksOpen && !checksHovered) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setChecksOpen(false);
      setChecksHovered(false);
    };
    window.addEventListener("keydown", close, true);
    return () => window.removeEventListener("keydown", close, true);
  }, [checksOpen, checksHovered]);
  // held here so a mode starting closes Show: the badge takes the strip's place, under the row
  const [showOpen, setShowOpen] = useState(false);
  if (mode && showOpen) setShowOpen(false);
  const closeCoach = useCallback(() => setCoachOpen(false), []);
  const showSheet = useCallback(() => setSheetOpen(true), []);
  const closeBrief = useCallback(() => setBriefOpen(false), []);
  const closeJson = useCallback(() => setJsonOpen(false), []);
  const { onCloseTray } = props;
  const panelsMove = usePanelsMove();
  const inspectorPanel = usePanel("inspector");
  useRememberedPanels();
  // where panels stay put, the rail hides a list rather than minimising it
  const [railHidden, setRailHidden] = useState<Partial<Record<ListId, boolean>>>({});
  // when the workspace shrinks, moved panels slide back in so their bars can be grabbed
  const panelLayerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const layer = panelLayerRef.current;
    if (!panelsMove || !layer) return;
    const observer = new ResizeObserver(() =>
      keepPanelsInside({ width: layer.clientWidth, height: layer.clientHeight }),
    );
    observer.observe(layer);
    return () => observer.disconnect();
  }, [panelsMove]);
  // the JSON panel takes the parts panel's place, so the lists step aside for it
  const besideParts = trayOpen || jsonOpen;
  const toggleBrief = useCallback(() => {
    onCloseTray();
    setJsonOpen(false);
    setBriefOpen((open) => !open);
  }, [onCloseTray]);
  const showJson = useCallback(() => {
    onCloseTray();
    setBriefOpen(false);
    setJsonOpen(true);
  }, [onCloseTray]);

  // a list off the table: minimised where panels move, hidden from the rail where they stay put
  const listHidden = (id: ListId) => (panelsMove ? Boolean(panelState(id).minimised) : Boolean(railHidden[id]));
  const toggleList = (id: ListId) => {
    if (panelsMove) toggleListPanel(id);
    else setRailHidden((hidden) => ({ ...hidden, [id]: !hidden[id] }));
  };
  // an empty slot that starts the first one shows its list when that arrives
  const showList = (id: ListId) => {
    if (panelsMove) setPanelView(id, "restored");
    else setRailHidden((hidden) => ({ ...hidden, [id]: false }));
  };

  // adding is live while the parts panel is open or a beam, frame or cable is being drawn: the + stops it
  const adding = trayOpen || Boolean(placingType) || beamMode || drawingFrame || Boolean(connectDraft);
  const stopAdding = () => {
    if (beamMode) props.onCancelBeam();
    else if (drawingFrame) props.onCancelFrame();
    else if (connectDraft) props.onCancelConnect();
    else if (trayOpen || placingType) props.onCloseTray();
    else return false;
    return true;
  };
  const twoParts = components.length >= 2;

  let inspector = null;
  if (beamMode) {
    inspector = (
      <BeamDraftInspector
        draft={props.beamDraft}
        color={props.beamColor}
        components={components}
        onColorChange={props.onBeamColorChange}
        onFinish={props.onFinishBeam}
        onUndoStep={props.onUndoBeamStep}
        onCancel={props.onCancelBeam}
      />
    );
  } else if (connectDraft) {
    inspector = (
      <ConnectionDraftInspector
        kind={connectDraft.kind}
        from={connectDraft.from}
        components={components}
        onKindChange={props.onConnectKindChange}
        onCancel={props.onCancelConnect}
      />
    );
  } else if (selected.length > 1) {
    inspector = (
      <GroupInspector
        selected={selected}
        allComponents={components}
        onRotate={props.onRotateSelected}
        onDuplicate={props.onDuplicateSelected}
        onDelete={props.onDeleteSelected}
        selectMore={props.selectMore}
        onToggleSelectMore={props.onToggleSelectMore}
        onSetHeight={props.onSetSelectedHeight}
        onSetMountColor={props.onSetSelectedMountColor}
        onSetStageMount={props.onSetStageMount}
        group={selectedGroup({ components, groups: props.groups }, selected.map((component) => component.id))}
        canGroup={!drawingFrame && !placingType}
        onGroup={props.onGroupSelected}
        onUngroup={props.onDeleteGroup}
        onSetGroupColor={props.onSetGroupColor}
        onCheckpoint={props.onCheckpoint}
        groupsMenu={
          <GroupsMenu
            groups={props.groups}
            memberIds={selected.map((component) => component.id)}
            onChange={(groupId, isMember) =>
              props.onSetGroupMembership(groupId, selected.map((component) => component.id), isMember)
            }
          />
        }
      />
    );
  } else if (selected.length === 1) {
    inspector = (
      <ComponentInspector
        component={selected[0]}
        components={components}
        trace={props.trace}
        angleBeam={props.traced ? undefined : derivedAngleBeam(beams, selected[0])}
        traced={props.traced}
        aimStatus={props.aimStatuses?.get(selected[0].id)}
        pickingAim={props.aimPickId === selected[0].id}
        onSetAim={(targetId) => props.onSetAim(selected[0].id, targetId)}
        onPickAim={() => props.onPickAim(selected[0].id)}
        onFlipAim={() => props.onFlipAim(selected[0].id)}
        onSnapAim={() => props.onSnapAim(selected[0].id)}
        onUpdate={props.onUpdateSelected}
        onUpdateOther={props.onUpdateComponent}
        onSelectComponent={props.onSelectComponent}
        onCheckpoint={props.onCheckpoint}
        onRotate={props.onRotateSelected}
        onDuplicate={props.onDuplicateSelected}
        onDelete={props.onDeleteSelected}
        selectMore={props.selectMore}
        onToggleSelectMore={props.onToggleSelectMore}
        groupsField={
          <GroupsMenu
            groups={props.groups}
            memberIds={[selected[0].id]}
            onChange={(groupId, isMember) => props.onSetGroupMembership(groupId, [selected[0].id], isMember)}
          />
        }
      />
    );
  } else if (selectedBeam) {
    const pinned = Boolean(props.trace && traceRoutes(props.trace, beams).some((route) => route.beam?.id === selectedBeam.id));
    inspector = (
      <BeamInspector
        beam={selectedBeam}
        components={components}
        tracedLengthMm={props.trace ? tracedBeamLengthMm(props.trace, selectedBeam) : undefined}
        pinned={pinned}
        onUpdate={(patch, record) => props.onUpdateBeam(selectedBeam.id, patch, record)}
        onCheckpoint={props.onCheckpoint}
        onDelete={() => pinned ? props.onUnpinRoute(selectedBeam.id) : props.onDeleteBeam(selectedBeam.id)}
        addingStops={props.addingStops}
        onToggleAddStops={props.onToggleAddStops}
      />
    );
  } else if (props.selectedFrame) {
    const frame = props.selectedFrame;
    inspector = (
      <FrameInspector
        frame={frame}
        onUpdate={(patch, record) => props.onUpdateFrame(frame.id, patch, record)}
        onCheckpoint={props.onCheckpoint}
        onDelete={() => props.onDeleteFrame(frame.id)}
        focusLabel={props.focusFrameLabel}
        onLabelFocused={props.onFrameLabelFocused}
        groupsField={
          <GroupsMenu
            groups={props.groups}
            memberIds={[frame.id]}
            onChange={(groupId, isMember) => props.onSetGroupMembership(groupId, [frame.id], isMember)}
          />
        }
      />
    );
  } else if (props.selectedConnection) {
    const connection = props.selectedConnection;
    inspector = (
      <ConnectionInspector
        connection={connection}
        components={components}
        onUpdate={(patch) => props.onUpdateConnection(connection.id, patch)}
        onDelete={() => props.onDeleteConnection(connection.id)}
      />
    );
  }
  // Remount (and replay the entrance) when the inspected thing changes.
  // A group keeps one inspector as parts join or leave it.
  const inspectorKey = beamMode
    ? "beam-draft"
    : connectDraft
      ? "connect-draft"
      : selected.length > 1
        ? "group"
        : (selected[0]?.id ?? selectedBeam?.id ?? props.selectedFrame?.id ?? props.selectedConnection?.id);
  // the inspector's close button cancels a draft, or else deselects
  const cancelDraft = beamMode
    ? { label: "Cancel beam", run: props.onCancelBeam }
    : connectDraft
      ? { label: "Cancel connection", run: props.onCancelConnect }
      : null;
  // On a phone the inspector is a sheet over the lower table, and on any touch
  // screen it can fold. A selection opens it folded to its head (name,
  // duplicate, delete, close), so the part stays in view and can be dragged;
  // the author unfolds it for the fields. The CSS applies the fold to phone
  // widths and to coarse pointers; a mouse never folds it.
  // It folds again for each new selection and whenever a drag starts. A draft
  // stays unfolded: its head alone has no way to finish it.
  const [unfoldedKey, setUnfoldedKey] = useState<string | null>(null);
  if (props.dragging && unfoldedKey !== null) setUnfoldedKey(null);
  const sheetFolds = !cancelDraft;
  const sheetUnfolded = !sheetFolds || (inspectorKey !== undefined && unfoldedKey === inspectorKey);

  const aboutPanels = (
    <>
      {briefOpen && !trayOpen ? (
        <BriefPanel onCopy={props.onCopyBrief} onDownload={props.onDownloadBrief} onClose={closeBrief} />
      ) : null}
      {jsonOpen && !trayOpen ? (
        <JsonPanel
          scene={props.scene}
          emptyClicks={props.emptyClicks}
          onApply={props.onApplyScene}
          onClose={closeJson}
          onSave={props.onSave}
          onImport={props.onImport}
        />
      ) : null}
    </>
  );

  const addItems: CornerFanItem[] = [
    {
      id: "part",
      label: "Part",
      hint: "Open the parts panel",
      icon: "add",
      run: () => {
        setBriefOpen(false);
        setJsonOpen(false);
        props.onToggleTray();
      },
    },
    {
      id: "beam",
      label: "Beam",
      hint: twoParts ? "Draw a beam through parts" : "A beam needs two parts",
      icon: "beam",
      run: props.onStartBeam,
      disabled: !twoParts,
    },
    { id: "frame", label: "Frame", hint: "Draw a frame round an area", icon: "frame", run: props.onStartFrame },
    {
      id: "cable",
      label: "Cable",
      hint: twoParts ? "Connect two parts with a fibre or cable" : "A cable needs two parts",
      icon: "connect",
      run: props.onStartConnect,
      disabled: !twoParts,
    },
  ];
  const helpItems: CornerFanItem[] = [
    {
      id: "guide",
      label: "Guide",
      hint: "Tag every control",
      icon: "info",
      // one size of the guide at a time: the coach marks would tag through the sheet
      run: () => {
        setSheetOpen(false);
        setCoachOpen(true);
      },
    },
    { id: "keys", label: "Keys", hint: "The cheat sheet", icon: "more", on: sheetOpen, run: () => setSheetOpen((open) => !open) },
    { id: "brief", label: "AI brief", hint: "A brief for an AI assistant", icon: "copy", on: briefOpen, run: toggleBrief },
  ];
  const cameraItems: CornerFanItem[] = [
    { id: "fit", label: "Fit", hint: "Fit the setup in view", icon: "fit", run: props.onFit },
    { id: "top", label: "Top", hint: "Top view", icon: "top", on: view === "top", run: () => props.onViewChange("top") },
    { id: "iso", label: "Iso", hint: "Isometric view", icon: "iso", on: view === "iso", run: () => props.onViewChange("iso") },
  ];

  const spotlight = searching
    ? spotlightEntries({
        components,
        beams,
        frames: props.frames,
        groups: props.groups,
        show: {
          grid: props.showGrid,
          labels: props.showLabels,
          posts: props.showPosts,
          monitors: props.showMonitors,
          distances: props.showDistances,
          shadows: props.lighting.shadows,
          "light-graphics": props.quality === "light",
        },
        canUndo: props.canUndo,
        canRedo: props.canRedo,
        traced: props.traced,
      })
    : [];
  const runSpotlight = (entry: SpotlightEntry) => {
    setSearching(false);
    const go = entry.go;
    switch (go.kind) {
      case "select-part": return props.onSelectComponent(go.id);
      case "place": return props.onPickType(go.type, go.symbol);
      case "select-beam": return props.onSelectBeam(go.id);
      case "select-frame": return props.onSelectFrame(go.id);
      case "select-group": return props.onSelectGroup(go.id);
      case "show":
        switch (go.toggle) {
          case "grid": return props.onToggleGrid();
          case "labels": return props.onToggleLabels();
          case "posts": return props.onTogglePosts();
          case "monitors": return props.onToggleMonitors();
          case "distances": return props.onToggleDistances();
          case "shadows": return props.onLightingChange({ shadows: !props.lighting.shadows });
          case "light-graphics": return props.onToggleQuality();
        }
        return;
      case "command":
        switch (go.command) {
          case "parts-panel":
            setBriefOpen(false);
            setJsonOpen(false);
            if (!trayOpen) props.onToggleTray();
            return;
          case "draw-beam": return props.onStartBeam();
          case "draw-frame": return props.onStartFrame();
          case "connect": return props.onStartConnect();
          case "group": return props.onStartGroupMode();
          case "fit": return props.onFit();
          case "top": return props.onViewChange("top");
          case "iso": return props.onViewChange("iso");
          case "undo": return props.onUndo();
          case "redo": return props.onRedo();
          case "json": return showJson();
          case "png": return props.onExportPng();
          case "share": return props.onCopyLink();
          case "download": return props.onSave();
          case "example": return props.onResetExample();
          case "clear": return props.onClear();
          case "home": return router.push("/");
          case "guide":
            setSheetOpen(false);
            setCoachOpen(true);
            return;
          case "keys": return setSheetOpen(true);
          case "brief": return briefOpen ? undefined : toggleBrief();
          case "day-night": return props.onToggleMode();
          case "traced": return props.onToggleTraced();
          case "reset-panels": return props.onResetPanels();
        }
    }
  };

  const picked = selected.length;
  const railSlots: RailSlot[] = [
    {
      id: "beams",
      title: props.trace ? "Light" : "Beams",
      icon: "beams",
      count: props.trace ? traceRoutes(props.trace, beams).length : beams.length,
      shown: !listHidden("beams"),
      live: beamMode,
      canCreate: twoParts,
      onToggle: () => toggleList("beams"),
      create: {
        start: twoParts ? "Draw a beam" : "Draw a beam (needs two parts)",
        stop: "Stop drawing the beam",
        run: () => {
          showList("beams");
          props.onStartBeam();
        },
        cancel: props.onCancelBeam,
      },
    },
    {
      id: "frames",
      title: "Frames",
      icon: "frame",
      count: props.frames.length,
      shown: !listHidden("frames"),
      live: drawingFrame,
      canCreate: true,
      onToggle: () => toggleList("frames"),
      create: {
        start: "Draw a frame",
        stop: "Stop drawing the frame",
        run: () => {
          showList("frames");
          props.onStartFrame();
        },
        cancel: props.onCancelFrame,
      },
    },
    {
      id: "groups",
      title: "Groups",
      icon: "groups",
      count: props.groups.length,
      shown: !listHidden("groups"),
      live: groupMode,
      canCreate: twoParts,
      onToggle: () => toggleList("groups"),
      create: {
        start: twoParts ? "Group parts" : "Group parts (needs two parts)",
        stop: groupSlotLabel(picked),
        run: () => {
          showList("groups");
          props.onStartGroupMode();
        },
        cancel: props.onFinishGroupMode,
      },
    },
  ];
  // a list hidden from the rail leaves the page; a minimised one stays, hidden, so it keeps its place
  const listOn = (id: ListId, count: number) => count > 0 && (panelsMove || !railHidden[id]);
  const anyList =
    listOn("beams", beams.length + Number(props.trace !== null)) || listOn("frames", props.frames.length) || listOn("groups", props.groups.length);

  return (
    <>
      {/* top left: the QUOP mark is the file menu, the + beside it adds, then undo and redo; both menus drop down, as at the top right, so they never cover undo */}
      <div className="builderHud__topLeft">
        <div className="builderIsland builderHud__file">
          <FileFan
            onShowJson={showJson}
            onExportPng={props.onExportPng}
            onResetExample={props.onResetExample}
            onClear={props.onClear}
          />
        </div>
        <div className="builderIsland builderHud__add">
          <CornerFan
            corner="tl"
            label={adding ? "Stop adding" : "Add"}
            title={adding ? "Stop adding (Esc)" : "Add"}
            items={addItems}
            active={adding}
            onTrigger={stopAdding}
            guide="add"
          >
            <Icon name="add" />
          </CornerFan>
        </div>
        <div className="builderIsland builderHud__history" role="toolbar" aria-label="Undo, redo" data-guide="undo">
          <IconButton icon="undo" label="Undo (⌘Z)" onClick={props.onUndo} disabled={!props.canUndo} />
          <IconButton icon="redo" label="Redo (⇧⌘Z)" onClick={props.onRedo} disabled={!props.canRedo} />
        </div>
      </div>

      {panelsMove ? null : aboutPanels}

      {/* top right: Share, and help out of the way until it's wanted; both menus run down the edge */}
      <div className="builderHud__topRight">
        <div className="builderIsland">
          <ShareMenu getShareUrl={props.getShareUrl} onCopyLink={props.onCopyLink} onDownload={props.onSave} />
        </div>
        <div className="builderIsland">
          <CornerFan corner="tr" label="Help" items={helpItems} guide="help">
            <Icon name="info" />
          </CornerFan>
        </div>
      </div>
      <SpotlightDialog open={searching} entries={spotlight} onGo={runSpotlight} onClose={() => setSearching(false)} />

      {/* top centre: the search field, and under it Show's strip, or the mode badge in its place */}
      <div className="builderHud__center">
        <SearchField onOpen={() => setSearching(true)} />
        {mode ? (
          <ModeBadge label={mode.label} hints={mode.hints} />
        ) : (
          <ShowMenu
            posts={props.showPosts}
            monitors={props.showMonitors}
            onToggleMonitors={props.onToggleMonitors}
            grid={props.showGrid}
            labels={props.showLabels}
            distances={props.showDistances}
            onTogglePosts={props.onTogglePosts}
            onToggleGrid={props.onToggleGrid}
            onToggleLabels={props.onToggleLabels}
            onToggleDistances={props.onToggleDistances}
            scale={props.labelScale}
            onBegin={props.onCheckpoint}
            onChange={props.onLabelScaleChange}
            lighting={props.lighting}
            onLightingChange={props.onLightingChange}
            lightGraphics={props.quality === "light"}
            onToggleQuality={props.onToggleQuality}
            open={showOpen}
            setOpen={setShowOpen}
          />
        )}

        {sheetOpen ? <CheatSheet id="builder-cheat-sheet" scheme={props.keyScheme} onClose={() => setSheetOpen(false)} /> : null}

      </div>

      {/* Every panel, in one layer under the toolbars. Where panels stay put
          the layer is no box at all, and the brief and JSON panels keep their
          old place in the page, so the stacking is today's. */}
      <div ref={panelLayerRef} className={`${PANEL_LAYER_CLASS}${panelsMove ? " is-on" : ""}`}>
        {panelsMove ? aboutPanels : null}
        {trayOpen ? <PartsPanel placingType={placingType} placingSymbol={props.placingSymbol} onPick={props.onPickType} onDrop={props.onDropPart} onClose={props.onCloseTray} onCancelPlace={props.onCancelPlace} /> : null}

        {inspector ? (
          <aside
            // the key before the spread: after it, the JSX compiles to createElement,
            // whose children React warns about as an unkeyed list

            key={inspectorKey}
            {...inspectorPanel.frame}
            className={`builderIsland builderHud__inspector${sheetUnfolded ? "" : " is-folded"}${inspectorPanel.className}`}
            aria-label="Inspector"
            data-guide="inspector"
          >
            {panelsMove ? <PanelBar title="Inspector" {...inspectorPanel.bar} /> : null}
            {sheetFolds ? (
              <button
                type="button"
                className="builderHud__sheetGrip"
                aria-expanded={sheetUnfolded}
                aria-label={sheetUnfolded ? "Fold the inspector" : "Unfold the inspector"}
                onClick={() => setUnfoldedKey(sheetUnfolded ? null : (inspectorKey ?? null))}
              >
                <Icon name="chevron" size={16} />
              </button>
            ) : null}
            {inspector}
            <button
              type="button"
              className="builderHud__close"
              aria-label={cancelDraft ? cancelDraft.label : "Deselect (Esc)"}
              title={cancelDraft ? `${cancelDraft.label} (Esc)` : "Deselect (Esc)"}
              onClick={cancelDraft ? cancelDraft.run : props.onDeselect}
            >
              <Icon name="close" size={16} />
            </button>
            {inspectorPanel.resize ? <PanelResize {...inspectorPanel.resize} /> : null}
          </aside>
        ) : null}

        {/* the lists stack up from the rail, like windows over a taskbar */}
        {anyList ? (
          <div className={`builderHud__lists${besideParts ? " is-besideParts" : ""}`}>
            {listOn("beams", beams.length + Number(props.trace !== null)) ? (props.trace ? (
              <LightList
                components={components}
                beams={beams}
                trace={props.trace}
                selectedId={selectedBeam?.id ?? null}
                besideParts={besideParts}
                onSelect={props.onSelectBeam}
                onPin={props.onPinRoute}
                onUnpin={props.onUnpinRoute}
                onHover={props.onHoverRoute}
                onSetHidden={props.onSetBeamHidden}
                onSelectComponent={props.onSelectComponent}
              />
            ) : <BeamList
                components={components}
                beams={beams}
                trace={props.trace}
                selectedId={selectedBeam?.id ?? null}
                besideParts={besideParts}
                onSelect={props.onSelectBeam}
                onMove={props.onMoveBeam}
                onSetHidden={props.onSetBeamHidden}
                onDelete={props.onDeleteBeam}
                onSelectComponent={props.onSelectComponent}
              />
            ) : null}
            {listOn("frames", props.frames.length) ? (
              <FrameList
                frames={props.frames}
                selectedId={props.selectedFrame?.id ?? null}
                onSelect={props.onSelectFrame}
                onMove={props.onMoveFrame}
                onSetHidden={props.onSetFrameHidden}
                onDelete={props.onDeleteFrame}
              />
            ) : null}
            {listOn("groups", props.groups.length) ? (
              <GroupList
                groups={props.groups}
                renamingId={props.renamingGroupId}
                onSelect={props.onSelectGroup}
                onHover={props.onHoverGroup}
                onRename={props.onRenameGroup}
                onRenameStart={props.onRenameGroupStart}
                onSetColor={props.onSetGroupColor}
                onCheckpoint={props.onCheckpoint}
                onSetHidden={props.onSetGroupHidden}
                onExport={props.onExportGroup}
                onDelete={props.onDeleteGroup}
              />
            ) : null}
          </div>
        ) : null}
      </div>

      {props.shareChoice ? <ShareChoiceDialog onChoose={props.onShareChoice} /> : null}
      {props.importChoice ? (
        <ImportChoiceDialog names={props.importChoice.names} onChoose={props.onImportChoice} />
      ) : null}

      {/* bottom left: the panel rail, the same three slots every time */}
      <PanelRail slots={railSlots} />

      {/* bottom right: the axes, then the camera at the edge with its menu running up it */}
      <div className="builderHud__viewRow">
        <AxisGizmo />
        <div className="builderIsland builderHud__view">
          <CornerFan
            corner="br"
            label="Camera"
            title={`Camera: ${view === "top" ? "top" : "iso"}`}
            items={cameraItems}
            guide="view"
          >
            <Icon name={view === "top" ? "top" : "iso"} />
          </CornerFan>
        </div>
      </div>
      {coachOpen ? <CoachMarks onClose={closeCoach} onShowCheatSheet={showSheet} /> : null}

      {whatsNewOpen ? <section className="builderWhatsNew" aria-labelledby="builder-whats-new-title">
        <div className="builderWhatsNew__heading">
          <span>New in 1.2.0</span>
          <button type="button" aria-label="Dismiss what’s new" onClick={dismissWhatsNew}>×</button>
        </div>
        <h2 id="builder-whats-new-title">Light follows the table</h2>
        <p>Light now starts at each Laser and follows the Components on the table. Drop a Mirror or Beam cube into a Beam path and it turns automatically to catch the light. Hand-drawn Beams are still there, and older Setups still work.</p>
        <div className="builderWhatsNew__actions">
          <button type="button" onClick={() => { dismissWhatsNew(); if (props.traced) props.onToggleTraced(); }}>Use earlier view</button>
          <button type="button" className="is-primary" onClick={dismissWhatsNew}>Got it</button>
        </div>
      </section> : null}

      <div className={`builderStatusBar${props.traced ? "" : " is-legacy"}`} role="toolbar" aria-label="Tabletop status">
        <div className="builderStatusBar__mode">
          <strong>{mode?.label ?? "Select"}</strong>
          {mode ? <span className="builderStatusBar__hints">{mode.hints.map(([key, action]) => <span key={`${key} ${action}`}><kbd>{key}</kbd> {action}</span>)}</span> : null}
        </div>
        {props.trace ? props.trace.checks.length === 0 ? (
          <span className="builderStatusBar__clear" role="img" aria-label="Light reaches every stop" title="Light reaches every stop">
            <Icon name="check" size={16} />
          </span>
        ) : (
          <div
            className="builderStatusBar__checksWrap"
            onPointerEnter={(event) => { if (event.pointerType === "mouse") setChecksHovered(true); }}
            onPointerLeave={(event) => { if (event.pointerType === "mouse") setChecksHovered(false); }}
          >
            <button
              type="button"
              className="builderStatusBar__checks"
              aria-label={`${props.trace.checks.length} ${props.trace.checks.length === 1 ? "check" : "checks"}`}
              aria-expanded={checksOpen || checksHovered}
              aria-controls="builder-status-checks"
              onClick={() => { setChecksHovered(false); setChecksOpen((open) => !open); }}
            >
              <Icon name="warning" size={16} />
            </button>
            {checksOpen || checksHovered ? <div id="builder-status-checks" className="builderStatusBar__popover" role="dialog" aria-label="Checks">
              <strong>{props.trace.checks.length} {props.trace.checks.length === 1 ? "check" : "checks"}</strong>
              {props.trace.checks.map((check) => <button type="button" key={`${check.kind}-${check.componentId}-${check.routeId ?? ""}`} onClick={() => { props.onSelectComponent(check.componentId); setChecksOpen(false); setChecksHovered(false); }}>
                {check.message}
              </button>)}
            </div> : null}
          </div>
        ) : null}
        {!props.traced ? <span className="builderStatusBar__legacyNote">Legacy view: drawn Beams, not traced</span> : null}
        {props.upgradeMessage ? <span className="builderStatusBar__upgrade" aria-label={props.upgradeMessage} title={props.upgradeMessage}>
          <strong>Upgraded</strong><span className="builderStatusBar__upgradeDetail"> · {props.upgradeMessage.replace(/^This file was upgraded\.\s*/, "")}</span>
        </span> : null}
        <span className="builderStatusBar__message" role="status" aria-live="polite" title={props.status ?? undefined}>{props.status}</span>
        {props.traced ? null : <button type="button" className="builderStatusBar__switch" onClick={() => { setChecksOpen(false); props.onToggleTraced(); }}>
          Switch to traced Beams
        </button>}
        <button
          type="button"
          className="builderIconBtn builderMode"
          aria-label="Day / night"
          title="Day / night"
          data-guide="mode"
          onClick={props.onToggleMode}
        >
          <Icon name="theme" />
        </button>
        <StatusPicker id="builder-keys-menu" name="Keys" value={props.keyScheme} options={KEY_SCHEME_OPTIONS} onChange={props.onKeyScheme} />
        <ThemeMenu />
      </div>
    </>
  );
}
