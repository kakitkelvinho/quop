"use client";

import { DEFAULT_BEAM_SIZE } from "@/components/builder/beam-drawing";
import type { ThreeEvent } from "@react-three/fiber";
import { connectionRouteOffset } from "@/components/builder/connection-geometry";
import { useState, useMemo, useCallback, useRef, useEffect, type CSSProperties } from "react";
import { flushSync } from "react-dom";
import BuilderCanvas, { type CanvasApi } from "@/components/builder/builder-canvas";
import { type CameraView, type Insets, tablePoint } from "@/components/builder/canvas-camera";
import { CLICK_SLOP_PX, TAP_SLOP_PX } from "@/components/builder/canvas-table";
import { MOUSE_REACH_PX, reachFromBeamPx, reachPx, TOUCH_REACH_PX } from "@/components/builder/part-reach";
import BuilderHud from "@/components/builder/builder-hud";
import {
  type DrawingStep, finishDrawing, clickDrawing, dragRectangle, type DrawingPreview, previewDrawing,
} from "@/components/builder/frame-drawing";
import { useScenePalette, withTargetLook, type Lighting, DEFAULT_LIGHTING } from "@/components/builder/scene-theme";
import { type GraphicsQuality, readStoredQuality, storeQuality } from "@/components/builder/graphics-quality";
import { setupBrief, SETUP_BRIEF_FILENAME } from "@/components/builder/setup-brief";
import { BoxSelect } from "@/components/builder/box-select";
import { DragReadoutBadge } from "@/components/builder/drag-readout-badge";
import type { DragReadout } from "@/components/builder/drag-readout";
import { clearSpot } from "@/components/builder/clear-spot";
import { FINGER_LIFT_PX } from "@/components/builder/finger-lift";
import { useControlsLayout } from "@/components/builder/use-controls-layout";
import type { ScreenBox } from "@/components/builder/use-box-select";
import { visibility, groupSubset, leftOutNotice, type GroupShow } from "@/components/builder/groups";
import { type OnExisting, mergeSetup, existingGroups } from "@/components/builder/merge-setup";
import { SCENE_TEXT_MAX_BYTES, checkSceneText } from "@/components/builder/scene-text";
import { useBuilderScene } from "@/components/builder/use-builder-scene";
import { copySelection, pasteSetup } from "@/components/builder/clipboard-setup";
import { createMatcher, VIM_BINDINGS, type Direction, type Action } from "@/components/builder/keymap";
import { type KeyScheme, readKeyScheme, storeKeyScheme } from "@/components/builder/keys-scheme";
import { traceScene } from "@/components/builder/trace-scene";
import { effectiveBeams } from "@/components/builder/beam-branches";
import { selectedBranch, traceRoutes, type LightRoute, branchSelectionId } from "@/components/builder/trace-routes";
import { settleAims, canAim } from "@/components/builder/aim-settling";
import { upgradeNotice, upgradeNoticeText } from "@/components/builder/setup-upgrade";
import { resetPanels } from "@/components/builder/panel-store";
import { finishGroupMode } from "@/components/builder/group-mode";
import { turnCentre, posesOf } from "@/components/builder/group-edits";
import type { RotationHandleSpec } from "@/components/builder/rotation-handle";
import { dragGrip, type FrameGrip } from "@/components/builder/frame-reshape";
import { useFrameDrawing } from "@/components/builder/use-frame-drawing";
import { setMode, getMode } from "@/components/mode-toggle";
import { type BeamPick, pickBeam } from "@/components/builder/beam-pick";
import {
  BEAM_COLORS, type Vec3, type Corner, componentById, type BuilderComponent, bodyCentre, componentRadius,
  type ComponentType, type BlockSymbol, findHost, snapToGrid, GRID_SIZE_MM, componentDisplayName,
  CONNECTION_KINDS, appendStop, delaySetting, delayRailOffset, clampToTable, FINE_ROTATION_STEP_DEG,
  ROTATION_STEP_DEG, handleSweep, FINE_GRID_MM, beamLineSnap, frameDisplayName, moveFrameTo, beamDisplayName,
  type BuilderSceneData, translateCorners, type Beam, lightColorOf, FRAME_COLORS,
} from "@/components/builder/types";
import { arrive, useShareLinks } from "@/components/builder/use-share-links";
import { useSceneKeys } from "@/components/builder/use-scene-keys";
import {
  angleAbout, clampXZ, type DragState, type EditMode, FIRST_CORNER_PX, FIRST_CORNER_TOUCH_PX, picksParts, type FrameDragState,
  type FrameReshapeState, IDLE, NEW_DRAWING, positionsOf, type SlideState, type TurnState,
} from "@/components/builder/scene-edit-state";
import {
  downloadSetup, exportViewPng, groupFileName, groupName, setupFileName,
} from "@/components/builder/setup-export";
import { TABLET_SIZES } from "@/components/builder/tablet-sizes";
import { settleLabels } from "@/components/builder/tabletop-labels";

/** Where each touch layout's fitted view sits: clear of the top buttons, and of the phone's bar (touch.css). */
const TOUCH_FIT_INSETS: Record<"phone" | "tablet", Insets> = {
  phone: { topPx: 62, rightPx: 24, bottomPx: 64, leftPx: 24 },
  tablet: { topPx: 62, rightPx: 24, bottomPx: 24, leftPx: 24 },
};

