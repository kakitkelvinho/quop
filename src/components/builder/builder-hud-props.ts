// What the scene hands the HUD.

import type { CameraView } from "@/components/builder/canvas-camera";
import type { ControlsLayout } from "@/components/builder/use-controls-layout";
import type { KeyScheme } from "@/components/builder/keys-scheme";
import type { GroupShow } from "@/components/builder/groups";
import type { Lighting } from "@/components/builder/scene-theme";
import type { GraphicsQuality } from "@/components/builder/graphics-quality";
import type { TraceResult } from "@/components/builder/trace-scene";
import type { LightRoute } from "@/components/builder/trace-routes";
import type { AimStatus } from "@/components/builder/aim-settling";
import type {
  ConnectionKind, BuilderComponent, Beam, Frame, Connection, ComponentType, BlockSymbol, Group,
  BuilderSceneData,
} from "@/components/builder/types";

/** Connect mode: the kind being drawn, and the part clicked first once there is one. */
export type ConnectDraft = { kind: ConnectionKind; from: string | null };

export type BuilderHudProps = {
  layout: ControlsLayout;
  /** how much of the screen's right side and foot a touch screen's controls cover now, px */
  onCover: (cover: { rightPx: number; bottomPx: number }) => void;
  /** a part added by a tap that still waits for Place or Cancel */
  pendingPlace: { onPlace: () => void; onCancel: () => void } | null;
  /** a tile was pulled off the phone's shelf or the tablet's tray: the part follows the finger until onDropPart */
  onPullPart: (type: ComponentType, symbol?: BlockSymbol) => void;
  onNudgeSelected: (dxMm: number, dzMm: number) => void;
  components: BuilderComponent[];
  beams: Beam[];
  trace: TraceResult;
  frames: Frame[];
  /** the selected parts, in the order they were picked */
  selected: BuilderComponent[];
  selectedBeam: Beam | null;
  /** set only under Beam drawing v2, where a click on light selects its branch */
  selectedBranch: LightRoute | null;
  onBranchOverride: (route: LightRoute, patch: Partial<Omit<Beam, "id">>, record?: boolean) => void;
  onBranchReset: (route: LightRoute) => void;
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
  aimStatuses: Map<string, AimStatus>;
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
  /** a laser's row in the v2 Light panel is under the pointer or focused */
  onHoverLaser: (id: string | null) => void;
  onToggleLaser: (id: string) => void;
  onToggleAddStops: () => void;
  onUpdateBeam: (id: string, patch: Partial<Omit<Beam, "id">>, record?: boolean) => void;
  /** snapshot the scene before a run of unrecorded edits (a slider drag) */
  onCheckpoint: () => void;
  onDeleteBeam: (id: string) => void;
  onSetBeamHidden: (id: string, hidden: boolean) => void;
  onStartFrame: () => void;
  onCancelFrame: () => void;
  onFinishFrame: () => void;
  /** takes the frame's last corner back */
  onUndoFrameCorner: () => void;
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
  /** Beam drawing v2 (#463) is on: Show offers Beam size, and the bar names one off the default */
  beamsV2: boolean;
  beamSize: number;
  /** unrecorded, like onLabelScaleChange */
  onBeamSizeChange: (size: number) => void;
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
