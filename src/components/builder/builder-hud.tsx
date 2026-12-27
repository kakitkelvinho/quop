"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { Icon, IconButton } from "@/components/builder/builder-icons";
import { CheatSheet, CoachMarks } from "@/components/builder/builder-guide";
import { KEY_SCHEME_OPTIONS } from "@/components/builder/keys-scheme";
import { PhoneHud } from "@/components/builder/phone-hud";
import { TabletHud } from "@/components/builder/tablet-hud";
import PartsPanel from "@/components/builder/builder-parts-panel";
import { selectedGroup } from "@/components/builder/groups";
import { PanelBar, PanelResize } from "@/components/builder/panel-frame";
import { usePanelsMove, usePanel, useRememberedPanels, PANEL_LAYER_CLASS } from "@/components/builder/use-panel-drag";
import { useKeyHints } from "@/components/builder/use-key-hints";
import { useWholeRowsSheet } from "@/components/builder/use-whole-rows-sheet";
import { keepPanelsInside, panelState, setPanelView } from "@/components/builder/panel-store";
import { type CornerFanItem, CornerFan } from "@/components/builder/corner-fan";
import { FileFan } from "@/components/builder/file-fan";
import { ShareMenu } from "@/components/builder/share-menu";
import { AxisGizmo } from "@/components/builder/axis-gizmo";
import { type RailSlot, PanelRail } from "@/components/builder/panel-rail";
import { toggleListPanel } from "@/components/builder/rail-slots";
import { groupSlotLabel } from "@/components/builder/group-mode";
import { spotlightEntries, type Entry as SpotlightEntry } from "@/components/builder/spotlight";
import { SpotlightDialog } from "@/components/builder/spotlight-dialog";
import { isTypingTarget } from "@/components/builder/typing-target";
import { BeamDraftInspector, BranchInspector, BeamInspector } from "@/components/builder/beam-inspector";
import { ComponentInspector } from "@/components/builder/component-inspector";
import { ConnectionDraftInspector, ConnectionInspector } from "@/components/builder/connection-inspector";
import { FrameInspector } from "@/components/builder/frame-inspector";
import { GroupInspector, GroupsMenu } from "@/components/builder/group-inspector";
import { StatusPicker, ThemeMenu } from "@/components/builder/status-pickers";
import { DEFAULT_BEAM_SIZE } from "@/components/builder/beam-drawing";
import { tracedBeamLengthMm } from "@/components/builder/trace-scene";
import { traceRoutes } from "@/components/builder/trace-routes";
import { componentById, laserLightColor, LASER_LIGHT_COLORS } from "@/components/builder/types";
import type { BuilderHudProps } from "@/components/builder/builder-hud-props";
import { ModeBadge, modeHints } from "@/components/builder/mode-badge";
import { BriefPanel, ImportChoiceDialog, ShareChoiceDialog } from "@/components/builder/hud-dialogs";
import { JsonPanel } from "@/components/builder/json-panel";
import { SearchField } from "@/components/builder/search-field";
import { ShowMenu } from "@/components/builder/show-menu";
import { FrameList, GroupList, LaserLightList, LightList } from "@/components/builder/hud-lists";

const WHATS_NEW_KEY = "quop:builder:whats-new:1.3.0";

function readWhatsNew(): boolean {
  if (typeof window === "undefined") return false;
  try { return window.localStorage.getItem(WHATS_NEW_KEY) !== "dismissed"; }
  catch { return true; }
}