export default function BuilderScene() {
  // the page renders only on the client, so the address can be read up front
  const [arrival] = useState(arrive);
  const api = useBuilderScene(arrival.open);
  // Keep the earlier view reachable while Beam drawing v2 (#463) rolls out.
  const [beamsV2] = useState(() => new URLSearchParams(window.location.search).get("beams") !== "1");
  const targetLook = beamsV2;
  const themePalette = useScenePalette();
  const palette = useMemo(() => targetLook ? withTargetLook(themePalette) : themePalette, [targetLook, themePalette]);
  const { scene } = api;
  const [openingScene] = useState(scene);
  const [upgradeMessage, setUpgradeMessage] = useState(() => upgradeNotice(openingScene));
  const trace = useMemo(() => traceScene(scene), [scene]);
  const upgradedDrawnCount = upgradeMessage ? scene.beams.length - trace.matchedDrawnBeamIds.length - (trace.darkBeamIds?.length ?? 0) : 0;
  const upgradeStatus = upgradedDrawnCount > 0 ? upgradeNoticeText(upgradedDrawnCount) : null;
  const aimStatuses = useMemo(() => settleAims(scene).statuses, [scene]);

  // component ids in the order they were picked; the last is the primary
  const [selection, setSelection] = useState<string[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoveredRouteId, setHoveredRouteId] = useState<string | null>(null);
  const [hoveredLaserRowId, setHoveredLaserRowId] = useState<string | null>(null);
  // the Groups box: the row under the pointer, outlined on the table, and the one being renamed
  const [hoveredGroupId, setHoveredGroupId] = useState<string | null>(null);
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null);
  const [selectedBeamId, setSelectedBeamId] = useState<string | null>(null);
  const [selectedConnectionId, setSelectedConnectionId] = useState<string | null>(null);
  // a frame is selected on its own, never along with parts
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  // counts plain clicks on empty table, so the HUD can close what they should dismiss
  const [emptyClicks, setEmptyClicks] = useState(0);
  const [editMode, setEditMode] = useState<EditMode>(IDLE);
  const enterMode = useCallback((mode: EditMode) => setEditMode(mode), []);
  const endMode = useCallback(() => setEditMode(IDLE), []);
  // Keep the HUD and canvas interfaces stable while the controller owns one tool.
  const placingType = editMode.kind === "place" ? editMode.type : null;
  const placingSymbol = editMode.kind === "place" ? editMode.symbol : null;
  const beamMode = editMode.kind === "beam";
  const beamDraft = useMemo(() => editMode.kind === "beam" ? editMode.stops : [], [editMode]);
  const beamColor = editMode.kind === "beam" ? editMode.color : BEAM_COLORS[0];
  const connectDraft = editMode.kind === "connection" ? editMode.draft : null;
  const drawing = editMode.kind === "frame" ? editMode.drawing : null;
  // the frame just drawn, whose label field takes focus as it opens
  const [labelFocusId, setLabelFocusId] = useState<string | null>(null);
  const [showLabels, setShowLabels] = useState(true);
  const [showDistances, setShowDistances] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [showPosts, setShowPosts] = useState(true);
  const [showMonitors, setShowMonitors] = useState(true);
  const [lighting, setLighting] = useState<Lighting>(DEFAULT_LIGHTING);
  const [quality, setQuality] = useState<GraphicsQuality>("full");
  // whether a slow view may still step down to Light by itself: once a session,
  // and never over a choice made on the toggle, this visit or an earlier one
  const [autoQuality, setAutoQuality] = useState(true);
  const [view, setView] = useState<CameraView>("iso");
  const [fitToken, setFitToken] = useState(0);
  const [dragging, setDragging] = useState(false);
  /** the part just picked on a touch screen, which Place keeps and Cancel removes (#485) */
  const layout = useControlsLayout();
  const [cover, setCover] = useState({ rightPx: 0, bottomPx: 0 });
  const touchInsets = useMemo(() => {
    if (layout === "computer") return null;
    const fit = TOUCH_FIT_INSETS[layout];
    return { fit, cover: { ...cover, topPx: fit.topPx, leftPx: 0 } };
  }, [layout, cover]);
  const [pendingPlaceId, setPendingPlaceId] = useState<string | null>(null);
  // the straight line a dragged part is locked onto, while it is
  const [snapGuide, setSnapGuide] = useState<[Vec3, Vec3] | null>(null);
  // the badge above a finger dragging a part (#482); touch only
  const [dragReadout, setDragReadout] = useState<DragReadout | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [trayOpen, setTrayOpen] = useState(false);

  const connectionDragRef = useRef<{ id: string; grab: Corner; origin: Corner; started: boolean } | null>(null);
  const dragRef = useRef<DragState | null>(null);
  // a finger on a part or cable that isn't selected: a tap selects it, a swipe pans the view
  const tapRef = useRef<{ pressX: number; pressY: number; select: () => void } | null>(null);
  const turnRef = useRef<TurnState | null>(null);
  // the turn in flight, for drawing: its centre and how far it has gone
  const [turning, setTurning] = useState<{ centre: [number, number]; turned: number } | null>(null);
  const slideRef = useRef<SlideState | null>(null);
  // fingers on the screen now, counted ahead of every handler (see the effect below)
  const touchCountRef = useRef(0);
  const [sliding, setSliding] = useState(false);
  const frameDragRef = useRef<FrameDragState | null>(null);
  const frameReshapeRef = useRef<FrameReshapeState | null>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const projectRef = useRef<CanvasApi["project"] | null>(null);
  const partNearRef = useRef<CanvasApi["partNear"] | null>(null);
  const tableAtRef = useRef<CanvasApi["tableAt"] | null>(null);
  // the part under the pointer, for a selection click the canvas never sees
  const hoveredRef = useRef<string | null>(null);
  // a touch hold on the table has taken and its finger is still down, or has only just lifted:
  // the release must not count as a click on the table, which would deselect what the box took
  const holdingRef = useRef(false);
  // Pointer handlers run outside React's render pass and need the newest
  // scene without re-subscribing on every edit.
  const sceneRef = useRef(scene);
  useEffect(() => {
    sceneRef.current = scene;
  }, [scene]);

  // an id undo or a delete took off the table drops out here
  const selectedComponents = useMemo(
    () =>
      [...new Set(selection)]
        .map((id) => componentById(scene.components, id))
        .filter((component): component is BuilderComponent => component !== undefined),
    [scene.components, selection],
  );
  const selectedIds = useMemo(
    () => selectedComponents.map((component) => component.id),
    [selectedComponents],
  );
  // One part gets a handle about its reference point; several get one round them all. A particle in a trap turns with it.
  const rotationHandle = useMemo((): RotationHandleSpec | null => {
    if (selectedComponents.length === 1) {
      const [component] = selectedComponents;
      if (component.host) return null;
      return {
        kind: "part",
        component,
        rotating: turning !== null,
      };
    }
    const centre = turning?.centre ?? turnCentre(scene, selectedIds);
    if (!centre) return null;
    // clear of every part: the farthest edge of a selection ring, and a little more
    const reach = Math.max(
      ...selectedComponents.map((component) => {
        const [x, , z] = bodyCentre(component);
        return Math.hypot(x - centre[0], z - centre[1]) + componentRadius(component);
      }),
    );
    return { kind: "group", centre, radius: reach + 14, turned: turning?.turned ?? 0, rotating: turning !== null };
  }, [scene, selectedComponents, selectedIds, turning]);

  // a lone delay line's carriage gets a handle to slide it along its rail
  const stageHandle = useMemo(() => {
    if (selectedComponents.length !== 1 || selectedComponents[0].type !== "delay-line") return null;
    return { component: selectedComponents[0], sliding };
  }, [selectedComponents, sliding]);

  const shownBeams = useMemo(() => effectiveBeams(scene.beams), [scene.beams]);
  // under v2 a hovered laser sketches all its paths, as they would run were it on; the Light panel's hovered route sketches too
  const sketchRoutes = useMemo(() => {
    if (!beamsV2) return [];
    const pointedId = hoveredLaserRowId ?? hoveredId;
    const laser = pointedId ? componentById(scene.components, pointedId) : null;
    if (laser?.type === "laser-source") {
      const lit = laser.on === false
        ? traceScene({ ...scene, components: scene.components.map((part) => part.id === laser.id ? { ...part, on: undefined } : part) })
        : trace;
      return traceRoutes(lit, shownBeams).filter((route) => route.laserId === laser.id);
    }
    if (!hoveredRouteId) return [];
    return traceRoutes(trace, shownBeams).filter((route) => hoveredRouteId === "*" ? !route.beam : route.id === hoveredRouteId);
  }, [beamsV2, hoveredId, hoveredLaserRowId, hoveredRouteId, scene, trace, shownBeams]);
  const selectedBeam = useMemo(
    () => shownBeams.find((beam) => beam.id === selectedBeamId) ?? null,
    [shownBeams, selectedBeamId],
  );
  // under Beam drawing v2 a click on light selects its branch, saved or not
  const branch = useMemo(
    () => beamsV2 ? selectedBranch(traceRoutes(trace, shownBeams), selectedBeamId) : null,
    [beamsV2, trace, shownBeams, selectedBeamId],
  );
  // a selected hidden beam shows on screen as a ghost, so it can be edited; a PNG leaves it out
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const stored = readStoredQuality();
    if (!stored) return;
    // localStorage is unreadable on the server, so the stored choice can only apply after mount
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQuality(stored);
    setAutoQuality(false);
  }, []);
  const ghostBeamId = selectedBeam?.hidden && !exporting ? selectedBeam.id : null;
  const selectedFrame = useMemo(
    () => scene.frames.find((frame) => frame.id === selectedFrameId) ?? null,
    [scene.frames, selectedFrameId],
  );
  const ghostFrameId = selectedFrame?.hidden && !exporting ? selectedFrame.id : null;
  const addingStops = editMode.kind === "add-stops" && selectedBeam?.id === editMode.beamId;
  // Every path that changes the beam selection (including undo and frame
  // selection) ends Add stops when its beam is no longer selected.
  useEffect(() => {
    if (editMode.kind === "add-stops" &&
      // the selection is changed from many places, so the mode follows it here
      // eslint-disable-next-line react-hooks/set-state-in-effect
      (selectedBeamId !== editMode.beamId || !scene.beams.some((beam) => beam.id === editMode.beamId))) endMode();
  }, [editMode, scene.beams, selectedBeamId, endMode]);
  const selectedConnection = useMemo(
    () => scene.connections.find((connection) => connection.id === selectedConnectionId) ?? null,
    [scene.connections, selectedConnectionId],
  );

  // A transient line of feedback under the canvas — the builder does a lot of
  // things (export, load, clear) whose only evidence would otherwise be off-screen.
  const announce = useCallback((message: string) => {
    setStatus(message);
    window.setTimeout(
      () => setStatus((current) => (current === message ? null : current)),
      4000,
    );
  }, []);

  const resetAllPanels = useCallback(() => {
    resetPanels();
    announce("Panels reset.");
  }, [announce]);

  // ---- placing & selection -------------------------------------------------

  /** Adds a part at a table point, snapped to the grid, and selects it; returns its id. */
  const placePart = useCallback(
    (type: ComponentType, symbol: BlockSymbol | null, x: number, z: number) => {
      // a particle put onto a trap or cavity goes inside it
      const host = type === "particle" ? findHost(sceneRef.current.components, x, z) : undefined;
      const id = api.addComponent(
        type,
        [snapToGrid(x), 0, snapToGrid(z)],
        { ...(host ? { host: host.id } : {}), ...(symbol ? { symbol } : {}) },
      );
      setSelection([id]);
      setSelectedBeamId(null);
      setSelectedConnectionId(null);
      setSelectedFrameId(null);
      return id;
    },
    [api],
  );

  /**
   * On a touch screen a picked part is added at once, in the middle of the view, and waits for
   * Place or Cancel beside it (#485): there is no hover to preview a click, and the parts panel
   * would cover the table to tap. It steps clear of any part already there.
   */
  const placePickedPart = useCallback(
    (type: ComponentType, symbol: BlockSymbol | null) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      const centre = rect ? tableAtRef.current?.(rect.left + rect.width / 2, rect.top + rect.height / 2) : null;
      const [x, z] = centre ?? [0, 0];
      const [spotX, spotZ] = clearSpot(sceneRef.current.components, snapToGrid(x), snapToGrid(z), GRID_SIZE_MM);
      setTrayOpen(false);
      setPendingPlaceId(placePart(type, symbol, spotX, spotZ));
    },
    [placePart],
  );

  // While a part is being placed with a mouse, or pulled off a touch screen's list of parts, a ghost of it follows the pointer over the table.
  const [ghostSpot, setGhostSpot] = useState<[number, number] | null>(null);
  const placing = editMode.kind === "place";
  useEffect(() => {
    if (!placing) return;
    const follow = (event: PointerEvent) => {
      // a touch belongs to the tile it began on wherever it goes, so what lies under it is looked up
      const touch = event.pointerType === "touch";
      const y = touch ? event.clientY - FINGER_LIFT_PX : event.clientY;
      const over = touch ? document.elementFromPoint(event.clientX, y) : event.target;
      const spot = over === canvasRef.current ? tableAtRef.current?.(event.clientX, y) : null;
      setGhostSpot((previous) => {
        const next: [number, number] | null = spot ? [snapToGrid(spot[0]), snapToGrid(spot[1])] : null;
        return previous?.[0] === next?.[0] && previous?.[1] === next?.[1] ? previous : next;
      });
    };
    window.addEventListener("pointermove", follow);
    return () => {
      window.removeEventListener("pointermove", follow);
      setGhostSpot(null);
    };
  }, [placing]);
  const placeGhost = useMemo(
    () => (ghostSpot && placingType ? { type: placingType, symbol: placingSymbol, x: ghostSpot[0], z: ghostSpot[1] } : null),
    [ghostSpot, placingType, placingSymbol],
  );

  /** A part dragged out of the parts panel and let go: on the table it is placed there, anywhere else it is dropped. */
  const dropPickedPart = useCallback(
    (clientX: number, clientY: number) => {
      const onTable = document.elementFromPoint(clientX, clientY) === canvasRef.current;
      const spot = onTable ? tableAtRef.current?.(clientX, clientY) : null;
      if (spot && editMode.kind === "place") {
        placePart(editMode.type, editMode.symbol, spot[0], spot[1]);
        if (layout !== "computer") setTrayOpen(false);
      }
      endMode();
    },
    [editMode, endMode, layout, placePart],
  );

  // Anything but Cancel confirms a picked part and keeps it: a tap on the empty table, another
  // selection, the parts panel opening again, or another edit mode starting.
  if (
    pendingPlaceId !== null &&
    !(selectedIds.length === 1 && selectedIds[0] === pendingPlaceId && editMode.kind === "idle" && !trayOpen)
  ) {
    setPendingPlaceId(null);
  }

  const placePending = useCallback(() => {
    setPendingPlaceId(null);
    setSelection([]);
  }, []);

  const cancelPending = useCallback(() => {
    if (pendingPlaceId !== null) api.deleteComponents([pendingPlaceId]);
    setPendingPlaceId(null);
    setSelection([]);
  }, [api, pendingPlaceId]);

  /** A click or tap on a part while aiming, drawing a beam or cable, or adding stops. */
  const pickPart = useCallback(
    (pressed: BuilderComponent) => {
      if (editMode.kind === "aim-pick") {
        if (pressed.id === editMode.aimerId) {
          announce("Pick another Component to aim at.");
          return;
        }
        if (pressed.type === "monitor") {
          announce("A Monitor reads the light without changing it; aim at the part after it.");
          return;
        }
        api.setAim(editMode.aimerId, pressed.id);
        endMode();
        announce(`Aimed at ${componentDisplayName(pressed)}.`);
        return;
      }
      if (editMode.kind === "beam") {
        if (pressed.type === "translation-stage") {
          announce("A translation stage is a mount, not a beam stop.");
          return;
        }
        if (pressed.type === "monitor") {
          announce("A Monitor reads the light without changing it, so it is not a beam stop.");
          return;
        }
        setEditMode((current) => current.kind !== "beam" || current.stops.at(-1) === pressed.id
          ? current : { ...current, stops: [...current.stops, pressed.id] });
        return;
      }

      if (editMode.kind === "connection") {
        const { draft } = editMode;
        // an undo may have taken away the part clicked first; then this click starts over
        const from = draft.from && componentById(sceneRef.current.components, draft.from);
        if (!from) {
          setEditMode({ kind: "connection", draft: { ...draft, from: pressed.id } });
        } else if (from.id === pressed.id) {
          announce(`Can't connect ${componentDisplayName(pressed)} to itself.`);
        } else {
          setSelectedConnectionId(api.addConnection(draft.kind, from.id, pressed.id));
          endMode();
          announce(`${CONNECTION_KINDS[draft.kind].label} added.`);
        }
        return;
      }

      if (editMode.kind === "add-stops") {
        if (pressed.type === "translation-stage") {
          announce("A translation stage is a mount, not a beam stop.");
          return;
        }
        // onto the end, in click order, one undo step per stop
        const beam = sceneRef.current.beams.find((entry) => entry.id === editMode.beamId);
        if (!beam) return;
        const edit = appendStop(beam.path, pressed.id);
        if (edit.ok) api.updateBeam(beam.id, { path: edit.path });
        else announce(`Can't add ${componentDisplayName(pressed)}: ${edit.reason}.`);
        return;
      }
    },
    [announce, api, editMode, endMode],
  );

  const togglePart = useCallback((id: string) => {
    setSelection((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    );
    setSelectedBeamId(null);
    setSelectedFrameId(null);
    setSelectedConnectionId(null);
  }, []);

  /** A finished click or tap on a part's name, or near enough to the part. */
  const pressPart = useCallback((id: string) => {
    const pressed = componentById(sceneRef.current.components, id);
    if (!pressed || editMode.kind === "frame" || editMode.kind === "place") return;
    if (picksParts(editMode)) pickPart(pressed);
    else if (editMode.kind === "group-pick" || editMode.kind === "select-more") togglePart(id);
    else {
      setSelection([id]);
      setSelectedBeamId(null);
      setSelectedFrameId(null);
      setSelectedConnectionId(null);
    }
  }, [editMode, pickPart, togglePart]);

  /** Gives a click or tap that ended beside a part to that part; false when none is in reach. */
  const pressPartNear = useCallback((event: PointerEvent, reach: number): boolean => {
    if (editMode.kind === "frame" || editMode.kind === "place") return false;
    const id = partNearRef.current?.(event.clientX, event.clientY, reach);
    // a tap beside the part that waits for Place is on the empty table, which places it
    if (!id || id === pendingPlaceId) return false;
    pressPart(id);
    return true;
  }, [editMode, pendingPlaceId, pressPart]);

  const handleSurfaceClick = useCallback(
    (x: number, z: number, event: PointerEvent) => {
      if (holdingRef.current) return;
      if (pressPartNear(event, reachPx(event.pointerType))) return;
      if (editMode.kind !== "idle" && editMode.kind !== "place" && editMode.kind !== "group-pick") return;
      if (editMode.kind === "place") {
        placePart(editMode.type, editMode.symbol, x, z);
        endMode();
        return;
      }
      setSelection([]);
      setSelectedBeamId(null);
      setSelectedFrameId(null);
      setSelectedConnectionId(null);
      setEmptyClicks((count) => count + 1);
    },
    [editMode, endMode, placePart, pressPartNear],
  );

  const handleComponentPointerDown = useCallback(
    (id: string, event: ThreeEvent<PointerEvent>) => {
      // middle and right drags orbit the camera, even when they start on a part;
      // while a frame is drawn, a click on a part puts a corner on the table under it
      if (event.nativeEvent.button !== 0 || editMode.kind === "frame") return;
      // a second finger is a pinch, a twist or a tilt of the view, not a press on a part
      if (event.nativeEvent.pointerType === "touch" && touchCountRef.current > 1) return;
      const pressed = componentById(sceneRef.current.components, id);
      if (!pressed) return;
      // Picking by tap has no hover for a click to find, so a tap toggles the pressed part (#486):
      // an unselected one joins at once, with no drag; a selected one drags the selection, as
      // any press does, and only a tap that doesn't travel takes it out (see tapToggle).
      const pickingByTap =
        editMode.kind === "select-more" || (event.nativeEvent.pointerType === "touch" && editMode.kind === "group-pick");
      if (pickingByTap && !selectedIds.includes(id)) {
        setSelection((current) => [...current, id]);
        setSelectedBeamId(null);
        setSelectedFrameId(null);
        setSelectedConnectionId(null);
        return;
      }
      if (picksParts(editMode)) {
        // a finger that lands on a part may be about to pan or pinch, so its pick waits for the tap to end
        if (event.nativeEvent.pointerType === "touch")
          tapRef.current = { pressX: event.nativeEvent.clientX, pressY: event.nativeEvent.clientY, select: () => pickPart(pressed) };
        else pickPart(pressed);
        return;
      }

      if (event.nativeEvent.pointerType === "touch" && !selectedIds.includes(id)) {
        tapRef.current = {
          pressX: event.nativeEvent.clientX,
          pressY: event.nativeEvent.clientY,
          select: () => {
            setSelection([id]);
            setSelectedBeamId(null);
            setSelectedFrameId(null);
            setSelectedConnectionId(null);
          },
        };
        return;
      }

      setSelectedBeamId(null);
      setSelectedFrameId(null);
      setSelectedConnectionId(null);
      const component = pressed;
      // pressed as one of several selected parts, it drags them all
      const group = selectedIds.length > 1 && selectedIds.includes(component.id) ? selectedIds : null;
      if (!group) setSelection([component.id]);
      // the press hits the part up at its height; the drag follows the table
      const [grabX, grabZ] = tablePoint(event.ray) ?? [event.point.x, event.point.z];
      dragRef.current = {
        id: component.id,
        offsetX: component.position[0] - grabX,
        offsetZ: component.position[2] - grabZ,
        started: false,
        pressX: event.nativeEvent.clientX,
        pressY: event.nativeEvent.clientY,
        group,
        origins: null,
        tapToggle: pickingByTap,
        fromBeside: false,
      };
      setDragging(true);
    },
    [editMode, pickPart, selectedIds],
  );

  const pressNearSelected = useCallback((event: ThreeEvent<PointerEvent>): boolean => {
    const { clientX, clientY, pointerType } = event.nativeEvent;
    if (pointerType !== "touch" || selectedIds.length === 0 || picksParts(editMode) || editMode.kind === "place" || editMode.kind === "frame") return false;
    const id = partNearRef.current?.(clientX, clientY, TOUCH_REACH_PX);
    if (!id || id === pendingPlaceId || !selectedIds.includes(id)) return false;
    handleComponentPointerDown(id, event);
    if (dragRef.current) dragRef.current.fromBeside = true;
    return true;
  }, [editMode, handleComponentPointerDown, pendingPlaceId, selectedIds]);

  // ---- the rotation handle --------------------------------------------------

  const handleRotationHandlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      if (event.nativeEvent.button !== 0) return;
      const current = sceneRef.current;
      const centre = turnCentre(current, selectedIds);
      const grab = tablePoint(event.ray);
      if (!centre || !grab) return;
      turnRef.current = {
        origins: posesOf(current, selectedIds),
        centre,
        startAngle: angleAbout(centre, grab[0], grab[1]),
        turned: 0,
        started: false,
      };
      setTurning({ centre, turned: 0 });
      setDragging(true);
    },
    [selectedIds],
  );

  // ---- the stage handle ----------------------------------------------------

  const handleStageHandlePointerDown = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      if (event.nativeEvent.button !== 0 || selectedIds.length !== 1) return;
      const component = componentById(sceneRef.current.components, selectedIds[0]);
      const grab = tablePoint(event.ray);
      if (component?.type !== "delay-line" || !grab) return;
      slideRef.current = {
        id: component.id,
        startStage: delaySetting(component).stage,
        grab: delayRailOffset(component, grab[0], grab[1]),
        started: false,
      };
      setSliding(true);
      setDragging(true);
    },
    [selectedIds],
  );

  const handleComponentHover = useCallback((id: string | null) => {
    hoveredRef.current = id;
    setHoveredId(id);
  }, []);

  // A selection click adds the part under the pointer, or takes it out.
  const togglePointedPart = useCallback((clientX: number, clientY: number) => {
    const id = hoveredRef.current ?? partNearRef.current?.(clientX, clientY, MOUSE_REACH_PX);
    if (id) togglePart(id);
  }, [togglePart]);

  /** the press now held is on a part, frame, connection or handle, so it is not on bare table */
  const pressClaimed = useCallback(
    () => Boolean(
      tapRef.current ||
      (dragRef.current && (dragRef.current.started || !dragRef.current.fromBeside)) || turnRef.current || slideRef.current ||
      frameDragRef.current || frameReshapeRef.current || connectionDragRef.current,
    ),
    [],
  );

  // A selection drag takes parts whose body centres fall in the box.
  // Group mode adds them to picks already made; otherwise Shift adds them.
  const selectInBox = useCallback((box: ScreenBox, adding: boolean) => {
    const project = projectRef.current;
    if (!project) return;
    const shown = visibility(sceneRef.current).components;
    const inside = sceneRef.current.components
      .filter((component) => {
        if (!shown.has(component.id)) return false;
        const [x, y] = project(bodyCentre(component));
        return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
      })
      .map((component) => component.id);
    setSelection((current) =>
      adding || editMode.kind === "group-pick" || editMode.kind === "select-more"
        ? [...current, ...inside.filter((id) => !current.includes(id))]
        : inside,
    );
    setSelectedBeamId(null);
    setSelectedFrameId(null);
    setSelectedConnectionId(null);
  }, [editMode.kind]);

  /** On a touch drag, the badge shows where the pressed part now stands, above the finger. */
  const showReadout = useCallback((event: PointerEvent, xMm: number, zMm: number, onBeamLine: boolean) => {
    if (event.pointerType !== "touch") return;
    setDragReadout({ clientX: event.clientX, clientY: event.clientY, xMm, zMm, onBeamLine });
  }, []);

  const handleSurfaceDrag = useCallback(
    (x: number, z: number, event: PointerEvent) => {
      const connectionDrag = connectionDragRef.current;
      if (connectionDrag) {
        const connection = sceneRef.current.connections.find(({ id }) => id === connectionDrag.id);
        const from = connection && componentById(sceneRef.current.components, connection.from);
        const to = connection && componentById(sceneRef.current.components, connection.to);
        if (!connection || !from || !to) return;
        const delta = connectionRouteOffset(from, to, x - connectionDrag.grab[0], z - connectionDrag.grab[1]);
        const alongMm = Math.round((connectionDrag.origin[0] + delta[0]) * 100) / 100;
        const acrossMm = Math.round((connectionDrag.origin[1] + delta[1]) * 100) / 100;
        const routeOffsetMm: Corner = clampToTable(alongMm, acrossMm);
        const current = connection.routeOffsetMm ?? [0, 0];
        if (Math.hypot(routeOffsetMm[0] - current[0], routeOffsetMm[1] - current[1]) < 0.1) return;
        if (!connectionDrag.started) {
          connectionDrag.started = true;
          api.commitCheckpoint(sceneRef.current);
        }
        api.updateConnection(connection.id, { routeOffsetMm }, false);
        return;
      }
      const slide = slideRef.current;
      if (slide) {
        const component = componentById(sceneRef.current.components, slide.id);
        if (!component) return;
        const { travel, stage } = delaySetting(component);
        // in whole millimetres, as the inspector's slider steps
        const moved = delayRailOffset(component, x, z) - slide.grab;
        const next = Math.min(travel, Math.max(0, Math.round(slide.startStage + moved)));
        if (next === stage) return;
        // like a move, the first real change earns the undo step
        if (!slide.started) {
          slide.started = true;
          api.commitCheckpoint(sceneRef.current);
        }
        api.updateComponent(slide.id, { delayStageMm: next }, false);
        return;
      }
      const turn = turnRef.current;
      if (turn) {
        const step = event.shiftKey ? FINE_ROTATION_STEP_DEG : ROTATION_STEP_DEG;
        const turned = handleSweep(turn.startAngle, angleAbout(turn.centre, x, z), step);
        if (turned === turn.turned) return;
        // like a move, the first real change earns the undo step
        if (!turn.started) {
          turn.started = true;
          api.commitCheckpoint(sceneRef.current);
        }
        turn.turned = turned;
        api.turnComponents(turn.origins, turn.centre, turned);
        setTurning({ centre: turn.centre, turned });
        return;
      }
      const reshape = frameReshapeRef.current;
      if (reshape) {
        const frame = sceneRef.current.frames.find((entry) => entry.id === reshape.id);
        if (!frame) return;
        const step = event.shiftKey ? FINE_GRID_MM : GRID_SIZE_MM;
        const to: Corner = [snapToGrid(x + reshape.offsetX, step), snapToGrid(z + reshape.offsetZ, step)];
        const { corners, reached } = dragGrip(reshape.corners, reshape.grip, reshape.reached, to, step);
        reshape.reached = reached;
        if (corners.length === frame.corners.length && corners.every(([cx, cz], at) => cx === frame.corners[at][0] && cz === frame.corners[at][1])) return;
        // like a move, the first real change earns the undo step
        if (!reshape.started) {
          reshape.started = true;
          api.commitCheckpoint(sceneRef.current);
        }
        api.updateFrame(reshape.id, { corners }, false);
        return;
      }
      const frameDrag = frameDragRef.current;
      if (frameDrag) {
        const frame = sceneRef.current.frames.find((entry) => entry.id === frameDrag.id);
        if (!frame) return;
        const step = event.shiftKey ? FINE_GRID_MM : GRID_SIZE_MM;
        // the first corner snaps to the grid, and every other corner moves with it
        const nextX = snapToGrid(x + frameDrag.offsetX, step);
        const nextZ = snapToGrid(z + frameDrag.offsetZ, step);
        if (frame.corners[0][0] === nextX && frame.corners[0][1] === nextZ) return;
        // like a part, the first real movement earns the undo step
        if (!frameDrag.started) {
          frameDrag.started = true;
          api.commitCheckpoint(sceneRef.current);
        }
        api.moveFrame(frameDrag.id, nextX, nextZ);
        return;
      }
      const drag = dragRef.current;
      if (!drag) return;

      const step = event.shiftKey ? FINE_GRID_MM : GRID_SIZE_MM;
      let nextX = snapToGrid(x + drag.offsetX, step);
      let nextZ = snapToGrid(z + drag.offsetZ, step);

      const component = componentById(sceneRef.current.components, drag.id);
      if (!component) return;

      // A single part in the middle of a beam locks onto the straight line
      // between its neighbours when it comes close, ahead of the grid.
      const lock =
        drag.group || component.type === "particle"
          ? undefined
          : beamLineSnap(
              sceneRef.current.beams,
              sceneRef.current.components,
              drag.id,
              x + drag.offsetX,
              z + drag.offsetZ,
              step,
            );
      if (lock) [nextX, nextZ] = lock.position;
      setSnapGuide((current) =>
        !lock
          ? null
          : current && current[0] === lock.guide[0] && current[1] === lock.guide[1]
            ? current
            : lock.guide,
      );

      // The pressed part snaps to the grid and the rest of the group keeps its
      // offsets from it, measured from where the group stood at its first move.
      if (drag.group) {
        if (component.position[0] === nextX && component.position[2] === nextZ) return;
        if (!drag.origins) {
          drag.started = true;
          api.commitCheckpoint(sceneRef.current);
          drag.origins = positionsOf(
            sceneRef.current.components,
            drag.group,
          );
        }
        const [originX, , originZ] = drag.origins[drag.id];
        api.translateComponents(drag.origins, nextX - originX, nextZ - originZ);
        showReadout(event, nextX, nextZ, false);
        return;
      }

      // A particle dragged over a trap or cavity snaps into it; dragged clear,
      // it lets go.
      const host =
        component.type === "particle"
          ? findHost(sceneRef.current.components, nextX, nextZ)
          : undefined;
      const unchanged = host
        ? component.host === host.id
        : !component.host &&
          component.position[0] === nextX &&
          component.position[2] === nextZ;
      if (unchanged) return;

      // First real movement is what earns an undo entry — a plain click shouldn't.
      // The scene is read now, not at pointer-down: the click may have settled a
      // number field, and that edit is its own step, not part of the drag.
      if (!drag.started) {
        drag.started = true;
        api.commitCheckpoint(sceneRef.current);
      }
      showReadout(event, nextX, nextZ, Boolean(lock));
      if (component.type === "particle") {
        api.updateComponent(
          drag.id,
          host
            ? { host: host.id }
            : { host: undefined, position: clampXZ(nextX, component.position[1], nextZ) },
          false,
        );
      } else {
        api.moveComponent(drag.id, nextX, nextZ, false);
      }
    },
    [api, showReadout],
  );

  // A second finger turns a drag into a view gesture, as on a map: the drag is
  // dropped, and the part goes back to where it was. It happens in the
  // capture phase with the controls re-enabled at once (flushSync), so they
  // count this finger and pinch, pan, twist or tilt from here.
  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      touchCountRef.current += 1;
      if (touchCountRef.current < 2) return;
      tapRef.current = null;
      const started =
        dragRef.current?.started || turnRef.current?.started || slideRef.current?.started ||
        frameDragRef.current?.started || connectionDragRef.current?.started;
      const any =
        dragRef.current || turnRef.current || slideRef.current ||
        frameDragRef.current || frameReshapeRef.current || connectionDragRef.current;
      if (!any) return;
      dragRef.current = null;
      turnRef.current = null;
      slideRef.current = null;
      frameDragRef.current = null;
      frameReshapeRef.current = null;
      connectionDragRef.current = null;
      flushSync(() => {
        if (started) api.undo();
        setTurning(null);
        setSliding(false);
        setSnapGuide(null);
        setDragReadout(null);
        setDragging(false);
      });
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerType === "touch") touchCountRef.current = Math.max(0, touchCountRef.current - 1);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("pointerup", onUp, true);
    window.addEventListener("pointercancel", onUp, true);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("pointerup", onUp, true);
      window.removeEventListener("pointercancel", onUp, true);
    };
  }, [api]);

  useEffect(() => {
    const endDrag = (event: PointerEvent) => {
      const tap = tapRef.current;
      if (tap) {
        tapRef.current = null;
        const travelled = Math.hypot(event.clientX - tap.pressX, event.clientY - tap.pressY);
        if (event.type === "pointerup" && travelled <= TAP_SLOP_PX) tap.select();
        return;
      }
      if (connectionDragRef.current) {
        connectionDragRef.current = null;
        setDragging(false);
        return;
      }
      if (slideRef.current) {
        slideRef.current = null;
        setSliding(false);
        setDragging(false);
        return;
      }
      if (turnRef.current) {
        turnRef.current = null;
        setTurning(null);
        setDragging(false);
        return;
      }
      if (frameDragRef.current || frameReshapeRef.current) {
        frameDragRef.current = null;
        frameReshapeRef.current = null;
        setDragging(false);
      }
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      setDragging(false);
      setSnapGuide(null);
      setDragReadout(null);
      // a click on one of several selected parts, with no drag, picks it alone
      const travelled = Math.hypot(event.clientX - drag.pressX, event.clientY - drag.pressY);
      if (drag.tapToggle && !drag.started && event.type === "pointerup" && travelled <= CLICK_SLOP_PX) {
        setSelection((current) => current.filter((id) => id !== drag.id));
      } else if (drag.group && !drag.started && event.type === "pointerup" && travelled <= CLICK_SLOP_PX) {
        setSelection([drag.id]);
      }
      if (drag.started && event.type === "pointerup") api.finishAimDrag(drag.id);
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    return () => {
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
    };
  }, [api]);

  // ---- connections ---------------------------------------------------------

  const handleConnectionPointerDown = useCallback(
    (id: string, event: ThreeEvent<PointerEvent>) => {
      // while placing or picking parts, the click goes on to the part or the table behind
      if (event.nativeEvent.button !== 0 || (editMode.kind !== "idle" && editMode.kind !== "group-pick")) return;
      event.stopPropagation();
      const select = () => {
        setSelectedConnectionId(id);
        setSelectedFrameId(null);
        setSelection([]);
        setSelectedBeamId(null);
      };
      if (event.nativeEvent.pointerType === "touch" && id !== selectedConnectionId) {
        if (touchCountRef.current > 1) return;
        tapRef.current = { pressX: event.nativeEvent.clientX, pressY: event.nativeEvent.clientY, select };
        return;
      }
      const connection = sceneRef.current.connections.find((entry) => entry.id === id);
      const grab = tablePoint(event.ray);
      if (connection && grab) {
        connectionDragRef.current = { id, grab, origin: connection.routeOffsetMm ?? [0, 0], started: false };
        setDragging(true);
      }
      select();
    },
    [editMode.kind, selectedConnectionId],
  );

  // ---- frames --------------------------------------------------------------

  // Pressing an unselected frame's edge selects it and drags it whole; on the
  // selected frame, a side or corner reshapes it, and Alt drags it whole.
  // Only its edge and corner handles take the press.
  const handleFramePointerDown = useCallback(
    (id: string, event: ThreeEvent<PointerEvent>, grip: FrameGrip) => {
      if (event.nativeEvent.button !== 0) return;
      const frame = sceneRef.current.frames.find((entry) => entry.id === id);
      if (!frame) return;
      const [grabX, grabZ] = tablePoint(event.ray) ?? [event.point.x, event.point.z];
      if (id === selectedFrameId && !event.nativeEvent.altKey) {
        const [gripX, gripZ] = frame.corners[grip.index];
        frameReshapeRef.current = {
          id,
          grip,
          corners: frame.corners,
          offsetX: gripX - grabX,
          offsetZ: gripZ - grabZ,
          reached: [gripX, gripZ],
          started: false,
        };
        setDragging(true);
        return;
      }
      setSelectedFrameId(id);
      setSelection([]);
      setSelectedBeamId(null);
      setSelectedConnectionId(null);
      frameDragRef.current = {
        id,
        offsetX: frame.corners[0][0] - grabX,
        offsetZ: frame.corners[0][1] - grabZ,
        started: false,
      };
      setDragging(true);
    },
    [selectedFrameId],
  );

  const handleSelectFrame = useCallback((id: string) => {
    setSelectedFrameId((current) => (current === id ? null : id));
    setSelection([]);
    setSelectedBeamId(null);
    setSelectedConnectionId(null);
  }, []);

  // Entering a tool replaces any unfinished draft.
  const startFrame = useCallback(() => {
    enterMode({ kind: "frame", drawing: NEW_DRAWING });
    setSelection([]);
    setSelectedBeamId(null);
    setSelectedFrameId(null);
    setSelectedConnectionId(null);
    setTrayOpen(false);
  }, [enterMode]);

  const cancelFrame = endMode;

  /** What a click, a double-click, Enter or a dragged-out rectangle did; true when it finished the frame. */
  const applyDrawing = useCallback(
    (step: DrawingStep): boolean => {
      if (step.kind === "done") {
        // the whole drawing is one undo step: the frame arrives in one commit
        const id = api.addFrame(step.corners);
        setSelectedFrameId(id);
        setLabelFocusId(id);
        endMode();
        announce("Frame added.");
        return true;
      }
      // what the pointer would do is shown beside it; the status line, which is read out, says only what a click did
      if (step.kind === "refused") announce(step.reason);
      setEditMode((current) => current.kind === "frame" ? {
        ...current,
        drawing: {
          ...current.drawing,
          corners: step.kind === "corner" ? step.corners : current.drawing.corners,
          refused: step.kind === "refused",
        },
      } : current);
      return false;
    },
    [announce, api, endMode],
  );

  const finishFrame = useCallback(() => {
    if (drawing) applyDrawing(finishDrawing(drawing.corners));
  }, [applyDrawing, drawing]);

  const undoFrameCorner = useCallback(
    () => setEditMode((current) => current.kind === "frame"
      ? { ...current, drawing: { ...current.drawing, corners: current.drawing.corners.slice(0, -1), refused: false } }
      : current),
    [],
  );

  const isOnFirstCorner = useCallback((corners: Corner[], event: PointerEvent): boolean => {
    const project = projectRef.current;
    if (!project || corners.length < 3) return false;
    const [x, y] = project([corners[0][0], 0, corners[0][1]]);
    return Math.hypot(event.clientX - x, event.clientY - y) <= (event.pointerType === "touch" ? FIRST_CORNER_TOUCH_PX : FIRST_CORNER_PX);
  }, []);

  useFrameDrawing(hostRef, {
    active: drawing !== null,
    rectangles: drawing?.corners.length === 0,
    tableAt: (clientX, clientY) => tableAtRef.current?.(clientX, clientY) ?? null,
    onHover: (point, event) =>
      setEditMode((current) => current.kind === "frame" ? {
        ...current,
        drawing: {
          ...current.drawing,
          pointer: point && {
            point,
            step: event.shiftKey ? FINE_GRID_MM : GRID_SIZE_MM,
            onFirst: isOnFirstCorner(current.drawing.corners, event),
          },
        },
      } : current),
    onAbandon: () =>
      setEditMode((current) => current.kind === "frame" ? { ...current, drawing: { ...current.drawing, rectangle: null, pointer: null } } : current),
    onClick: (point, event, second) => {
      if (!drawing) return false;
      if (second) return drawing.refused ? false : applyDrawing(finishDrawing(drawing.corners));
      const step = event.shiftKey ? FINE_GRID_MM : GRID_SIZE_MM;
      const onFirst = isOnFirstCorner(drawing.corners, event);
      return applyDrawing(clickDrawing(drawing.corners, point, { step, onFirst }));
    },
    onRectangle: (from, to, event, done) => {
      if (!drawing) return;
      const rectangle = dragRectangle(from, to, event.shiftKey ? FINE_GRID_MM : GRID_SIZE_MM);
      if (!done) {
        setEditMode((current) => current.kind === "frame" ? { ...current, drawing: { ...current.drawing, rectangle } } : current);
        return;
      }
      setEditMode((current) => current.kind === "frame" ? { ...current, drawing: { ...current.drawing, rectangle: null } } : current);
      applyDrawing(
        rectangle.reason ? { kind: "refused", reason: rectangle.reason } : { kind: "done", corners: rectangle.corners },
      );
    },
  });

  // the drawing, with what the pointer would do next, for the canvas
  const drawingView = useMemo((): (DrawingPreview & { corners: Corner[]; pointer: Corner | null }) | null => {
    if (!drawing) return null;
    const { corners, rectangle } = drawing;
    const pointer = drawing.pointer?.point ?? null;
    if (rectangle) {
      const loop = [...rectangle.corners, rectangle.corners[0]];
      const refused = rectangle.reason ? "closing" : null;
      return { corners: [], pointer, next: null, closing: loop, refused, reason: rectangle.reason };
    }
    if (!drawing.pointer) return { corners, pointer, next: null, closing: null, refused: null, reason: null };
    const { step, onFirst } = drawing.pointer;
    return { corners, pointer, ...previewDrawing(corners, drawing.pointer.point, { step, onFirst }) };
  }, [drawing]);

  const handleDeleteFrame = useCallback(
    (id: string) => {
      const frame = sceneRef.current.frames.find((entry) => entry.id === id);
      api.deleteFrame(id);
      setSelectedFrameId((current) => (current === id ? null : current));
      if (frame) announce(`Deleted ${frameDisplayName(frame)}. ⌘Z undoes.`);
    },
    [announce, api],
  );

  const handleMoveFrame = useCallback(
    (id: string, to: number): boolean => {
      const frames = sceneRef.current.frames;
      const frame = frames.find((entry) => entry.id === id);
      if (!frame) return false;
      const place = api.reorderFrame(id, to);
      if (place === null) {
        const edit = moveFrameTo(frames, id, to);
        announce(`Can't move ${frameDisplayName(frame)}: ${edit.ok ? "it can't go there" : edit.reason}.`);
        return false;
      }
      announce(`Moved ${frameDisplayName(frame)} to ${place + 1} of ${frames.length}.`);
      return true;
    },
    [announce, api],
  );

  const handleSetFrameHidden = useCallback(
    (id: string, hidden: boolean) => {
      const frame = sceneRef.current.frames.find((entry) => entry.id === id);
      api.setFrameHidden(id, hidden);
      if (frame) announce(`${hidden ? "Hid" : "Showed"} ${frameDisplayName(frame)}.`);
    },
    [announce, api],
  );

  const startConnect = useCallback(() => {
    // a new connection starts as the kind of the last one drawn
    enterMode({ kind: "connection", draft: { kind: sceneRef.current.connections.at(-1)?.kind ?? "fiber", from: null } });
    setTrayOpen(false);
    setSelection([]);
    setSelectedBeamId(null);
    setSelectedFrameId(null);
    setSelectedConnectionId(null);
  }, [enterMode]);

  const cancelConnect = endMode;

  // ---- beams ---------------------------------------------------------------

  const startBeam = useCallback(() => {
    enterMode({ kind: "beam", stops: [], color: BEAM_COLORS[sceneRef.current.beams.length % BEAM_COLORS.length] });
    setTrayOpen(false);
    setSelection([]);
    setSelectedBeamId(null);
    setSelectedFrameId(null);
    setSelectedConnectionId(null);
  }, [enterMode]);

  const cancelBeam = endMode;

  const finishBeam = useCallback(() => {
    if (beamDraft.length >= 2) {
      const first = componentById(sceneRef.current.components, beamDraft[0]);
      const last = componentById(
        sceneRef.current.components,
        beamDraft[beamDraft.length - 1],
      );
      const label =
        first && last
          ? `${componentDisplayName(first)} → ${componentDisplayName(last)}`
          : undefined;
      api.addBeam(beamDraft, beamColor, label, editMode.kind === "beam" && !editMode.colorSet);
      announce("Beam added.");
    }
    endMode();
  }, [announce, api, beamColor, beamDraft, editMode, endMode]);

  const undoBeamStep = useCallback(
    () => setEditMode((current) => current.kind === "beam" ? { ...current, stops: current.stops.slice(0, -1) } : current),
    [],
  );

  // A beam's row vanishes or jumps, so say what happened for those who can't see it.
  const handleDeleteBeam = useCallback(
    (id: string) => {
      const beam = sceneRef.current.beams.find((entry) => entry.id === id);
      api.deleteBeam(id);
      if (editMode.kind === "add-stops" && editMode.beamId === id) endMode();
      setSelectedBeamId((current) => (current === id ? null : current));
      if (beam) announce(`Deleted ${beamDisplayName(beam)}. ⌘Z undoes.`);
    },
    [announce, api, editMode, endMode],
  );

  const handleSetBeamHidden = useCallback(
    (id: string, hidden: boolean) => {
      const beam = sceneRef.current.beams.find((entry) => entry.id === id);
      api.setBeamHidden(id, hidden);
      if (beam) announce(`${hidden ? "Hid" : "Showed"} ${beamDisplayName(beam)}.`);
    },
    [announce, api],
  );

  // ---- file & image --------------------------------------------------------

  const handleSave = useCallback(() => {
    downloadSetup(sceneRef.current, setupFileName("json"));
    announce("Saved.");
  }, [announce]);

  /** an import waiting on what to do with a group the table already has */
  const [pendingImport, setPendingImport] = useState<{
    file: BuilderSceneData;
    fileName: string;
    names: string[];
  } | null>(null);

  const finishImport = useCallback(
    (file: BuilderSceneData, fileName: string, onExisting?: OnExisting) => {
      const result = mergeSetup(sceneRef.current, file, { fileName, onExisting });
      if (!result.ok) {
        announce(`Couldn't import ${fileName}: ${result.reason}`);
        return;
      }
      api.replaceScene(result.scene);
      announce(`${result.summary} ⌘Z undoes it.`);
    },
    [announce, api],
  );

  /** Import into this table: merge a setup file into what is here, as one undo step. */
  const handleImport = useCallback(
    (text: string | null, fileName: string) => {
      if (text === null) {
        announce(`Couldn't import ${fileName}: it's over ${SCENE_TEXT_MAX_BYTES / 1_000_000} MB.`);
        return;
      }
      const check = checkSceneText(text);
      if (!check.ok) {
        announce(`Couldn't import ${fileName}: ${check.error}`);
        return;
      }
      const existing = existingGroups(sceneRef.current, check.scene, fileName);
      if (existing.length) {
        setPendingImport({ file: check.scene, fileName, names: existing.map(({ table }) => table.name) });
        return;
      }
      finishImport(check.scene, fileName);
    },
    [announce, finishImport],
  );

  const handleImportChoice = useCallback(
    (choice: OnExisting | null) => {
      const pending = pendingImport;
      setPendingImport(null);
      if (!pending) return;
      if (choice === null) announce(`Didn't import ${pending.fileName}.`);
      else finishImport(pending.file, pending.fileName, choice);
    },
    [announce, finishImport, pendingImport],
  );

  /** A group as its own setup file, named after it; what it had to leave out is announced. */
  const handleExportGroup = useCallback(
    (id: string) => {
      const scene = sceneRef.current;
      const group = scene.groups.find((entry) => entry.id === id);
      const subset = groupSubset(scene, id);
      if (!group || !subset) return;
      downloadSetup(subset.scene, `${groupFileName(group.name)}.json`);
      announce(
        leftOutNotice(scene, group.name, subset.leftOut, subset.loosened) ?? `Exported ${group.name}.`,
      );
    },
    [announce],
  );

  const handleCopyBrief = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(setupBrief());
      announce("Brief copied.");
    } catch {
      announce("Copy blocked. Use Download.");
    }
  }, [announce]);

  const handleDownloadBrief = useCallback(() => {
    const url = URL.createObjectURL(new Blob([setupBrief()], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = SETUP_BRIEF_FILENAME;
    link.click();
    URL.revokeObjectURL(url);
    announce("Brief saved.");
  }, [announce]);

  // a setup the JSON panel checked, or a shared link, replaces the table, as one undo step
  const applyScene = useCallback(
    (parsed: BuilderSceneData, message: string) => {
      const notice = upgradeNotice(parsed);
      setUpgradeMessage(notice);
      api.replaceScene(parsed);
      setFitToken((token) => token + 1);
      setSelection([]);
      setSelectedBeamId(null);
      setSelectedFrameId(null);
      setSelectedConnectionId(null);
      endMode();
      announce(notice ?? message);
    },
    [announce, api, endMode],
  );

  const handleApplyScene = useCallback(
    (parsed: BuilderSceneData, summary: string) => applyScene(parsed, `Applied: ${summary}. ⌘Z undoes.`),
    [applyScene],
  );

  const { pendingShare, handleShareChoice, getShareUrl, handleCopyLink } = useShareLinks({
    arrival,
    openingScene,
    sceneRef,
    announce,
    applyScene,
  });

  const handleExportPng = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      // an export is drawn at full quality, with no ghosts: switch for the
      // capture and give the canvas a few frames to redraw at its new size
      if (ghostBeamId || ghostFrameId || quality !== "full") {
        setExporting(true);
        for (let frame = 0; frame < 3; frame += 1) {
          await new Promise((resolve) => requestAnimationFrame(resolve));
        }
      }
      const link = document.createElement("a");
      settleLabels(canvas);
      link.href = exportViewPng(canvas);
      link.download = setupFileName("png");
      link.click();
      announce("PNG exported.");
    } catch {
      announce("PNG export failed.");
    } finally {
      setExporting(false);
    }
  }, [announce, ghostBeamId, ghostFrameId, quality]);

  const handleSlowView = useCallback(() => {
    setQuality("light");
    setAutoQuality(false);
    announce("Switched to light graphics.");
  }, [announce]);

  const toggleQuality = useCallback(() => {
    const next: GraphicsQuality = quality === "full" ? "light" : "full";
    setQuality(next);
    setAutoQuality(false);
    storeQuality(next);
  }, [quality]);

  const handleCanvasReady = useCallback((handle: CanvasApi) => {
    canvasRef.current = handle.canvas;
    projectRef.current = handle.project;
    partNearRef.current = handle.partNear;
    tableAtRef.current = handle.tableAt;
  }, []);

  // ---- keyboard ------------------------------------------------------------

  const rotateSelected = useCallback(
    (direction: 1 | -1) => {
      if (selectedIds.length === 0) return;
      api.rotateComponents(selectedIds, direction);
    },
    [api, selectedIds],
  );

  /** A touch screen's Nudge: the selected parts, or else the selected frame, by this far along the table. */
  const nudgeSelected = useCallback(
    (dxMm: number, dzMm: number) => {
      if (selectedIds.length) api.nudgeComponents(selectedIds, dxMm, dzMm);
      else if (selectedFrame) api.updateFrame(selectedFrame.id, { corners: translateCorners(selectedFrame.corners, dxMm, dzMm) });
    },
    [api, selectedFrame, selectedIds],
  );

  const duplicateSelected = useCallback(() => {
    const copies = api.duplicateComponents(selectedIds);
    if (copies.length) setSelection(copies);
  }, [api, selectedIds]);

  const deleteSelected = useCallback(() => {
    api.deleteComponents(selectedIds);
    setSelection([]);
  }, [api, selectedIds]);

  /** ⌘G: the selected parts, or else the selected frame, as a new group, its name ready to edit. */
  const groupSelected = useCallback(() => {
    const members = selectedIds.length ? selectedIds : selectedFrame ? [selectedFrame.id] : [];
    if (members.length === 0) return;
    const id = api.createGroup(members);
    // the name is only known once the edit has run
    window.setTimeout(() => {
      const count = sceneRef.current.groups.find((group) => group.id === id)?.members.length ?? members.length;
      announce(`Grouped ${count} ${count === 1 ? "item" : "items"} as ${groupName(sceneRef.current, id)}.`);
    });
    setRenamingGroupId(id);
  }, [announce, api, selectedFrame, selectedIds]);

  const groupMode = editMode.kind === "group-pick";

  /** Select mode on a touch screen: the folded head's Select button starts it, Done or Esc ends it. */
  const selectMore = editMode.kind === "select-more";
  const toggleSelectMore = useCallback(() => {
    setEditMode((mode) => (mode.kind === "select-more" ? IDLE : { kind: "select-more" }));
    setTrayOpen(false);
  }, []);
  // with nothing selected there is nothing to add to, so the mode ends on its own
  if (selectMore && selectedIds.length === 0) endMode();

  const startGroupMode = useCallback(() => {
    enterMode({ kind: "group-pick" });
    setTrayOpen(false);
  }, [enterMode]);

  /** Enter, or the Groups slot pressed again: two parts or more become a group; fewer, it just stops. */
  const finishGrouping = useCallback(() => {
    if (finishGroupMode(selectedIds.length) === "group") groupSelected();
    endMode();
  }, [endMode, groupSelected, selectedIds.length]);

  /** A group's row: select its parts, hidden ones too, so they move, turn, copy or delete together. */
  const handleSelectGroup = useCallback(
    (id: string) => {
      const group = sceneRef.current.groups.find((entry) => entry.id === id);
      if (!group) return;
      const parts = new Set(sceneRef.current.components.map((component) => component.id));
      const members = group.members.filter((member) => parts.has(member));
      setSelection(members);
      setSelectedBeamId(null);
      setSelectedConnectionId(null);
      setSelectedFrameId(
        members.length === 0 ? (group.members.find((member) => !parts.has(member)) ?? null) : null,
      );
      announce(
        members.length
          ? `Selected ${group.name}: ${members.length} ${members.length === 1 ? "part" : "parts"}.`
          : `${group.name} has no parts.`,
      );
    },
    [announce],
  );

  const handleRenameGroup = useCallback(
    (id: string, name: string | null) => {
      setRenamingGroupId(null);
      const before = groupName(sceneRef.current, id);
      const next = name?.trim();
      if (!next || next === before) return;
      api.renameGroup(id, next);
      announce(`Renamed ${before} to ${next}.`);
    },
    [announce, api],
  );

  const handleSetGroupHidden = useCallback(
    (id: string, show: GroupShow) => {
      api.setGroupHidden(id, show);
      announce(`${show === "hidden" ? "Hid" : show === "faded" ? "Faded" : "Showed"} ${groupName(sceneRef.current, id)}.`);
    },
    [announce, api],
  );

  const handleDeleteGroup = useCallback(
    (id: string) => {
      const name = groupName(sceneRef.current, id);
      api.deleteGroup(id);
      setHoveredGroupId(null);
      announce(`Deleted ${name}; its parts stay on the table.`);
    },
    [announce, api],
  );

  const handleSetGroupMembership = useCallback(
    (groupId: string, ids: string[], isMember: boolean) => {
      const [id] = ids;
      const part = componentById(sceneRef.current.components, id);
      const frame = sceneRef.current.frames.find((entry) => entry.id === id);
      const name =
        ids.length > 1 ? `${ids.length} parts` : part ? componentDisplayName(part) : frame ? frameDisplayName(frame) : "it";
      api.setGroupMembership(groupId, ids, isMember);
      announce(isMember ? `Added ${name} to ${groupName(sceneRef.current, groupId)}.` : `Took ${name} out of ${groupName(sceneRef.current, groupId)}.`);
    },
    [announce, api],
  );

  // ---- copy and paste, and Vim's keys ---------------------------------------

  const [keyScheme, setKeyScheme] = useState<KeyScheme>(readKeyScheme);
  const vim = keyScheme === "vim";
  const vimKeys = useRef(createMatcher(VIM_BINDINGS));
  const chooseKeyScheme = useCallback(
    (scheme: KeyScheme) => {
      setKeyScheme(scheme);
      storeKeyScheme(scheme);
      vimKeys.current.reset();
      announce(scheme === "vim" ? "Vim keys." : "Normal keys.");
    },
    [announce],
  );
  // the last copy, for Vim's p, which asks for no clipboard permission; ⌘V reads the system clipboard
  const lastCopy = useRef<string | null>(null);
  // pastes since the last copy: each lands one grid step further over
  const pasteCount = useRef(0);

  const copySelected = useCallback((): string | null => {
    const picked = selectedIds.length ? selectedIds : selectedFrame ? [selectedFrame.id] : [];
    const copied = copySelection(sceneRef.current, picked);
    if (!copied) return null;
    lastCopy.current = copied.text;
    pasteCount.current = 0;
    const things = [
      copied.parts ? `${copied.parts} ${copied.parts === 1 ? "part" : "parts"}` : "",
      copied.frames ? `${copied.frames} ${copied.frames === 1 ? "frame" : "frames"}` : "",
    ].filter(Boolean);
    announce(`Copied ${things.join(" and ")}.`);
    return copied.text;
  }, [announce, selectedFrame, selectedIds]);

  const selectAllParts = useCallback(() => {
    const shown = visibility(sceneRef.current).components;
    setSelection(sceneRef.current.components.filter(({ id }) => shown.has(id)).map((component) => component.id));
    setSelectedBeamId(null);
    setSelectedFrameId(null);
  }, []);

  /** the picked parts, or else the picked frame, `steps` steps over in a direction */
  const nudgePicked = useCallback(
    (direction: Direction, stepMm: number, steps: number) => {
      const [x, z] = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] }[direction];
      const dx = x * stepMm * steps;
      const dz = z * stepMm * steps;
      if (selectedIds.length) api.nudgeComponents(selectedIds, dx, dz);
      else if (selectedFrame) api.updateFrame(selectedFrame.id, { corners: translateCorners(selectedFrame.corners, dx, dz) });
    },
    [api, selectedFrame, selectedIds],
  );

  const deletePicked = useCallback(() => {
    if (selectedIds.length) deleteSelected();
    else if (selectedFrame) handleDeleteFrame(selectedFrame.id);
  }, [deleteSelected, handleDeleteFrame, selectedFrame, selectedIds]);

  const pasteText = useCallback(
    (text: string) => {
      const pasted = pasteSetup(sceneRef.current, text, pasteCount.current + 1);
      if (!pasted.ok) {
        announce(`Couldn't paste. ${pasted.reason}`);
        return;
      }
      pasteCount.current += 1;
      api.replaceScene(pasted.scene);
      setSelection(pasted.ids);
      setSelectedBeamId(null);
      setSelectedConnectionId(null);
      setSelectedFrameId(pasted.ids.length ? null : (pasted.frameIds[0] ?? null));
      announce(pasted.summary);
    },
    [announce, api],
  );

  const runKeyAction = useCallback(
    (action: Action, count: number) => {
      if (action.startsWith("nudge-") || action.startsWith("fine-")) {
        const [kind, direction] = action.split("-") as ["nudge" | "fine", Direction];
        nudgePicked(direction, kind === "fine" ? FINE_GRID_MM : GRID_SIZE_MM, count);
        return;
      }
      switch (action) {
        case "copy":
        case "cut": {
          const text = copySelected();
          if (text === null) break;
          // best effort: Vim's p doesn't need the system clipboard
          navigator.clipboard?.writeText(text).catch(() => {});
          if (action === "cut") deletePicked();
          break;
        }
        case "paste":
          if (lastCopy.current) pasteText(lastCopy.current);
          else announce("Nothing copied yet.");
          break;
        case "delete":
          deletePicked();
          break;
        case "undo":
          api.undo();
          break;
        case "redo":
          api.redo();
          break;
        case "select-all":
          // beam and frame drawing use plain clicks and keys of their own
          if (editMode.kind !== "beam" && editMode.kind !== "frame") selectAllParts();
          break;
        case "fit":
          setFitToken((token) => token + 1);
          break;
      }
    },
    [announce, api, copySelected, deletePicked, editMode.kind, nudgePicked, pasteText, selectAllParts],
  );

  useSceneKeys({
    api,
    editMode,
    setEditMode,
    endMode,
    selectedIds,
    selectedComponents,
    selectedFrame,
    selectedConnection,
    setSelection,
    setSelectedBeamId,
    setSelectedFrameId,
    setSelectedConnectionId,
    trayOpen,
    setTrayOpen,
    vim,
    vimKeys,
    runKeyAction,
    copySelected,
    deletePicked,
    pasteText,
    selectAllParts,
    groupSelected,
    finishGrouping,
    finishBeam,
    finishFrame,
    undoFrameCorner,
    handleDeleteFrame,
    resetAllPanels,
    rotateSelected,
    duplicateSelected,
    deleteSelected,
  });

  const updateSelected = useCallback(
    (patch: Partial<Omit<BuilderComponent, "id" | "type">>, record?: boolean) => {
      if (selectedIds.length !== 1) return;
      const component = componentById(sceneRef.current.components, selectedIds[0]);
      api.updateComponent(selectedIds[0], patch.orientation && component && canAim(component)
        ? { ...patch, ...(component.type === "periscope" ? { free: true as const } : { aim: undefined, free: true as const }) }
        : patch, record);
    },
    [api, selectedIds],
  );

  // A click on the table's beams picks the nearest; clicking the same spot
  // again moves on to the next beam there, for beams that overlap.
  const beamPickRef = useRef<BeamPick | null>(null);
  const handleBeamClick = useCallback(
    (ids: string[], event: PointerEvent) => {
      if (ids.length === 0 || holdingRef.current) return;
      const reach = reachFromBeamPx(event.pointerType);
      if (reach > 0 && pressPartNear(event, reach)) return;
      const pick = pickBeam(beamPickRef.current, ids, event.clientX, event.clientY);
      beamPickRef.current = pick;
      const id = pick.ids[pick.index];
      if (editMode.kind === "add-stops" && editMode.beamId !== id) endMode();
      setSelectedBeamId(id);
      setSelection([]);
      setSelectedConnectionId(null);
      setSelectedFrameId(null);
      const beam = sceneRef.current.beams.find((entry) => entry.id === id);
      if (beam && ids.length > 1) {
        announce(`${beamDisplayName(beam)}: beam ${pick.index + 1} of ${ids.length} here. Click again for the next.`);
      }
    },
    [announce, editMode, endMode, pressPartNear],
  );

  const handleSelectBeam = useCallback((id: string) => {
    const next = selectedBeamId === id ? null : id;
    if (editMode.kind === "add-stops" && next !== editMode.beamId) endMode();
    setSelectedBeamId(next);
    setSelection([]);
    setSelectedConnectionId(null);
    setSelectedFrameId(null);
  }, [editMode, endMode, selectedBeamId]);

  const handlePinRoute = useCallback((route: LightRoute) => {
    if (route.path.length < 2) return;
    const source = componentById(sceneRef.current.components, route.laserId);
    const end = route.endId && componentById(sceneRef.current.components, route.endId);
    const label = `${source ? componentDisplayName(source) : route.laserId} → ${end ? componentDisplayName(end) : "open light"}`;
    const id = api.addBeam(route.path, BEAM_COLORS[sceneRef.current.beams.length % BEAM_COLORS.length], label, false, true, route.harmonic ? { harmonic: route.harmonic } : {});
    if (id) {
      setSelectedBeamId(id);
      announce("Route pinned.");
    }
  }, [api, announce]);

  // under Beam drawing v2 a branch's first override saves it as a Beam, in one undo step
  const handleBranchOverride = useCallback((route: LightRoute, patch: Partial<Omit<Beam, "id">>, record = true) => {
    if (route.beam) {
      api.updateBeam(route.beam.id, patch, record);
      return;
    }
    const id = api.addBeam(route.path, lightColorOf(sceneRef.current.components, route.segments.at(-1)?.lightFromId ?? route.laserId), undefined, false, true, { ...patch, ...(route.harmonic ? { harmonic: route.harmonic } : {}) });
    if (id) setSelectedBeamId(id);
  }, [api]);

  const handleBranchReset = useCallback((route: LightRoute) => {
    if (!route.beam) return;
    api.deleteBeam(route.beam.id);
    setSelectedBeamId(branchSelectionId({ ...route, beam: null }));
    announce("Branch reset to the laser's light. ⌘Z undoes.");
  }, [api, announce]);

  const handleToggleLaser = useCallback((laserId: string) => {
    const laser = componentById(sceneRef.current.components, laserId);
    if (!laser) return;
    const off = laser.on !== false;
    api.updateComponent(laserId, { on: off ? false : undefined });
    announce(`${componentDisplayName(laser)} switched ${off ? "off" : "on"}. ⌘Z undoes.`);
  }, [api, announce]);

  const handleUnpinRoute = useCallback((id: string) => {
    api.deleteBeam(id);
    setSelectedBeamId((current) => current === id ? null : current);
    if (editMode.kind === "add-stops" && editMode.beamId === id) endMode();
    announce("Route unpinned. ⌘Z undoes.");
  }, [api, announce, editMode, endMode]);

  const pendingPart = pendingPlaceId === null ? undefined : componentById(scene.components, pendingPlaceId);

  return (
    <div className={`builderWorkspace${layout === "computer" ? "" : ` is-touch is-${layout}`}${quality === "full" ? " is-glass" : ""}`} style={layout === "tablet" ? TABLET_SIZES : undefined}>
      <div
        ref={hostRef}
        className={`builderCanvasHost${targetLook ? " is-targetLook" : ""}${editMode.kind !== "idle" && editMode.kind !== "group-pick" ? " is-picking" : ""}`}
        style={{ "--label-scale": scene.labelScale ?? 1 } as CSSProperties}
      >
        <BuilderCanvas
          components={scene.components}
          beams={shownBeams}
          trace={trace}
          connections={scene.connections}
          frames={scene.frames}
          groups={scene.groups}
          outlinedGroup={scene.groups.find((group) => group.id === hoveredGroupId) ?? null}
          palette={palette}
          lighting={lighting}
          quality={exporting ? "full" : quality}
          onSlowView={palette.theme !== "blueprint" && autoQuality && quality === "full" ? handleSlowView : undefined}
          selection={selectedIds}
          selectedBeamId={selectedBeamId}
          hoveredRouteId={hoveredRouteId}
          ghostBeamId={ghostBeamId}
          selectedConnectionId={selectedConnection?.id ?? null}
          selectedFrameId={selectedFrame?.id ?? null}
          ghostFrameId={ghostFrameId}
          framesInteractive={editMode.kind === "idle" || editMode.kind === "group-pick"}
          beamsInteractive={editMode.kind === "idle" || editMode.kind === "group-pick"}
          onBeamClick={handleBeamClick}
          frameDraft={
            drawingView && { ...drawingView, color: FRAME_COLORS[scene.frames.length % FRAME_COLORS.length] }
          }
          hoveredId={hoveredId ?? hoveredLaserRowId}
          // the part a connection leaves from carries the "1" badge until the second click
          beamDraft={connectDraft?.from ? [connectDraft.from] : beamDraft}
          showLabels={showLabels}
          showDistances={showDistances}
          showGrid={showGrid}
          showPosts={showPosts}
          showMonitors={showMonitors}
          sketchRoutes={sketchRoutes}
          beamsV2={beamsV2}
          targetLook={targetLook}
          beamSize={scene.beamSize ?? DEFAULT_BEAM_SIZE}
          view={view}
          fitToken={fitToken}
          touchInsets={touchInsets}
          placeIsland={layout !== "phone"}
          dragging={dragging}
          snapGuide={snapGuide}
          onSurfaceClick={handleSurfaceClick}
          onPressNearSelected={pressNearSelected}
          onPartPress={pressPart}
          onSurfaceDrag={handleSurfaceDrag}
          onComponentPointerDown={handleComponentPointerDown}
          onComponentHover={handleComponentHover}
          rotationHandle={rotationHandle}
          onRotationHandlePointerDown={handleRotationHandlePointerDown}
          placeGhost={placeGhost}
          pendingPlaceId={pendingPlaceId}
          onPlacePending={placePending}
          onCancelPending={cancelPending}
          onFlipPending={pendingPart && canAim(pendingPart) ? () => api.flipAim(pendingPart.id) : undefined}
          stageHandle={stageHandle}
          onStageHandlePointerDown={handleStageHandlePointerDown}
          onToggleLaser={handleToggleLaser}
          onConnectionPointerDown={handleConnectionPointerDown}
          onFramePointerDown={handleFramePointerDown}
          onCanvasReady={handleCanvasReady}
        />
        <BoxSelect
          hostRef={hostRef}
          enabled={editMode.kind === "idle" || editMode.kind === "group-pick" || editMode.kind === "select-more"}
          plain={editMode.kind === "group-pick"}
          onClick={togglePointedPart}
          onBox={selectInBox}
          pressClaimed={pressClaimed}
          onHold={(holding) => {
            holdingRef.current = holding;
            // a finger resting beside the selected part is on bare table: it draws a box, not a drag
            if (holding && dragRef.current?.fromBeside) {
              dragRef.current = null;
              setDragging(false);
            }
          }}
        />
      </div>

      <DragReadoutBadge readout={dragReadout} />

      <BuilderHud
        layout={layout}
        onCover={setCover}
        pendingPlace={pendingPlaceId !== null ? { onPlace: placePending, onCancel: cancelPending } : null}
        onPullPart={(type, symbol) => enterMode({ kind: "place", type, symbol: symbol ?? null })}
        onNudgeSelected={nudgeSelected}
        components={scene.components}
        dragging={dragging}
        beams={shownBeams}
        trace={trace}
        frames={scene.frames}
        selected={selectedComponents}
        selectedBeam={selectedBeam}
        selectedBranch={branch}
        onBranchOverride={handleBranchOverride}
        onBranchReset={handleBranchReset}
        selectedFrame={selectedFrame}
        focusFrameLabel={selectedFrame !== null && selectedFrame.id === labelFocusId}
        onFrameLabelFocused={() => setLabelFocusId(null)}
        selectedConnection={selectedConnection}
        connectDraft={connectDraft}
        placingType={placingType}
        placingSymbol={placingSymbol}
        trayOpen={trayOpen}
        beamMode={beamMode}
        drawingFrame={drawing !== null}
        frameCorners={drawing?.corners.length ?? 0}
        addingStops={addingStops}
        beamDraft={beamDraft}
        beamColor={beamColor}
        showLabels={showLabels}
        showDistances={showDistances}
        showGrid={showGrid}
        showPosts={showPosts}
        showMonitors={showMonitors}
        lighting={lighting}
        labelScale={scene.labelScale ?? 1}
        view={view}
        canUndo={api.canUndo}
        canRedo={api.canRedo}
        status={status}
        emptyClicks={emptyClicks}
        onToggleTray={() => {
          if (editMode.kind === "group-pick") endMode();
          setTrayOpen((open) => !open);
        }}
        onPickType={(type, symbol) => {
          if (layout !== "computer") {
            placePickedPart(type, symbol ?? null);
            return;
          }
          // the panel stays open, so a run of parts goes down without reopening it
          enterMode({ kind: "place", type, symbol: symbol ?? null });
        }}
        onDropPart={dropPickedPart}
        onCloseTray={() => setTrayOpen(false)}
        onCancelPlace={endMode}
        onDeselect={() => {
          if (editMode.kind === "add-stops" || editMode.kind === "aim-pick") endMode();
          setSelection([]);
          setSelectedBeamId(null);
          setSelectedFrameId(null);
          setSelectedConnectionId(null);
        }}
        onUpdateSelected={updateSelected}
        onUpdateComponent={api.updateComponent}
        onSelectComponent={(id) => {
          if (editMode.kind === "aim-pick") endMode();
          setSelection([id]);
          setSelectedBeamId(null);
          setSelectedFrameId(null);
          setSelectedConnectionId(null);
        }}
        onRotateSelected={rotateSelected}
        upgradeMessage={upgradeStatus}
        aimStatuses={aimStatuses}
        onSetAim={(id, targetId) => {
          api.setAim(id, targetId);
          if (editMode.kind === "aim-pick") endMode();
        }}
        aimPickId={editMode.kind === "aim-pick" ? editMode.aimerId : null}
        onPickAim={(id) => {
          if (editMode.kind === "aim-pick" && editMode.aimerId === id) endMode();
          else {
            enterMode({ kind: "aim-pick", aimerId: id });
            announce("Pick a Component on the table. Esc cancels.");
          }
        }}
        onFlipAim={api.flipAim}
        onSnapAim={api.snapAim}
        onDuplicateSelected={duplicateSelected}
        onDeleteSelected={deleteSelected}
        onSetSelectedHeight={(height) => api.setComponentsHeight(selectedIds, height)}
        onSetSelectedMountColor={(color) => api.setMountColor(selectedIds, color)}
        onSetStageMount={(opticId, stageId) => {
          api.setStageMount(opticId, stageId);
          const optic = componentById(sceneRef.current.components, opticId);
          const stage = stageId && componentById(sceneRef.current.components, stageId);
          if (optic) announce(stage ? `${componentDisplayName(optic)} mounted on ${componentDisplayName(stage)}.` : `${componentDisplayName(optic)} detached from its stage.`);
        }}
        onStartBeam={startBeam}
        onFinishBeam={finishBeam}
        onCancelBeam={cancelBeam}
        onUndoBeamStep={undoBeamStep}
        onBeamColorChange={(color) => setEditMode((current) => current.kind === "beam" ? { ...current, color, colorSet: true } : current)}
        onStartConnect={startConnect}
        onCancelConnect={cancelConnect}
        onConnectKindChange={(kind) => setEditMode((current) => current.kind === "connection" ? { ...current, draft: { ...current.draft, kind } } : current)}
        onUpdateConnection={api.updateConnection}
        onDeleteConnection={(id) => {
          api.deleteConnection(id);
          setSelectedConnectionId(null);
        }}
        onSelectBeam={handleSelectBeam}
        onPinRoute={handlePinRoute}
        onUnpinRoute={handleUnpinRoute}
        onHoverRoute={setHoveredRouteId}
        onHoverLaser={setHoveredLaserRowId}
        onToggleLaser={handleToggleLaser}
        onToggleAddStops={() => {
          if (editMode.kind === "add-stops") endMode();
          else if (selectedBeam) enterMode({ kind: "add-stops", beamId: selectedBeam.id });
        }}
        onUpdateBeam={api.updateBeam}
        onCheckpoint={() => api.commitCheckpoint(sceneRef.current)}
        onDeleteBeam={handleDeleteBeam}
        onSetBeamHidden={handleSetBeamHidden}
        onStartFrame={startFrame}
        onCancelFrame={cancelFrame}
        onFinishFrame={finishFrame}
        onUndoFrameCorner={undoFrameCorner}
        onSelectFrame={handleSelectFrame}
        onUpdateFrame={api.updateFrame}
        onDeleteFrame={handleDeleteFrame}
        onMoveFrame={handleMoveFrame}
        onSetFrameHidden={handleSetFrameHidden}
        groups={scene.groups}
        renamingGroupId={renamingGroupId}
        onSelectGroup={handleSelectGroup}
        onHoverGroup={setHoveredGroupId}
        onRenameGroupStart={setRenamingGroupId}
        onRenameGroup={handleRenameGroup}
        onSetGroupColor={(id, color) => api.setGroupColor(id, color, false)}
        onSetGroupHidden={handleSetGroupHidden}
        onDeleteGroup={handleDeleteGroup}
        onGroupSelected={groupSelected}
        groupMode={groupMode}
        selectMore={selectMore}
        onToggleSelectMore={toggleSelectMore}
        onStartGroupMode={startGroupMode}
        onFinishGroupMode={finishGrouping}
        onExportGroup={handleExportGroup}
        onImport={handleImport}
        importChoice={pendingImport && { names: pendingImport.names }}
        onImportChoice={handleImportChoice}
        shareChoice={pendingShare !== null}
        onShareChoice={handleShareChoice}
        getShareUrl={getShareUrl}
        onCopyLink={handleCopyLink}
        onSetGroupMembership={handleSetGroupMembership}
        onToggleLabels={() => setShowLabels((current) => !current)}
        onToggleDistances={() => setShowDistances((current) => !current)}
        onToggleGrid={() => setShowGrid((current) => !current)}
        onTogglePosts={() => setShowPosts((current) => !current)}
        onToggleMonitors={() => setShowMonitors((current) => !current)}
        onLightingChange={(patch) => setLighting((current) => ({ ...current, ...patch }))}
        onLabelScaleChange={(scale) => api.setLabelScale(scale, false)}
        beamsV2={beamsV2}
        beamSize={scene.beamSize ?? DEFAULT_BEAM_SIZE}
        onBeamSizeChange={(size) => api.setBeamSize(size, false)}
        onViewChange={(next) => {
          // pressing the view you are already on still snaps back from an orbit
          setView(next);
          setFitToken((token) => token + 1);
        }}
        onFit={() => setFitToken((token) => token + 1)}
        keyScheme={keyScheme}
        onKeyScheme={chooseKeyScheme}
        onToggleMode={() => setMode(getMode() === "dark" ? "light" : "dark")}
        quality={quality}
        onToggleQuality={toggleQuality}
        onUndo={api.undo}
        onRedo={api.redo}
        onSave={handleSave}
        scene={scene}
        onApplyScene={handleApplyScene}
        onExportPng={handleExportPng}
        onCopyBrief={handleCopyBrief}
        onDownloadBrief={handleDownloadBrief}
        onResetExample={() => {
          api.resetToExample();
          endMode();
          setSelection([]);
          setSelectedBeamId(null);
          setSelectedConnectionId(null);
          setSelectedFrameId(null);
          announce("Example loaded. ⌘Z undoes.");
        }}
        onClear={() => {
          api.clearScene();
          endMode();
          setSelection([]);
          setSelectedBeamId(null);
          setSelectedFrameId(null);
          setSelectedConnectionId(null);
          announce("Table cleared. ⌘Z undoes.");
        }}
        onResetPanels={resetAllPanels}
      />
    </div>
  );
}
