"use client";

import Link from "next/link";
import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { DEFAULT_BEAM_SIZE } from "@/components/builder/beam-drawing";
import { effectiveBeams } from "@/components/builder/beam-branches";
import BuilderCanvas, { type BuilderCanvasProps } from "@/components/builder/builder-canvas";
import { Icon } from "@/components/builder/builder-icons";
import { type GraphicsQuality, readStoredQuality } from "@/components/builder/graphics-quality";
import { ShareChoiceDialog } from "@/components/builder/hud-dialogs";
import { DEFAULT_LIGHTING, useScenePalette, withTargetLook } from "@/components/builder/scene-theme";
import { downloadSetup, setupFileName } from "@/components/builder/setup-export";
import { ShareMenu } from "@/components/builder/share-menu";
import { editedSlide, type Size, slideMarginPx, slideUnitPx } from "@/components/builder/slide-layout";
import { EditableTexts, nudgedPlace, SlideTexts, type TextPlace } from "@/components/builder/slide-texts";
import { insertSlide, moveSlide, newSlide, newText, SLIDE_LIMIT, steppedSize, updateSlide, updateText } from "@/components/builder/slides";
import type { SlideCameraHandle } from "@/components/builder/slide-camera";
import { ProgressRing, SlidesPresenter } from "@/components/builder/slides-presenter";
import { Act, StatusToast } from "@/components/builder/touch-controls";
import { traceScene } from "@/components/builder/trace-scene";
import type { BuilderSceneData, Slide, SlideText, SlideView } from "@/components/builder/types";
import { isTypingTarget } from "@/components/builder/typing-target";
import { useBuilderScene } from "@/components/builder/use-builder-scene";
import { useControlsLayout } from "@/components/builder/use-controls-layout";
import { arrive, useShareLinks } from "@/components/builder/use-share-links";

/** What the buttons over and under the slide take of the screen (slides.css). */
const TOP_PX = 62;
const GAP_PX = 8;
const WIDE_SCREEN_PX = 760;
const LOW_SCREEN_PX = 480;
const RING_SIZE = 58;
/** How large the parts' names are on a slide, as a multiple of their size on the Tabletop, to be read from the back of a room. */
const LABEL_SIZE = 1.6;
const NUDGE_PX = 10;
const FINE_NUDGE_PX = 1;
const NO_SLIDES: Slide[] = [];

