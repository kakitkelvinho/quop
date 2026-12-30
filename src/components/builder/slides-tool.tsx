"use client";

import Link from "next/link";
import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { DEFAULT_BEAM_SIZE } from "@/components/builder/beam-drawing";
import { effectiveBeams } from "@/components/builder/beam-branches";
import BuilderCanvas, { type BuilderCanvasProps } from "@/components/builder/builder-canvas";
import { Icon, IconButton } from "@/components/builder/builder-icons";
import { type GraphicsQuality, readStoredQuality } from "@/components/builder/graphics-quality";
import { ShareChoiceDialog } from "@/components/builder/hud-dialogs";
import { DEFAULT_LIGHTING, useScenePalette, withTargetLook } from "@/components/builder/scene-theme";
import { downloadSetup, setupFileName } from "@/components/builder/setup-export";
import { ShareMenu } from "@/components/builder/share-menu";
import { editedSlide, type Size, slideMarginPx, slideUnitPx } from "@/components/builder/slide-layout";
import { EditableTexts, nudgedPlace, SlideTexts, type TextPlace } from "@/components/builder/slide-texts";
import { insertSlide, moveSlide, newSlide, newText, SLIDE_LIMIT, steppedSize, updateSlide, updateText } from "@/components/builder/slides";
import type { SlideCameraHandle } from "@/components/builder/slide-camera";
import { LayoutMenu, ModeMenu, ThemeMenu } from "@/components/builder/status-pickers";
import { SlideStrip } from "@/components/builder/slide-strip";
import { ProgressRing, SlidesPresenter } from "@/components/builder/slides-presenter";
import { Act, StatusToast } from "@/components/builder/touch-controls";
import { traceScene } from "@/components/builder/trace-scene";
import type { BuilderSceneData, Slide, SlideLayout, SlideText, SlideView } from "@/components/builder/types";
import { isTypingTarget } from "@/components/builder/typing-target";
import { useBuilderScene } from "@/components/builder/use-builder-scene";
import { useControlsLayout } from "@/components/builder/use-controls-layout";
import { arrive, useShareLinks } from "@/components/builder/use-share-links";

/** What the buttons over and under the slide take of the screen (slides.css). */
const TOP_PX = 62;
const GAP_PX = 8;
const WIDE_SCREEN_PX = 760;
const LOW_SCREEN_PX = 480;
/** The computer's: the buttons over the slide, the status bar under it, and the strip that opens into the tray of slides. */
const DESK_TOP_PX = 70;
const DESK_BAR_PX = 52;
const STRIP_PX = 26;
const TRAY_PX = 112;
const TRAY_CLOSE_MS = 250;
const RING_SIZE = 29;
/** Below this the number can't be read, as on the small slide being edited on a phone. */
const RING_MIN_PX = 18;
/** How large the parts' names are on a slide, as a multiple of their size on the Tabletop, to be read from the back of a room. */
const LABEL_SIZE = 1.6;
const NUDGE_PX = 10;
const FINE_NUDGE_PX = 1;
const NO_SLIDES: Slide[] = [];
/** A drag this long over a locked view was meant to turn it. */
const LOCKED_DRAG_PX = 8;

const nothing = () => {};
/** Slides only shows the table, so the canvas has nothing to pick, place or drag. */
const LOOK_ONLY = {
  outlinedGroup: null, selection: [], selectedBeamId: null, ghostBeamId: null, selectedConnectionId: null,
  selectedFrameId: null, ghostFrameId: null, framesInteractive: false, beamsInteractive: false, onBeamClick: nothing, frameDraft: null,
  hoveredId: null, beamDraft: [], showDistances: false, showGrid: false, showPosts: true, showMonitors: true,
  sketchRoutes: [], view: "iso", fitToken: 0, touchInsets: null, placeIsland: false, dragging: false,
  snapGuide: null, onSurfaceClick: nothing, onPressNearSelected: () => false, onPartPress: nothing, onSurfaceDrag: nothing,
  onComponentPointerDown: nothing, onComponentHover: nothing, rotationHandle: null, onRotationHandlePointerDown: nothing, placeGhost: null,
  pendingPlaceId: null, onPlacePending: nothing, onCancelPending: nothing, stageHandle: null, onStageHandlePointerDown: nothing,
  onToggleLaser: nothing, onConnectionPointerDown: nothing, onFramePointerDown: nothing, onCanvasReady: nothing,
  lighting: DEFAULT_LIGHTING,
} satisfies Partial<BuilderCanvasProps>;

