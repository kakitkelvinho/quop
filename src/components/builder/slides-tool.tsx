"use client";

import { flushSync } from "react-dom";
import Link from "next/link";
import { type CSSProperties, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { DEFAULT_BEAM_SIZE } from "@/components/builder/beam-drawing";
import { effectiveBeams } from "@/components/builder/beam-branches";
import BuilderCanvas, { type BuilderCanvasProps } from "@/components/builder/builder-canvas";
import { Icon, IconButton } from "@/components/builder/builder-icons";
import { type GraphicsQuality, readStoredQuality } from "@/components/builder/graphics-quality";
import { ShareChoiceDialog } from "@/components/builder/hud-dialogs";
import { DEFAULT_LIGHTING, useScenePalette, withTargetLook } from "@/components/builder/scene-theme";
import { downloadSetup, setupFileName } from "@/components/builder/setup-export";
import { keepPicture } from "@/components/builder/picture-store";
import { ShareMenu } from "@/components/builder/share-menu";
import { editedSlide, pictureRect, pictureSpot, type Size, slideMarginPx, slideUnitPx } from "@/components/builder/slide-layout";
import { type Half, fromTheOtherSide, halfAround, halfAt, halfRegion, holdFrom, holdInHalf, inPixels, isSplit, pictureInHalf, secondRegion, setupRegion, stackInHalf, startedAt, textInHalf, textUnder, WHOLE, wordsWidthPx } from "@/components/builder/slide-halves";
import { isDeep, SlideChange, useSlideChange } from "@/components/builder/slide-change";
import { EditablePictures, nudgedPicture, SlidePictures } from "@/components/builder/slide-pictures";
import { EditableTexts, nudgedPlace, SlideTexts, type TextPlace } from "@/components/builder/slide-texts";
import {
  addPicture, insertSlide, moveSlide, newPicture, newSlide, newText, PICTURE_WIDTH_RANGE, pictureNames, removeItem, SLIDE_LIMIT, TITLE_SIZE, steppedSize,
  updatePicture, updateSlide, updateText,
} from "@/components/builder/slides";
import type { SlideCameraHandle } from "@/components/builder/slide-camera";
import { AddMenu, FontMenu, LAYOUTS, LayoutMenu, ModeMenu, ThemeMenu } from "@/components/builder/status-pickers";
import { SlideStrip } from "@/components/builder/slide-strip";
import { ProgressRing, SlidesPresenter } from "@/components/builder/slides-presenter";
import { Act, StatusToast } from "@/components/builder/touch-controls";
import { traceScene } from "@/components/builder/trace-scene";
import { SLIDE_FONTS } from "@/components/builder/types";
import type { BuilderSceneData, Slide, SlideLayout, SlidePicture, SlideText, SlideView } from "@/components/builder/types";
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
/** Pictures added together lie this far apart, so that none hides another. */
const PICTURE_OFFSET_PX = 24;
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

const CAMERA_HINT = "Drag moves the view, Shift and drag turns it, scrolling zooms, Esc ends";

/** Nothing on the slide itself: the table, or the empty space beside it. */
const isGround = (target: EventTarget) => !(target as Element).closest("button, textarea, .slideText, .slidePicture, .slideHalf");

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
  const split = isSplit(layout) ? layout : null;
  /** of a slide with two views, the second is in hand: the pointer turns that one */
  const [secondInHand, setSecondInHand] = useState(false);
  const seen = useMemo(() => (slide && secondInHand ? fromTheOtherSide(slide) : slide), [slide, secondInHand]);
  const region = useMemo(() => setupRegion({ layout, setupHalf: seen?.setupHalf }), [layout, seen?.setupHalf]);
  const wordsOnly = !region;
  const second = useMemo(() => {
    const part = secondRegion({ layout, setupHalf: seen?.setupHalf, secondView: seen?.secondView });
    return part && seen?.secondView ? { view: seen.secondView, region: part } : null;
  }, [layout, seen?.setupHalf, seen?.secondView]);
  const secondCanvas = useRef<HTMLCanvasElement | null>(null);
  const onSecond = useCallback((draw: ((canvas: HTMLCanvasElement) => void) | null) => {
    const canvas = secondCanvas.current;
    if (!canvas) return;
    canvas.style.visibility = draw ? "visible" : "hidden";
    draw?.(canvas);
  }, []);
  /** the next press on the slide starts a text there */
  const [placing, setPlacing] = useState(false);
  /** where the text being typed was started, px on the slide */
  const [start, setStart] = useState<{ left: number; top: number } | null>(null);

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
  /** the half that the text being typed stays in */
  const [heldHalf, setHeldHalf] = useState<Half | null>(null);
  /** a text or a picture on its way into the setup or round, before the hand lets go */
  const [pushing, setPushing] = useState<{ id: string; patch: Pick<SlideText, "depth" | "turn"> } | null>(null);
  const texts = [...(slide?.texts ?? []).map((text) => (text.id === pushing?.id ? { ...text, ...pushing.patch } : text)), ...(draft ? [draft] : [])];
  const pictures = (slide?.pictures ?? []).map((picture) => (picture.id === pushing?.id ? { ...picture, ...pushing.patch } : picture));
  const inScene = (text: SlideText | SlidePicture) => Boolean(slide && isDeep(text, slide));
  const [standing, setStanding] = useState("");
  /** drawn in the scene already; until then an item shows on the page, or it would be gone for a moment */
  const stands = (item: SlideText | SlidePicture) => inScene(item) && standing.split(" ").includes(item.id);
  // the words being typed are on the glass
  const sceneSlide = useMemo(() => seen ? { ...seen, texts: seen.texts.filter((text) => text.id !== editingId).map((text) => (text.id === pushing?.id ? { ...text, ...pushing.patch } : text)), pictures: seen.pictures.map((picture) => (picture.id === pushing?.id ? { ...picture, ...pushing.patch } : picture)) } : null, [seen, editingId, pushing]);
  const selected = texts.find((text) => text.id === selectedId);
  const selectedPicture = slide?.pictures.find((picture) => picture.id === selectedId);
  const pictureInput = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);

  const [change, finishChange] = useSlideChange(slide, shownIndex, steering || selectedId !== null || editingId !== null);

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
  const font = api.scene.slideFont ?? SLIDE_FONTS[0];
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
    setPlacing(false);
    setSecondInHand(false);
  }, []);

  const { editSlides } = api;
  const saveTurn = (view: SlideView) => {
    if (slide) editSlides((current) => updateSlide(current, slide.id, (kept) => (secondInHand ? { ...kept, secondView: view } : { ...kept, view })));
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
  const boxOnSlide = (id: string) => {
    const element = rootRef.current?.querySelector(`.slideStage :is([data-text-id="${CSS.escape(id)}"], [data-picture-id="${CSS.escape(id)}"])`);
    const over = element?.closest(".slideOver")?.getBoundingClientRect();
    if (!element || !over) return null;
    const { left, top, width, height } = element.getBoundingClientRect();
    return { left: left - over.left, top: top - over.top, width, height };
  };
  /** The half an item is in, by its middle. */
  const halfOf = (id: string): Half | null => {
    const box = boxOnSlide(id);
    return split && box && stage ? halfAt(split, (box.left + box.width / 2) / stage.width, (box.top + box.height / 2) / stage.height) : null;
  };
  const typeInHalf = (half: Half) => {
    const text = slide && newText(slide);
    if (!text || !split || !stage) return;
    camera?.settle();
    letGo();
    const others = [...slide.texts, ...slide.pictures].flatMap(({ id }) => (halfOf(id) === half ? boxOnSlide(id) ?? [] : []));
    setStart(null);
    setDraft(textUnder(text, others, split, half, stage));
    setHeldHalf(half);
    setSelectedId(text.id);
    setEditingId(text.id);
  };
  const setupInHalf = (half: Half) => {
    if (slide) editSlides((current) => updateSlide(current, slide.id, (kept) => (kept.setupHalf === undefined ? { ...kept, setupHalf: half } : { ...kept, secondView: kept.view })));
  };
  const typeAt = (left: number, top: number) => {
    const text = slide && newText(slide);
    if (!text || !stage) return;
    camera?.settle();
    letGo();
    const from = { left, top };
    setDraft(startedAt(text, from, stage));
    setStart(from);
    setSelectedId(text.id);
    setEditingId(text.id);
  };
  const typeIn = (id: string) => {
    const box = boxOnSlide(id);
    const turned = slide?.texts.find((text) => text.id === id)?.turn;
    // one put across the split by hand stays there
    setStart(null);
    setHeldHalf(split && box && stage && !turned ? halfAround(box, split, stage) : null);
    setSelectedId(id);
    setEditingId(id);
  };
  const typeInto = (into: Slide | null | undefined) => {
    const text = into && newText(into);
    if (!text) return;
    setDraft(text);
    setStart(null);
    setHeldHalf(null);
    setSelectedId(text.id);
    setEditingId(text.id);
  };
  const changeLayout = (next: SlideLayout) => {
    camera?.settle();
    letGo();
    if (!slide || !stage || slide.layout === next) return;
    if (!isSplit(next)) {
      editSlides((current) => updateSlide(current, slide.id, ({ setupHalf: _half, secondView: _view, ...kept }) => {
        void _half;
        void _view;
        return { ...kept, layout: next };
      }));
      return;
    }
    const from = slide.layout;
    // only the browser knows how tall words are once they wrap anew
    const heightAt = (id: string, widthPx: number) => {
      const element = rootRef.current!.querySelector<HTMLElement>(`.slideStage [data-text-id="${CSS.escape(id)}"]`)!;
      const { width } = element.style;
      element.style.width = `${widthPx}px`;
      const height = element.offsetHeight;
      element.style.width = width;
      return height;
    };
    // from one split to the other, what was in a half goes to the same half
    const moved = !isSplit(from) ? [] : ([0, 1] as Half[]).flatMap((half) => stackInHalf(
      slide.texts.filter(({ id }) => halfOf(id) === half).sort((a, b) => boxOnSlide(a.id)!.top - boxOnSlide(b.id)!.top)
        .map((text) => ({ text, heightPx: heightAt(text.id, wordsWidthPx(next, half, stage)) })), next, half, stage));
    const texts = slide.texts.map((text) => {
      const box = boxOnSlide(text.id);
      if (!box) return text;
      if (isSplit(from)) return moved.find(({ id }) => id === text.id) ?? text;
      if (next === "column" || text.turn || halfAround(box, next, stage) !== null) return text;
      // words that ran across the slide wrap in the half beside the setup, as high up as they were
      const half = from === "setup" ? 1 : 0;
      const wrapped = textInHalf({ ...text, size: Math.min(text.size, TITLE_SIZE) }, next, half, stage, { ...box, height: heightAt(text.id, wordsWidthPx(next, half, stage)) * Math.min(1, TITLE_SIZE / text.size) });
      return slide.texts.length > 1 ? { ...wrapped, y: text.y } : wrapped;
    });
    const pictures = slide.pictures.map((picture) => (isSplit(from) ? pictureInHalf(picture, next, halfOf(picture.id) ?? 0, stage) : picture));
    const setupHalf = from === "setup" ? 0 : isSplit(from) ? slide.setupHalf : undefined;
    editSlides((current) => updateSlide(current, slide.id, ({ setupHalf: _old, ...kept }) => {
      void _old;
      return { ...kept, layout: next, texts, pictures, ...(setupHalf === undefined ? {} : { setupHalf }) };
    }));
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

  const steer = useCallback((next: boolean, ofSecond = false) => {
    camera?.settle();
    letGo();
    setSteering(next);
    setSecondInHand(ofSecond);
  }, [camera, letGo]);

  const hold = useMemo(() => (start && stage ? holdFrom(start, split, stage) : split && stage && heldHalf !== null ? holdInHalf(split, heldHalf, stage) : null), [split, stage, heldHalf, start]);
  /** the halves with nothing in them; measured, because only the browser knows where words end up */
  const [emptyHalves, setEmptyHalves] = useState<Half[]>([]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- words can land elsewhere after any draw; it ends once nothing moved
  useLayoutEffect(() => {
    const next = split && !change ? ([0, 1] as Half[]).filter((half) => slide?.setupHalf !== half && !second && ![...texts, ...slide!.pictures].some(({ id }) => halfOf(id) === half) && !(draft && halfAt(split, draft.x, draft.y) === half)) : [];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- settles at once: what an empty half offers moves no words
    if (next.join() !== emptyHalves.join()) setEmptyHalves(next);
  });
  const pictureHalf = useRef<Half | null>(null);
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

  /** The half at a point on the slide has the view that isn't in hand. */
  const isOtherView = (x: number, y: number) => Boolean(split && second && stage && seen?.setupHalf !== halfAt(split, x / stage.width, y / stage.height));

  const addText = () => {
    camera?.settle();
    letGo();
    if (!slide) typeInto(addSlide());
    else setPlacing(newText(slide) !== null);
  };
  /** For who has no pointer: the text goes where there is room. */
  const placeByKey = () => {
    setPlacing(false);
    if (split) typeInHalf(emptyHalves[0] ?? (slide?.setupHalf === 0 ? 1 : 0));
    else typeInto(slide);
  };
  const changePicture = useCallback((id: string, patch: Partial<Omit<SlidePicture, "id">>) => {
    if (slide) editSlides((current) => updateSlide(current, slide.id, (kept) => updatePicture(kept, id, patch)));
  }, [editSlides, slide]);
  /** Puts pictures on the slide, the first with its middle at a point on it. */
  const addPictures = async (files: File[], at?: { x: number; y: number }) => {
    const dropped = split && at && stage ? halfAt(split, at.x / stage.width, at.y / stage.height) : null;
    const halves = dropped !== null && emptyHalves.includes(dropped) ? [dropped] : at ? [] : pictureHalf.current !== null ? [pictureHalf.current] : [...emptyHalves];
    pictureHalf.current = null;
    const found = files.filter((file) => file.type.startsWith("image/"));
    if (!found.length) {
      announce("That isn't a picture.");
      return;
    }
    // ends typing, which keeps the words
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    camera?.settle();
    letGo();
    const into = slide ?? addSlide();
    if (!into || !stage) return;
    for (const [place, file] of found.entries()) {
      try {
        const { name, ratio, kept } = await keepPicture(file);
        let picture = newPicture(name, ratio);
        const box = pictureRect(picture, stage);
        const middle = at ?? { x: stage.width / 2, y: stage.height / 2 };
        const offsetPx = place * PICTURE_OFFSET_PX;
        const half = halves[place];
        if (split && half !== undefined) picture = pictureInHalf(picture, split, half, stage);
        else Object.assign(picture, pictureSpot({ ...box, left: middle.x - box.width / 2 + offsetPx, top: middle.y - box.height / 2 + offsetPx }, stage));
        editSlides((current) => updateSlide(current, into.id, (kept) => addPicture(kept, picture)));
        setSelectedId(picture.id);
        if (!kept) announce("This browser can't keep pictures. Download the .json before you close the page.");
      } catch {
        announce(`This browser can't read ${file.name}.`);
      }
    }
  };
  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    const files = [...(event.clipboardData?.files ?? [])];
    const wordsForField = isTypingTarget(event.target) && event.clipboardData?.types.includes("text/plain");
    if (presenting || pendingShare || !files.length || wordsForField) return;
    event.preventDefault();
    void addPictures(files);
  });
  useEffect(() => {
    const listener = (event: ClipboardEvent) => onPaste(event);
    window.addEventListener("paste", listener);
    return () => window.removeEventListener("paste", listener);
  }, []);
  const changeText = useCallback((id: string, patch: Partial<Omit<SlideText, "id">>) => {
    if (slide) editSlides((current) => updateSlide(current, slide.id, (kept) => updateText(kept, id, patch)));
  }, [editSlides, slide]);
  const deleteItem = useCallback((id: string) => {
    if (!slide) return;
    editSlides((current) => updateSlide(current, slide.id, (kept) => removeItem(kept, id)));
    setSelectedId(null);
  }, [editSlides, slide]);
  const resizeSelected = (direction: 1 | -1) => {
    if (selected) changeText(selected.id, { size: steppedSize(selected.size, direction) });
    if (selectedPicture) changePicture(selectedPicture.id, { width: steppedSize(selectedPicture.width, direction, PICTURE_WIDTH_RANGE) });
  };
  const finishWords = (id: string, words: string, place: Pick<SlideText, "x" | "y" | "width">) => {
    setEditingId((current) => (current === id ? null : current));
    if (draft?.id === id) {
      setDraft(null);
      if (words.trim() && slide) editSlides((current) => updateSlide(current, slide.id, (kept) => ({ ...kept, texts: [...kept.texts, { ...draft, ...place, text: words }] })));
      else setSelectedId(null);
    } else if (!words.trim()) deleteItem(id);
    else if (words !== slide?.texts.find((text) => text.id === id)?.text) changeText(id, { text: words, ...place });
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
  const beginTyping = useEffectEvent(typeIn);
  const onPlaceByKey = useEffectEvent(placeByKey);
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
      else if (placing && key === "Enter") onPlaceByKey();
      else if ((selected || selectedPicture) && (key === "Delete" || key === "Backspace")) deleteItem((selected ?? selectedPicture)!.id);
      else if (slide && (key === "Delete" || key === "Backspace")) deleteSlide();
      else if (selected && key === "Enter" && !(event.target instanceof HTMLButtonElement)) beginTyping(selected.id);
      else if (steering && (key === "Escape" || key === "Enter") && !(key === "Enter" && event.target instanceof HTMLButtonElement)) steer(false);
      else if ((selected || selectedPicture || lockedAt || placing) && key === "Escape") letGo();
      else if (selected && arrow && stage) {
        const element = rootRef.current?.querySelector(`[data-text-id="${CSS.escape(selected.id)}"]`);
        if (element) changeText(selected.id, nudgedPlace(selected, element, stage, arrow[0] * nudgePx, arrow[1] * nudgePx));
      } else if (selectedPicture && arrow && stage) {
        changePicture(selectedPicture.id, nudgedPicture(selectedPicture, stage, arrow[0] * nudgePx, arrow[1] * nudgePx));
      } else if (!selected && !selectedPicture && (key === "ArrowRight" || key === "PageDown") && shownIndex < slides.length - 1) goTo(shownIndex + 1);
      else if (!selected && !selectedPicture && (key === "ArrowLeft" || key === "PageUp") && shownIndex > 0) goTo(shownIndex - 1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [presenting, pendingShare, undo, redo, slide, steering, steer, lockedAt, selected, selectedPicture, placing, changePicture, deleteItem, deleteSlide, letGo, changeText, stage, shownIndex, slides.length, goTo]);

  const thumbHeightPx = (desk ? TRAY_PX - 24 : barPx) - 4;
  const thumb: Size = { width: stage ? (thumbHeightPx * stage.width) / stage.height : 0, height: thumbHeightPx };
  const unit = stage ? slideUnitPx(stage) : 1;

  const share = <ShareMenu getShareUrl={getShareUrl} onCopyLink={handleCopyLink} onDownload={() => void downloadSetup(api.scene, setupFileName("json"))} hasPictures={pictureNames(api.scene).length > 0} />;

  return (
    <div
      ref={rootRef}
      data-slide-font={font}
      className={`builderWorkspace slidesTool${desk ? " is-desk" : " is-touch"}${quality === "full" ? " is-glass" : ""}${presenting ? " is-presenting" : ""}${wide ? " is-wide" : ""}${dropping ? " is-dropping" : ""}`}
      style={{ "--slide-ground": `radial-gradient(farthest-corner, ${palette.backdrop.join()})`, "--phone-bar-height": `${desk ? thumbHeightPx + 4 : barPx}px`, "--strip-height": `${STRIP_PX}px`, "--tray-height": `${TRAY_PX}px` } as CSSProperties}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        // the browser would open the file in place of the talk
        event.preventDefault();
        setDropping(!presenting);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDropping(false);
        if (presenting || pendingShare || !stage) return;
        const { left, top } = event.currentTarget.getBoundingClientRect();
        void addPictures([...event.dataTransfer.files], { x: event.clientX - left - stage.left, y: event.clientY - top - stage.top });
      }}
      onPointerDownCapture={(event) => {
        // words on their way can't be pressed, so they get there first
        if (change && !presenting) finishChange();
        // a press anywhere else ends typing before it acts: Safari leaves the field focused when a button is
        // pressed, and a press on the table takes the field away with its words
        const field = document.activeElement;
        if (!(field instanceof HTMLElement) || !(field.isContentEditable || field.matches(".slideSource"))) return;
        if (!field.contains(event.target as Node) && !(event.target as Element).closest(".slideText.is-editing")) field.blur();
      }}
    >
      {stage ? (
        <div
          className={`builderCanvasHost is-targetLook slideStage${steering && !presenting ? " is-steering" : ""}${wordsOnly ? " is-words" : ""}${placing ? " is-placing" : ""}`}
          role="group"
          aria-label={slide ? `Slide ${shownIndex + 1}` : "The setup on your Tabletop"}
          style={{ ...stage, right: "auto", bottom: "auto", "--label-scale": scene.labelScale ?? 1, "--zoom-scale": LABEL_SIZE * unit } as CSSProperties}
          onPointerDownCapture={(event) => {
            if (placing) event.stopPropagation();
            else if (steering && event.isTrusted && isGround(event.target)) {
              const { left, top } = event.currentTarget.getBoundingClientRect();
              if (!isOtherView(event.clientX - left, event.clientY - top)) return;
              event.stopPropagation();
              // the press itself must turn the view it lands on, and only the canvas under the other half listens
              flushSync(() => steer(true, !secondInHand));
              const { pointerId, pointerType, isPrimary, clientX, clientY, button, buttons, shiftKey, ctrlKey, metaKey } = event;
              event.currentTarget.querySelector("canvas")!.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerId, pointerType, isPrimary, clientX, clientY, button, buttons, shiftKey, ctrlKey, metaKey }));
            }
          }}
          onClickCapture={(event) => {
            if (!placing) return;
            event.stopPropagation();
            const { left, top } = event.currentTarget.getBoundingClientRect();
            typeAt(event.clientX - left, event.clientY - top);
          }}
          onDoubleClick={(event) => {
            if (steering || presenting || !isGround(event.target)) return;
            const { left, top } = event.currentTarget.getBoundingClientRect();
            typeAt(event.clientX - left, event.clientY - top);
          }}
          onPointerDown={(event) => {
            if (steering || !isGround(event.target)) return;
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
            slideCamera={{ view: seen?.view ?? null, hidden: wordsOnly, slide: sceneSlide, font, change, region: region ?? WHOLE, second, onSecond, returns, steerable: steering && !presenting, presenting, onTurned: saveTurn, slides, onPhoto, onReady: setCamera, onStanding: setStanding }}
          />
          {split && stage && !presenting && !steering && !change ? emptyHalves.map((half) => (
            <div key={`${slide!.id}-${half}`} className="slideHalf" role="group" aria-label={split === "row" ? ["Left half", "Right half"][half] : ["Top half", "Bottom half"][half]} style={inPixels(halfRegion(split, half), stage)}>
              <button type="button" onClick={() => typeInHalf(half)}><Icon name="text" size={28} /> Text</button>
              <button type="button" onClick={() => { pictureHalf.current = half; pictureInput.current?.click(); }}><Icon name="image" size={28} /> Picture</button>
              <button type="button" onClick={() => setupInHalf(half)}><Icon name="layoutSetup" size={28} /> Setup</button>
            </div>
          )) : null}
          <canvas ref={secondCanvas} className="slideSecond" aria-hidden="true" />
          {slide && change ? <SlideChange key={`${change.from.id}-${slide.id}`} from={change.from} to={slide} back={change.back} size={stage} /> : slide ? (
            <div className="slideOver" key={slide.id}>
              {presenting || steering ? <SlidePictures pictures={slide.pictures.filter((picture) => !inScene(picture))} slide={stage} /> : (
                <EditablePictures pictures={pictures} slide={stage} selectedId={selectedId} onSelect={(id) => {
                  setEditingId(null);
                  setSelectedId(id);
                }} onPlace={changePicture} inScene={stands} onDepth={region ? (id, depth, done) => {
                  setPushing(done ? null : { id, patch: { depth } });
                  if (done) changePicture(id, { depth });
                } : undefined} onTurn={(id, turn, done) => {
                  setPushing(done ? null : { id, patch: { turn } });
                  if (done) changePicture(id, { turn });
                }} />
              )}
              {presenting || steering ? <SlideTexts texts={slide.texts.filter((text) => !inScene(text))} slide={stage} /> : (
                <EditableTexts
                  texts={texts}
                  slide={stage}
                  selectedId={selectedId}
                  editingId={editingId}
                  onSelect={setSelectedId}
                  onEdit={typeIn}
                  hold={hold}
                  onPlace={(id, place: TextPlace) => changeText(id, place)}
                  onWords={finishWords}
                  inScene={stands}
                  onDepth={region ? (id, depth, done) => {
                    setPushing(done ? null : { id, patch: { depth } });
                    if (done) changeText(id, { depth });
                  } : undefined}
                  onTurn={(id, turn, done) => {
                    setPushing(done ? null : { id, patch: { turn } });
                    if (done) changeText(id, { turn });
                  }}
                />
              )}
            </div>
          ) : (
            <button type="button" className="slidesOpening" disabled={!camera} onClick={() => typeInto(addSlide())}>Add a title</button>
          )}
          {placing ? <p className="slidePlacing" role="status">Press where the text should start</p> : null}
          {lockedAt && !presenting ? (
            <button type="button" className="slideAsk" style={{ left: `clamp(100px, ${lockedAt.x}px, 100% - 100px)`, top: `clamp(30px, ${lockedAt.y - 40}px, 100% - 30px)` }} onClick={() => steer(true, isOtherView(lockedAt.x, lockedAt.y))}>
              <Icon name="viewCamera" size={18} /> Move the camera
            </button>
          ) : null}
          {desk && steering && !presenting ? <button type="button" className="slideAsk slideAsk--done" aria-label="Done" title="Done (Esc)" onClick={() => steer(false)}><Icon name="check" size={22} /></button> : null}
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
                <AddMenu disabled={!camera} onText={addText} onPicture={() => pictureInput.current?.click()} />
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
                {steering ? <div className="builderStatusBar__mode slidesFoot__camera" role="img" aria-label={CAMERA_HINT} title={CAMERA_HINT}><Icon name="viewCamera" size={18} /><kbd>Shift</kbd><Icon name="rotateRight" size={16} /></div> : null}
                <span className="builderStatusBar__message" role="status">{status}</span>
                <span className="slidesFoot__gap" />
                <button type="button" className="slidesFoot__present" aria-label="Present" title="Present from this slide" disabled={!slide} onClick={present}>
                  <Icon name="play" size={18} />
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
                    <span>{slide ? `${shownIndex + 1} / ${slides.length}` : "No slides yet"}</span>
                    <Icon name={trayPinned ? "chevron" : "up"} size={12} />
                  </button>
                  {slide ? <FontMenu font={font} onChange={api.setSlideFont} /> : null}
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
              <Act icon={LAYOUTS[layout].icon} label={LAYOUTS[layout].label} disabled={!slide} onClick={() => changeLayout(({ words: "setup", setup: "row", row: "column", column: "words" } as const)[layout])} />
              <Act icon="text" label="Add text" disabled={!camera} onClick={addText} />
              <Act icon="image" label="Add picture" disabled={!camera} onClick={() => pictureInput.current?.click()} />
              <Act icon="textSmaller" label="Smaller" disabled={!selected && !selectedPicture} onClick={() => resizeSelected(-1)} />
              <Act icon="textLarger" label="Larger" disabled={!selected && !selectedPicture} onClick={() => resizeSelected(1)} />
              <Act icon="trash" label={selectedPicture ? "Delete picture" : "Delete text"} tone="danger" disabled={!selected && !selectedPicture} onClick={() => selectedId && deleteItem(selectedId)} />
            </div>
          </div>
            <StatusToast status={status} />
          </>}
          <input
            ref={pictureInput}
            type="file"
            accept="image/*"
            multiple
            hidden
            aria-label="Pictures to add"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = "";
              if (files.length) void addPictures(files);
            }}
          />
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