/** The lists the panel rail holds. */
type ListId = "beams" | "frames" | "groups";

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
    layout,
  } = props;
  const keyHints = useKeyHints();
  const mode = modeHints(props, keyHints);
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
        aimStatus={props.aimStatuses.get(selected[0].id)}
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
  } else if (props.selectedBranch) {
    const branch = props.selectedBranch;
    const laser = componentById(components, branch.laserId);
    inspector = (
      <BranchInspector
        route={branch}
        components={components}
        laserColor={laser ? laserLightColor(laser) : LASER_LIGHT_COLORS[0]}
        onOverride={(patch, record) => props.onBranchOverride(branch, patch, record)}
        onCheckpoint={props.onCheckpoint}
        onReset={() => props.onBranchReset(branch)}
      />
    );
  } else if (selectedBeam) {
    const pinned = traceRoutes(props.trace, beams).some((route) => route.beam?.id === selectedBeam.id);
    inspector = (
      <BeamInspector
        beam={selectedBeam}
        components={components}
        tracedLengthMm={tracedBeamLengthMm(props.trace, selectedBeam)}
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
        : (selected[0]?.id ?? (props.selectedBranch ? `branch:${props.selectedBranch.id}` : undefined) ?? selectedBeam?.id ?? props.selectedFrame?.id ?? props.selectedConnection?.id);
  // the inspector's close button cancels a draft, or else deselects
  const cancelDraft = beamMode
    ? { label: "Cancel beam", run: props.onCancelBeam }
    : connectDraft
      ? { label: "Cancel connection", run: props.onCancelConnect }
      : null;
  // In a window as narrow as a phone the inspector is a sheet over the lower
  // table, and it can fold. A selection opens it folded to its head (name,
  // duplicate, delete, close), so the part stays in view and can be dragged;
  // the author unfolds it for the fields. The CSS applies the fold to those
  // widths alone.
  // It folds again for each new selection and whenever a drag starts. A draft
  // stays unfolded: its head alone has no way to finish it.
  const [unfoldedKey, setUnfoldedKey] = useState<string | null>(null);
  if (props.dragging && unfoldedKey !== null) setUnfoldedKey(null);
  const sheetFolds = !cancelDraft;
  const sheetUnfolded = !sheetFolds || (inspectorKey !== undefined && unfoldedKey === inspectorKey);
  useWholeRowsSheet(panelLayerRef, Boolean(inspector) && sheetFolds && sheetUnfolded && layout === "computer", inspectorKey);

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
    ...(keyHints
      ? [{ id: "keys", label: "Keys", hint: "The cheat sheet", icon: "more", on: sheetOpen, run: () => setSheetOpen((open) => !open) } as const]
      : []),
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
        keyHints,
        layout,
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
            // the phone's bar holds the selected part or the shelf, not both
            if (layout === "phone") props.onDeselect();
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
          case "reset-panels": return props.onResetPanels();
        }
    }
  };

  const picked = selected.length;
  const railSlots: RailSlot[] = [
    {
      id: "beams",
      title: "Light",
      icon: "beams",
      count: traceRoutes(props.trace, beams).length,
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
    listOn("beams", beams.length + 1) || listOn("frames", props.frames.length) || listOn("groups", props.groups.length);

  const lightList = props.beamsV2 ? (
    <LaserLightList
      components={components}
      beams={beams}
      trace={props.trace}
      selectedBeamId={selectedBeam?.id ?? null}
      besideParts={besideParts}
      onToggleLaser={props.onToggleLaser}
      onSelectComponent={props.onSelectComponent}
      onSelectBeam={props.onSelectBeam}
      onHoverLaser={props.onHoverLaser}
      onSetHidden={props.onSetBeamHidden}
      onDeleteBeam={props.onDeleteBeam}
    />
  ) : (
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
  );
  const frameList = props.frames.length ? (
    <FrameList
      frames={props.frames}
      selectedId={props.selectedFrame?.id ?? null}
      onSelect={props.onSelectFrame}
      onMove={props.onMoveFrame}
      onSetHidden={props.onSetFrameHidden}
      onDelete={props.onDeleteFrame}
    />
  ) : null;
  const groupList = props.groups.length ? (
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
  ) : null;

  const searchDialog = <SpotlightDialog open={searching} entries={spotlight} onGo={runSpotlight} onClose={() => setSearching(false)} />;
  const choiceDialogs = (
    <>
      {props.shareChoice ? <ShareChoiceDialog onChoose={props.onShareChoice} /> : null}
      {props.importChoice ? (
        <ImportChoiceDialog names={props.importChoice.names} onChoose={props.onImportChoice} />
      ) : null}
    </>
  );
  const cheatSheet = sheetOpen ? <CheatSheet id="builder-cheat-sheet" scheme={props.keyScheme} onClose={() => setSheetOpen(false)} /> : null;
  const coachMarks = coachOpen ? <CoachMarks layout={layout} onClose={closeCoach} onShowCheatSheet={showSheet} /> : null;
  const whatsNew = whatsNewOpen ? (
    <section className="builderWhatsNew" aria-labelledby="builder-whats-new-title">
      <div className="builderWhatsNew__heading">
        <span>New in 1.3.0</span>
        <button type="button" aria-label="Dismiss what’s new" onClick={dismissWhatsNew}>×</button>
      </div>
      <h2 id="builder-whats-new-title">See the beam on a Monitor</h2>
      <p>Drop a Monitor on the light to see its spot, waist, power and path length. {keyHints ? "Press ⌘K" : "Tap QUOP, then Search,"} to search parts and commands. The Tabletop now works on a phone, and traced light is its only view.</p>
      <div className="builderWhatsNew__actions">
        <button type="button" className="is-primary" onClick={dismissWhatsNew}>Got it</button>
      </div>
    </section>
  ) : null;

  if (layout !== "computer") {
    const touch = {
      ...props,
      inspector,
      inspectorKey,
      drafting: cancelDraft !== null,
      lightList,
      frameList,
      groupList,
      onSearch: () => setSearching(true),
      onShowJson: showJson,
      onShowBrief: () => {
        if (!briefOpen) toggleBrief();
      },
      onShowGuide: () => setCoachOpen(true),
      onShowKeys: keyHints && layout === "tablet" ? () => setSheetOpen(true) : null,
    };
    return (
      <>
        {layout === "phone" ? <PhoneHud {...touch} covered={whatsNewOpen || briefOpen || jsonOpen} /> : <TabletHud {...touch} />}
        {aboutPanels}
        {cheatSheet ? <div className="builderHud__center">{cheatSheet}</div> : null}
        {searchDialog}
        {choiceDialogs}
        {coachMarks}
        {whatsNew}
      </>
    );
  }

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
      {searchDialog}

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
            beamSize={props.beamsV2 ? { value: props.beamSize, onChange: props.onBeamSizeChange } : undefined}
            open={showOpen}
            setOpen={setShowOpen}
          />
        )}

        {cheatSheet}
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
            {listOn("beams", beams.length + 1) ? lightList : null}
            {listOn("frames", props.frames.length) ? frameList : null}
            {listOn("groups", props.groups.length) ? groupList : null}
          </div>
        ) : null}
      </div>

      {choiceDialogs}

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
      {coachMarks}

      {whatsNew}

      <div className="builderStatusBar" role="toolbar" aria-label="Tabletop status">
        <div className="builderStatusBar__mode">
          <strong>{mode?.label ?? "Select"}</strong>
          {mode ? <span className="builderStatusBar__hints">{mode.hints.map(([key, action]) => <span key={`${key} ${action}`}><kbd>{key}</kbd> {action}</span>)}</span> : null}
        </div>
        {props.trace.checks.length === 0 ? (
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
        )}
        {props.beamsV2 && props.beamSize !== DEFAULT_BEAM_SIZE ? <span className="builderStatusBar__beamSize" title="Traced light is drawn this many times its real size">beams ×{props.beamSize}</span> : null}
        {props.upgradeMessage ? <span className="builderStatusBar__upgrade" aria-label={props.upgradeMessage} title={props.upgradeMessage}>
          <strong>Upgraded</strong><span className="builderStatusBar__upgradeDetail"> · {props.upgradeMessage.replace(/^This file was upgraded\.\s*/, "")}</span>
        </span> : null}
        <span className="builderStatusBar__message" role="status" aria-live="polite" title={props.status ?? undefined}>{props.status}</span>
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
        {keyHints ? <StatusPicker id="builder-keys-menu" name="Keys" value={props.keyScheme} options={KEY_SCHEME_OPTIONS} onChange={props.onKeyScheme} /> : null}
        <ThemeMenu />
      </div>
    </>
  );
}