/** A choice this browser remembers, off until it is made. */
function useStoredFlag(key: string) {
  const [on, setOn] = useState(() => {
    try {
      return window.localStorage.getItem(key) === "on";
    } catch {
      return false;
    }
  });
  const choose = (next: boolean) => {
    setOn(next);
    try {
      window.localStorage.setItem(key, next ? "on" : "off");
    } catch {
      // private mode: the choice lasts until the page is closed
    }
  };
  return [on, choose] as const;
}

function SlidesTool() {
  const [arrival] = useState(arrive);
  const api = useBuilderScene(arrival.open, "setup");
  const [openingScene] = useState(api.scene);
  const sceneRef = useRef(api.scene);
  useEffect(() => {
    sceneRef.current = api.scene;
  }, [api.scene]);
  const [status, setStatus] = useState<string | null>(null);
  const announce = useCallback((message: string) => {
    setStatus(message);
    window.setTimeout(() => setStatus((current) => (current === message ? null : current)), 4000);
  }, []);
  const { replaceScene } = api;
  const applyScene = useCallback((next: BuilderSceneData, message: string) => {
    replaceScene(next);
    announce(message);
  }, [announce, replaceScene]);
  const { pendingShare, handleShareChoice, getShareUrl, handleCopyLink } = useShareLinks({ arrival, openingScene, sceneRef, announce, applyScene });

  const [index, setIndex] = useState(0);
  // a link to a talk opens it as one. It shows at once even when the table holds other work, which is only asked about after it
  const [presenting, setPresenting] = useState(() => Boolean((arrival.open ?? arrival.ask)?.slides));
  const [lastShare, setLastShare] = useState(pendingShare);
  if (pendingShare !== lastShare) {
    setLastShare(pendingShare);
    if (pendingShare?.slides) {
      setIndex(0);
      setPresenting(true);
    }
  }
  const scene = presenting && pendingShare ? pendingShare : api.scene;
  const slides = scene.slides ?? NO_SLIDES;
  // an undo may have taken away the slide on screen
  const shownIndex = Math.min(index, slides.length - 1);
  const slide = slides[shownIndex] as Slide | undefined;
  // a talk opens on words
  const layout: SlideLayout = slide?.layout ?? "words";
  const wordsOnly = layout === "words";

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** the camera is in hand: the pointer turns the view, which is saved to the slide, and leaves the texts alone */
  const [steering, setSteering] = useState(false);
  /** where a hand tried to turn the locked view, px on the slide: the button that unlocks it shows there */
  const [lockedAt, setLockedAt] = useState<{ x: number; y: number } | null>(null);
  /** a text that has no words yet: it joins the slide with its first ones */
  const [draft, setDraft] = useState<SlideText | null>(null);
  const [returns, setReturns] = useState(0);
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const texts = useMemo(() => [...(slide?.texts ?? []), ...(draft ? [draft] : [])], [slide, draft]);
  const selected = texts.find((text) => text.id === selectedId);

  const rootRef = useRef<HTMLDivElement>(null);
  const [screen, setScreen] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const root = rootRef.current!;
    const measure = () => setScreen({ width: root.clientWidth, height: root.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  const wide = (screen?.width ?? 0) >= WIDE_SCREEN_PX;
  const barPx = (screen?.height ?? 0) < LOW_SCREEN_PX ? 52 : 68;
  const desk = useControlsLayout() === "computer";
  const [showLabels, setShowLabels] = useStoredFlag("quop.slides.labels");
  const [trayPinned, setTrayPinned] = useStoredFlag("quop.slides.tray");
  const [trayHovered, setTrayHovered] = useState(false);
  const trayTimer = useRef(0);
  const footPx = desk ? DESK_BAR_PX + STRIP_PX + (trayPinned ? TRAY_PX : 0) : (wide ? barPx : 2 * barPx + GAP_PX) + 2 * GAP_PX;
  const stage = useMemo(() => {
    if (!screen) return null;
    return presenting ? { left: 0, top: 0, ...screen } : editedSlide(screen, desk ? DESK_TOP_PX : TOP_PX, footPx, GAP_PX);
  }, [screen, presenting, footPx, desk]);

  const palette = withTargetLook(useScenePalette());
  const { theme, mode } = palette;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the palette is made anew on every render, and changes only with these
  const steadyPalette = useMemo(() => palette, [theme, mode, palette.accent]);
  const [quality] = useState<GraphicsQuality>(() => readStoredQuality() ?? "full");
  const trace = useMemo(() => traceScene(scene), [scene]);
  const beams = useMemo(() => effectiveBeams(scene.beams), [scene.beams]);

  // null until the canvas is up, and Add slide waits for it
  const [camera, setCamera] = useState<SlideCameraHandle | null>(null);
  const onPhoto = useCallback((id: string, url: string) => setPhotos((current) => ({ ...current, [id]: url })), []);

  const letGo = useCallback(() => {
    setSteering(false);
    setLockedAt(null);
    setSelectedId(null);
    setEditingId(null);
    setDraft(null);
  }, []);

  const { editSlides } = api;
  const saveTurn = (view: SlideView) => {
    if (slide) editSlides((current) => updateSlide(current, slide.id, (kept) => ({ ...kept, view })));
  };

  const goTo = useCallback((to: number) => {
    camera?.settle();
    letGo();
    setIndex(to);
    setReturns((count) => count + 1);
  }, [camera, letGo]);

  const addSlide = () => {
    if (!camera) return null;
    camera.settle();
    const view = camera.view();
    const at = slides.length ? shownIndex + 1 : 0;
    const added = newSlide(view, slides.length ? "setup" : "words");
    letGo();
    editSlides((current) => insertSlide(current, added, at));
    setIndex(at);
    return added;
  };
  const typeInto = (into: Slide | null | undefined) => {
    const text = into && newText(into);
    if (!text) return;
    setDraft(text);
    setSelectedId(text.id);
    setEditingId(text.id);
  };
  const changeLayout = (next: SlideLayout) => {
    camera?.settle();
    letGo();
    if (slide && slide.layout !== next) editSlides((current) => updateSlide(current, slide.id, (kept) => ({ ...kept, layout: next })));
  };
  const deleteSlide = useCallback((at = shownIndex) => {
    const gone = slides[at];
    if (!gone) return;
    camera?.settle();
    letGo();
    editSlides((current) => current.filter(({ id }) => id !== gone.id));
    setIndex(Math.max(0, Math.min(at < shownIndex ? shownIndex - 1 : shownIndex, slides.length - 2)));
    announce("Slide deleted. ⌘Z undoes.");
  }, [camera, letGo, editSlides, shownIndex, slides, announce]);
  const dragSlide = (from: number, to: number) => {
    if (to < 0 || to >= slides.length) return;
    camera?.settle();
    letGo();
    editSlides((current) => moveSlide(current, from, to));
    setIndex(to);
  };

  const steer = useCallback((next: boolean) => {
    camera?.settle();
    letGo();
    setSteering(next);
  }, [camera, letGo]);

  const lockedDrag = useRef<{ x: number; y: number } | null>(null);
  const offerCamera = (event: { clientX: number; clientY: number; currentTarget: HTMLElement }) => {
    if (!slide || wordsOnly) return;
    const { left, top } = event.currentTarget.getBoundingClientRect();
    setLockedAt({ x: event.clientX - left, y: event.clientY - top });
  };
  const steerSlide = (at: number) => {
    const isOn = steering && at === shownIndex;
    if (at !== shownIndex) goTo(at);
    steer(!isOn);
  };

  const addText = () => {
    camera?.settle();
    letGo();
    typeInto(slide);
  };
  const changeText = useCallback((id: string, patch: Partial<Omit<SlideText, "id">>) => {
    if (slide) editSlides((current) => updateSlide(current, slide.id, (kept) => updateText(kept, id, patch)));
  }, [editSlides, slide]);
  const deleteText = useCallback((id: string) => {
    if (!slide) return;
    editSlides((current) => updateSlide(current, slide.id, (kept) => ({ ...kept, texts: kept.texts.filter((text) => text.id !== id) })));
    setSelectedId(null);
  }, [editSlides, slide]);
  const resizeText = (direction: 1 | -1) => {
    if (selected) changeText(selected.id, { size: steppedSize(selected.size, direction) });
  };
  const finishWords = (id: string, words: string) => {
    setEditingId((current) => (current === id ? null : current));
    if (draft?.id === id) {
      setDraft(null);
      if (words.trim() && slide) editSlides((current) => updateSlide(current, slide.id, (kept) => ({ ...kept, texts: [...kept.texts, { ...draft, text: words }] })));
      else setSelectedId(null);
    } else if (!words.trim()) deleteText(id);
    else if (words !== slide?.texts.find((text) => text.id === id)?.text) changeText(id, { text: words });
  };

  const present = () => {
    camera?.settle();
    letGo();
    setPresenting(true);
    // iPhones have no full screen for a page, and a refusal still leaves the talk in the window
    void rootRef.current?.requestFullscreen?.().catch(() => {});
  };
  const stopPresenting = useCallback(() => {
    setPresenting(false);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }, []);

  const { undo: undoEdit, redo } = api;
  const undo = useCallback(() => {
    camera?.settle();
    undoEdit();
  }, [camera, undoEdit]);
  useEffect(() => {
    if (presenting) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (isTypingTarget(event.target) || pendingShare) return;
      const { key } = event;
      const command = event.metaKey || event.ctrlKey;
      const nudgePx = event.shiftKey ? FINE_NUDGE_PX : NUDGE_PX;
      const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[key];
      if (command && key.toLowerCase() === "z") (event.shiftKey ? redo : undo)();
      else if (command && key.toLowerCase() === "y") redo();
      else if (command || event.altKey) return;
      else if (selected && (key === "Delete" || key === "Backspace")) deleteText(selected.id);
      else if (slide && (key === "Delete" || key === "Backspace")) deleteSlide();
      else if (selected && key === "Enter" && !(event.target instanceof HTMLButtonElement)) setEditingId(selected.id);
      else if (steering && (key === "Escape" || key === "Enter") && !(key === "Enter" && event.target instanceof HTMLButtonElement)) steer(false);
      else if ((selected || lockedAt) && key === "Escape") letGo();
      else if (selected && arrow && stage) {
        const element = rootRef.current?.querySelector(`[data-text-id="${CSS.escape(selected.id)}"]`);
        if (element) changeText(selected.id, nudgedPlace(selected, element, stage, arrow[0] * nudgePx, arrow[1] * nudgePx));
      } else if (!selected && (key === "ArrowRight" || key === "PageDown") && shownIndex < slides.length - 1) goTo(shownIndex + 1);
      else if (!selected && (key === "ArrowLeft" || key === "PageUp") && shownIndex > 0) goTo(shownIndex - 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [presenting, pendingShare, undo, redo, slide, steering, steer, lockedAt, selected, deleteText, deleteSlide, letGo, changeText, stage, shownIndex, slides.length, goTo]);

  const thumbHeightPx = (desk ? TRAY_PX - 24 : barPx) - 4;
  const thumb: Size = { width: stage ? (thumbHeightPx * stage.width) / stage.height : 0, height: thumbHeightPx };
  const unit = stage ? slideUnitPx(stage) : 1;

  const share = <ShareMenu getShareUrl={getShareUrl} onCopyLink={handleCopyLink} onDownload={() => downloadSetup(api.scene, setupFileName("json"))} />;

  return (
    <div
      ref={rootRef}
      className={`builderWorkspace slidesTool${desk ? " is-desk" : " is-touch"}${quality === "full" ? " is-glass" : ""}${presenting ? " is-presenting" : ""}${wide ? " is-wide" : ""}`}
      style={{ "--slide-ground": `radial-gradient(farthest-corner, ${palette.backdrop.join()})`, "--phone-bar-height": `${desk ? thumbHeightPx + 4 : barPx}px`, "--strip-height": `${STRIP_PX}px`, "--tray-height": `${TRAY_PX}px` } as CSSProperties}
      onPointerDownCapture={(event) => {
        // a press anywhere else ends typing before it acts: Safari leaves the field focused when a button is
        // pressed, and a press on the table takes the field away with its words
        const field = document.activeElement;
        if (field instanceof HTMLElement && field.isContentEditable && !field.contains(event.target as Node)) field.blur();
      }}
    >
      {stage ? (
        <div
          className={`builderCanvasHost is-targetLook slideStage${steering && !presenting ? " is-steering" : ""}${wordsOnly ? " is-words" : ""}`}
          role="group"
          aria-label={slide ? `Slide ${shownIndex + 1}` : "The setup on your Tabletop"}
          style={{ ...stage, right: "auto", bottom: "auto", "--label-scale": scene.labelScale ?? 1, "--zoom-scale": LABEL_SIZE * unit } as CSSProperties}
          onPointerDown={(event) => {
            if (steering || !(event.target instanceof HTMLCanvasElement)) return;
            letGo();
            lockedDrag.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerMove={(event) => {
            const from = lockedDrag.current;
            if (!from || !event.buttons || Math.hypot(event.clientX - from.x, event.clientY - from.y) < LOCKED_DRAG_PX) return;
            lockedDrag.current = null;
            offerCamera(event);
          }}
          onPointerUp={() => {
            lockedDrag.current = null;
          }}
          onWheel={(event) => {
            if (!steering && !presenting && !lockedAt) offerCamera(event);
          }}
          onContextMenu={(event) => event.preventDefault()}
        >
          <BuilderCanvas
            {...LOOK_ONLY}
            showLabels={showLabels}
            components={scene.components}
            beams={beams}
            trace={trace}
            connections={scene.connections}
            frames={scene.frames}
            groups={scene.groups}
            palette={steadyPalette}
            quality={quality}
            beamSize={scene.beamSize ?? DEFAULT_BEAM_SIZE}
            slideCamera={{ view: slide?.view ?? null, hidden: wordsOnly, returns, steerable: steering && !presenting, presenting, onTurned: saveTurn, slides, onPhoto, onReady: setCamera }}
          />
          {slide ? (
            <div className="slideOver" key={slide.id}>
              {presenting || steering ? <SlideTexts texts={slide.texts} slide={stage} /> : (
                <EditableTexts
                  texts={texts}
                  slide={stage}
                  selectedId={selectedId}
                  editingId={editingId}
                  onSelect={setSelectedId}
                  onEdit={(id) => {
                    setSelectedId(id);
                    setEditingId(id);
                  }}
                  onPlace={(id, place: TextPlace) => changeText(id, place)}
                  onWords={finishWords}
                />
              )}
            </div>
          ) : (
            <button type="button" className="slidesOpening" disabled={!camera} onClick={() => typeInto(addSlide())}>Add a title</button>
          )}
          {lockedAt && !presenting ? (
            <button type="button" className="slideAsk" style={{ left: `clamp(100px, ${lockedAt.x}px, 100% - 100px)`, top: `clamp(30px, ${lockedAt.y - 40}px, 100% - 30px)` }} onClick={() => steer(true)}>
              <Icon name="viewCamera" size={18} /> Move the camera
            </button>
          ) : null}
          {desk && steering && !presenting ? <button type="button" className="slideAsk slideAsk--done" onClick={() => steer(false)}>Done</button> : null}
          {slide ? (
            <div className="slideCorner" style={{ right: slideMarginPx(stage) / 2, bottom: slideMarginPx(stage) / 2 }}>
              <ProgressRing index={shownIndex} count={slides.length} sizePx={Math.max(RING_MIN_PX, RING_SIZE * unit)} />
            </div>
          ) : null}
        </div>
      ) : null}

      {presenting ? (
        <SlidesPresenter index={shownIndex} count={slides.length} rootRef={rootRef} onGo={setIndex} onClose={stopPresenting} />
      ) : (
        <>
          {desk ? <>
            <div className="builderHud__topLeft">
              <div className="builderIsland builderHud__file">
                <Link className="slidesMark" href="/" title="Home"><span className="builderBrand__mark">QUOP</span></Link>
              </div>
              <div className="builderIsland builderHud__add">
                <button type="button" className="builderIconBtn" aria-label="Add text" title="Add text" disabled={!slide} onClick={addText}><Icon name="add" /></button>
              </div>
              <div className="builderIsland builderHud__add">
                <LayoutMenu layout={layout} disabled={!slide} onChange={changeLayout} />
              </div>
              <div className="builderIsland builderHud__history" role="toolbar" aria-label="Undo, redo">
                <IconButton icon="undo" label="Undo (⌘Z)" onClick={undo} disabled={!api.canUndo} />
                <IconButton icon="redo" label="Redo (⇧⌘Z)" onClick={redo} disabled={!api.canRedo} />
              </div>
            </div>
            <div className="builderHud__topRight">
              <div className="builderIsland">
                <IconButton icon="labels" label={showLabels ? "Hide the parts' names" : "Show the parts' names"} active={showLabels} onClick={() => setShowLabels(!showLabels)} />
              </div>
              <div className="builderIsland">{share}</div>
            </div>
            <div className={`slidesFoot${trayPinned ? " is-pinned" : ""}`}>
              <div className="builderStatusBar" role="toolbar" aria-label="Slides status">
                <ModeMenu mode="slides" />
                {steering ? <div className="builderStatusBar__mode"><strong>Camera</strong><span className="builderStatusBar__hints"><span><kbd>Drag</kbd> move</span><span><kbd>Shift + drag</kbd> turn</span><span><kbd>Scroll</kbd> zoom</span><span><kbd>Esc</kbd> done</span></span></div> : null}
                {selected && !editingId ? <div className="builderStatusBar__mode"><strong>Text</strong><span className="builderStatusBar__hints"><span><kbd>Click</kbd> type</span><span><kbd>⌫</kbd> delete</span><span><kbd>Esc</kbd> let go</span></span></div> : null}
                <span className="builderStatusBar__message" role="status">{status}</span>
                <span className="slidesFoot__gap" />
                <button type="button" className="slidesFoot__present" aria-label="Present" title="Present from this slide" disabled={!slide} onClick={present}>
                  <Icon name="play" size={16} /> Present
                </button>
              </div>
              <div
                className={`slidesDock${trayPinned || trayHovered ? " is-open" : ""}`}
                onPointerEnter={(event) => {
                  window.clearTimeout(trayTimer.current);
                  if (event.pointerType === "mouse") setTrayHovered(true);
                }}
                onPointerLeave={() => {
                  trayTimer.current = window.setTimeout(() => setTrayHovered(false), TRAY_CLOSE_MS);
                }}
              >
                <div className="slidesDock__bar">
                  <button
                    type="button"
                    className="slidesDock__strip"
                    aria-expanded={trayPinned}
                    title={trayPinned ? "Let the slides close" : "Keep the slides open"}
                    onClick={() => {
                      setTrayPinned(!trayPinned);
                      setTrayHovered(false);
                    }}
                  >
                    <span>{slide ? `Slide ${shownIndex + 1} of ${slides.length}` : "No slides yet"}</span>
                    <Icon name={trayPinned ? "chevron" : "up"} size={12} />
                  </button>
                  <ThemeMenu />
                </div>
                <div className="slidesDock__tray" inert={!trayPinned && !trayHovered}>
                  <SlideStrip slides={slides} shownIndex={shownIndex} photos={photos} thumb={thumb} onShow={goTo} onMove={dragSlide} own={{ steering, onSteer: steerSlide, onDelete: deleteSlide }} />
                  <button type="button" className="slidesDock__add" aria-label="Add slide" title="Add a slide with this view" disabled={!camera || slides.length >= SLIDE_LIMIT} onClick={addSlide}><Icon name="add" size={24} /></button>
                </div>
              </div>
            </div>
          </> : <>
          <div className="touchTop touchTop--left">
            <Link className="touchBrand" href="/builder/tabletop" aria-label="Tabletop" title="Change the setup on the Tabletop">
              <Icon name="back" size={18} />
              <span>Tabletop</span>
            </Link>
          </div>
          <div className="touchTop touchTop--right">
            <button type="button" className="tabletTool" aria-label="Undo" title="Undo" disabled={!api.canUndo} onClick={undo}><Icon name="undo" size={24} /></button>
            <button type="button" className="tabletTool" aria-label="Redo" title="Redo" disabled={!api.canRedo} onClick={redo}><Icon name="redo" size={24} /></button>
            <button type="button" className="tabletTool" aria-label="Names" title="Show the parts' names" aria-pressed={showLabels} onClick={() => setShowLabels(!showLabels)}><Icon name="labels" size={22} /></button>
            {share}
            <button type="button" className="tabletTool is-main slidesPresent" aria-label="Present" title="Present from this slide" disabled={!slide} onClick={present}>
              <Icon name="play" size={22} />
              <span>Present</span>
            </button>
          </div>

          <div className="slidesBar">
            <div className="slidesRow">
              <SlideStrip slides={slides} shownIndex={shownIndex} photos={photos} thumb={thumb} onShow={goTo} onMove={dragSlide} />
              <div className="touchActs" role="group" aria-label="Slide">
                <Act icon="add" label="Add slide" disabled={!camera || slides.length >= SLIDE_LIMIT} onClick={addSlide} />
                <Act icon="trash" label="Delete slide" tone="danger" disabled={!slide} onClick={() => deleteSlide()} />
              </div>
            </div>
            <div className="touchActs" role="group" aria-label="On the slide">
              <Act icon="viewCamera" label={steering ? "Done" : "Camera"} tone={steering ? "main" : undefined} disabled={!slide || wordsOnly} onClick={() => steer(!steering)} />
              <Act icon={wordsOnly ? "layoutSetup" : "layoutWords"} label={wordsOnly ? "Show setup" : "Hide setup"} disabled={!slide} onClick={() => changeLayout(wordsOnly ? "setup" : "words")} />
              <Act icon="text" label="Add text" disabled={!slide} onClick={addText} />
              <Act icon="textSmaller" label="Smaller" disabled={!selected} onClick={() => resizeText(-1)} />
              <Act icon="textLarger" label="Larger" disabled={!selected} onClick={() => resizeText(1)} />
              <Act icon="trash" label="Delete text" tone="danger" disabled={!selected} onClick={() => selected && deleteText(selected.id)} />
            </div>
          </div>
            <StatusToast status={status} />
          </>}
          {pendingShare ? <ShareChoiceDialog onChoose={handleShareChoice} /> : null}
        </>
      )}
    </div>
  );
}

const subscribe = () => () => {};

/** The canvas needs WebGL and the browser's storage, so the static page holds an empty table until React runs. */
export default function SlidesToolLoader() {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  return inBrowser ? <SlidesTool /> : <div className="builderCanvasHost" />;
}