const nothing = () => {};
/** Slides only shows the table, so the canvas has nothing to pick, place or drag. */
const LOOK_ONLY = {
  outlinedGroup: null, selection: [], selectedBeamId: null, hoveredRouteId: null, ghostBeamId: null, selectedConnectionId: null,
  selectedFrameId: null, ghostFrameId: null, framesInteractive: false, beamsInteractive: false, onBeamClick: nothing, frameDraft: null,
  hoveredId: null, beamDraft: [], showLabels: true, showDistances: false, showGrid: false, showPosts: true, showMonitors: true,
  beamsV2: true, targetLook: true, sketchRoutes: [], view: "iso", fitToken: 0, touchInsets: null, placeIsland: false, dragging: false,
  snapGuide: null, onSurfaceClick: nothing, onPressNearSelected: () => false, onPartPress: nothing, onSurfaceDrag: nothing,
  onComponentPointerDown: nothing, onComponentHover: nothing, rotationHandle: null, onRotationHandlePointerDown: nothing, placeGhost: null,
  pendingPlaceId: null, onPlacePending: nothing, onCancelPending: nothing, stageHandle: null, onStageHandlePointerDown: nothing,
  onToggleLaser: nothing, onConnectionPointerDown: nothing, onFramePointerDown: nothing, onCanvasReady: nothing,
  lighting: DEFAULT_LIGHTING,
} satisfies Partial<BuilderCanvasProps>;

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

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  /** a text that has no words yet: it joins the slide with its first ones */
  const [draft, setDraft] = useState<SlideText | null>(null);
  const [arranging, setArranging] = useState(false);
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
  const footPx = (wide ? barPx : 2 * barPx + GAP_PX) + 2 * GAP_PX;
  const stage = useMemo(() => {
    if (!screen) return null;
    return presenting ? { left: 0, top: 0, ...screen } : editedSlide(screen, TOP_PX, footPx, GAP_PX);
  }, [screen, presenting, footPx]);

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
    if (!camera) return;
    camera.settle();
    const view = camera.view();
    const at = slides.length ? shownIndex + 1 : 0;
    const added = newSlide(view);
    letGo();
    editSlides((current) => insertSlide(current, added, at));
    setIndex(at);
  };
  const deleteSlide = () => {
    if (!slide) return;
    letGo();
    editSlides((current) => current.filter(({ id }) => id !== slide.id));
    setIndex(Math.max(0, Math.min(shownIndex, slides.length - 2)));
    if (slides.length === 1) setArranging(false);
    announce("Slide deleted. ⌘Z undoes.");
  };
  const shiftSlide = (by: 1 | -1) => {
    editSlides((current) => moveSlide(current, shownIndex, shownIndex + by));
    setIndex(shownIndex + by);
  };

  const addText = () => {
    camera?.settle();
    const text = slide && newText(slide);
    if (!text) return;
    setDraft(text);
    setSelectedId(text.id);
    setEditingId(text.id);
  };
  const changeText = useCallback((id: string, patch: Partial<Omit<SlideText, "id">>) => {
    if (slide) editSlides((current) => updateSlide(current, slide.id, (kept) => updateText(kept, id, patch)));
  }, [editSlides, slide]);
  const deleteText = useCallback((id: string) => {
    if (!slide) return;
    editSlides((current) => updateSlide(current, slide.id, (kept) => ({ ...kept, texts: kept.texts.filter((text) => text.id !== id) })));
    setSelectedId(null);
  }, [editSlides, slide]);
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
    setArranging(false);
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
      else if (selected && key === "Enter" && !(event.target instanceof HTMLButtonElement)) setEditingId(selected.id);
      else if (selected && key === "Escape") letGo();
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
  }, [presenting, pendingShare, undo, redo, selected, deleteText, letGo, changeText, stage, shownIndex, slides.length, goTo]);

  const strip = useRef<HTMLOListElement>(null);
  useEffect(() => {
    strip.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [shownIndex, slides.length, wide]);

  const touch = useControlsLayout() !== "computer";
  const thumbHeightPx = barPx - 4;
  const thumb: Size = { width: stage ? (thumbHeightPx * stage.width) / stage.height : 0, height: thumbHeightPx };
  const unit = stage ? slideUnitPx(stage) : 1;

  return (
    <div
      ref={rootRef}
      className={`builderWorkspace slidesTool is-touch${quality === "full" ? " is-glass" : ""}${presenting ? " is-presenting" : ""}${wide ? " is-wide" : ""}`}
      style={{ "--phone-bar-height": `${barPx}px` } as CSSProperties}
      onPointerDownCapture={(event) => {
        // a press anywhere else ends typing before it acts: Safari leaves the field focused when a button is
        // pressed, and a press on the table takes the field away with its words
        const field = document.activeElement;
        if (field instanceof HTMLElement && field.isContentEditable && !field.contains(event.target as Node)) field.blur();
      }}
    >
      {stage ? (
        <div
          className="builderCanvasHost is-targetLook slideStage"
          role="group"
          aria-label={slide ? `Slide ${shownIndex + 1}` : "The setup on your Tabletop"}
          style={{ ...stage, right: "auto", bottom: "auto", "--label-scale": scene.labelScale ?? 1, "--zoom-scale": LABEL_SIZE * unit } as CSSProperties}
          onPointerDown={(event) => {
            if (event.target instanceof HTMLCanvasElement) letGo();
          }}
        >
          <BuilderCanvas
            {...LOOK_ONLY}
            components={scene.components}
            beams={beams}
            trace={trace}
            connections={scene.connections}
            frames={scene.frames}
            groups={scene.groups}
            palette={steadyPalette}
            quality={quality}
            beamSize={scene.beamSize ?? DEFAULT_BEAM_SIZE}
            slideCamera={{ view: slide?.view ?? null, returns, steerable: !presenting, onTurned: saveTurn, slides, onPhoto, onReady: setCamera }}
          />
          {slide ? (
            <div className="slideOver" key={slide.id}>
              {presenting ? <SlideTexts texts={slide.texts} slide={stage} /> : (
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
            <p className="slidesHint">
              {touch ? "Turn the table with two fingers to a view you like, then press Add slide." : "Shift and drag turns the table, and scrolling zooms. Find a view you like, then press Add slide."}
            </p>
          )}
          {slide ? (
            <div className="slideCorner" style={{ right: slideMarginPx(stage) / 2, bottom: slideMarginPx(stage) / 2 }}>
              <ProgressRing index={shownIndex} count={slides.length} sizePx={RING_SIZE * unit} />
            </div>
          ) : null}
        </div>
      ) : null}

      {presenting ? (
        <SlidesPresenter index={shownIndex} count={slides.length} rootRef={rootRef} onGo={setIndex} onClose={stopPresenting} />
      ) : (
        <>
          <div className="touchTop touchTop--left">
            <Link className="touchBrand" href="/builder/tabletop" title="Change the setup on the Tabletop">
              <Icon name="back" size={18} />
              <span>Tabletop</span>
            </Link>
          </div>
          <div className="touchTop touchTop--right">
            <button type="button" className="tabletTool" aria-label="Undo" title="Undo" disabled={!api.canUndo} onClick={undo}><Icon name="undo" size={24} /></button>
            <button type="button" className="tabletTool" aria-label="Redo" title="Redo" disabled={!api.canRedo} onClick={redo}><Icon name="redo" size={24} /></button>
            <ShareMenu getShareUrl={getShareUrl} onCopyLink={handleCopyLink} onDownload={() => downloadSetup(api.scene, setupFileName("json"))} />
            <button type="button" className="tabletTool is-main slidesPresent" aria-label="Present" title="Present from this slide" disabled={!slide} onClick={present}>
              <Icon name="play" size={22} />
              <span>Present</span>
            </button>
          </div>

          <div className="slidesBar">
            <ol className="slidesStrip" ref={strip} aria-label="Slides">
              {slides.map((entry, place) => (
                <li key={entry.id}>
                  <button type="button" className="slidesThumb" aria-label={`Slide ${place + 1}`} aria-current={place === shownIndex} onClick={() => goTo(place)}>
                    <span className="slidesThumb__picture" style={{ ...thumb, backgroundImage: photos[entry.id] ? `url(${photos[entry.id]})` : undefined }} aria-hidden="true">
                      <SlideTexts texts={entry.texts} slide={thumb} />
                    </span>
                    <span className="slidesThumb__number" aria-hidden="true">{place + 1}</span>
                  </button>
                </li>
              ))}
            </ol>
            {selected ? (
              <div className="touchActs" role="group" aria-label="Text">
                <Act icon="textSmaller" label="Smaller" onClick={() => changeText(selected.id, { size: steppedSize(selected.size, -1) })} />
                <Act icon="textLarger" label="Larger" onClick={() => changeText(selected.id, { size: steppedSize(selected.size, 1) })} />
                <Act icon="add" label="Add text" onClick={addText} />
                <Act icon="text" label="Edit" onClick={() => setEditingId(selected.id)} />
                <Act icon="trash" label="Delete" tone="danger" onClick={() => deleteText(selected.id)} />
              </div>
            ) : arranging ? (
              <div className="touchActs" role="group" aria-label="Arrange">
                <Act icon="back" label="Earlier" disabled={shownIndex <= 0} onClick={() => shiftSlide(-1)} />
                <Act icon="arrow" label="Later" disabled={shownIndex >= slides.length - 1} onClick={() => shiftSlide(1)} />
                <Act icon="trash" label="Delete" tone="danger" disabled={!slide} onClick={deleteSlide} />
                <Act icon="check" label="Done" onClick={() => setArranging(false)} />
              </div>
            ) : (
              <div className="touchActs" role="group" aria-label="Slide">
                <Act icon="add" label="Add slide" disabled={!camera || slides.length >= SLIDE_LIMIT} onClick={addSlide} />
                <Act icon="text" label="Add text" disabled={!slide} onClick={addText} />
                <Act icon="slide" label="Arrange" disabled={!slide} onClick={() => setArranging(true)} />
              </div>
            )}
          </div>
          <StatusToast status={status} />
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
