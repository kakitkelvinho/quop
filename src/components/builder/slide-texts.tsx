"use client";

import "katex/dist/katex.min.css";
import { type CSSProperties, memo, type PointerEvent as ReactPointerEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";

import { TurnHandle, uprightBox, useKeptOnSlide } from "@/components/builder/slide-turn";
import { alongSides, keptCorner, outerBox, type PxRect, type Size, slideMarginPx, slideUnitPx, snapBox, type SnapGuide, textRect, textSpot } from "@/components/builder/slide-layout";
import type { Hold } from "@/components/builder/slide-halves";
import { wordParts } from "@/components/builder/slide-math";
import { TEXT_SIZE_RANGE, TEXT_WIDTH_RANGE } from "@/components/builder/slides";
import { clamp } from "@/components/builder/builder-constants";
import type { SlideText } from "@/components/builder/types";

export const CLICK_SLOP_PX = 4;
export const TAP_SLOP_PX = 9;

function textStyle({ x, y, size, width, turn }: SlideText, slide: Size): CSSProperties {
  const unit = slideUnitPx(slide);
  return {
    left: `${x * 100}%`,
    top: `${y * 100}%`,
    transform: `translate(${-x * 100}%, ${-y * 100}%)${turn ? ` rotate(${turn}deg)` : ""}`,
    fontSize: size * unit,
    width: width === undefined ? undefined : width * unit,
    "--turn": `${turn ?? 0}deg`,
  } as CSSProperties;
}

/** What a drag can line up with: the other texts and pictures on the slide. */
export function boxesBeside(own: Element, boxOf: (element: Element) => PxRect): PxRect[] {
  const items = own.closest(".slideOver")!.querySelectorAll("[data-text-id], [data-picture-id]");
  return [...items].filter((item) => item !== own).map(boxOf);
}

const Words = memo(function Words({ text }: { text: string }) {
  return wordParts(text).map((part, place) => ("words" in part ? part.words : <span key={place} dangerouslySetInnerHTML={{ __html: part.html }} />));
});

/** A slide's words, on the slide itself and on its thumbnail. */
export function SlideTexts({ texts, slide }: { texts: SlideText[]; slide: Size }) {
  return (
    <div className="slideTexts" style={{ inset: slideMarginPx(slide) }}>
      {texts.map((text) => <div key={text.id} className="slideText" style={textStyle(text, slide)}><Words text={text.text} /></div>)}
    </div>
  );
}

type Place = Pick<SlideText, "x" | "y" | "width">;
type FieldProps = { text: SlideText; slide: Size; placeholder: string; maxWidthPx?: number; onSize: (element: HTMLElement | null) => (() => void) | void; onDone: (words: string) => void };

/** A text being typed. On a split slide it stays in its half as its words grow. */
function HeldField({ hold, onDone, ...props }: Omit<FieldProps, "maxWidthPx" | "onSize" | "onDone"> & { hold: Hold | null; onDone: (words: string, place: Place) => void }) {
  const { text, slide } = props;
  const top = useRef<number | null>(null);
  const field = useRef<HTMLElement | null>(null);
  const [{ x, y }, setPlace] = useState<Place>(text);
  const placed = useCallback((element: HTMLElement): Place => {
    if (!hold) return text;
    const own = { width: element.offsetWidth, height: element.offsetHeight };
    top.current ??= textRect(text, own, slide).top;
    return hold.place(text, own, top.current);
  }, [hold, text, slide]);
  const onSize = useCallback((element: HTMLElement | null) => {
    field.current = element;
    if (!element || !hold) return;
    const observer = new ResizeObserver(() => setPlace((last) => {
      const next = placed(element);
      return Math.abs(next.x - last.x) + Math.abs(next.y - last.y) < 1e-4 && next.width === last.width ? last : next;
    }));
    observer.observe(element);
    return () => observer.disconnect();
  }, [hold, placed]);
  // The width shows as a limit while typing, so that fewer words make a narrower box again. The place is worked
  // out once more at the end: the observer may not have seen the last letters yet.
  return <TextField {...props} text={{ ...text, x, y }} maxWidthPx={hold?.widthPx} onSize={onSize} onDone={(words) => {
    const { x, y, width } = field.current ? placed(field.current) : text;
    onDone(words, { x, y, width });
  }} />;
}

/** Words are typed on the slide itself, until the first $ asks for a formula. */
function TextField(props: FieldProps) {
  const { text, slide, placeholder, maxWidthPx, onSize, onDone } = props;
  const field = useRef<HTMLDivElement>(null);
  const [opening] = useState(text.text);
  const [source, setSource] = useState<{ words: string; caret: number } | null>(() => (opening.includes("$") ? { words: opening, caret: opening.length } : null));
  const plain = source === null;
  useEffect(() => {
    if (!plain) return;
    const element = field.current!;
    // React must not own the words while the browser edits them
    element.textContent = opening;
    element.focus();
    window.getSelection()?.selectAllChildren(element);
    window.getSelection()?.collapseToEnd();
  }, [opening, plain]);
  if (source) return <FormulaField {...props} opening={source} />;
  return (
    <div
      ref={(element) => {
        field.current = element;
        return onSize(element);
      }}
      className="slideText is-editing"
      style={{ ...textStyle(text, slide), maxWidth: maxWidthPx }}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={placeholder}
      data-placeholder={placeholder}
      spellCheck={false}
      onInput={(event) => {
        const words = event.currentTarget.innerText.replace(/\n$/, "");
        if (!words.includes("$")) return;
        const before = window.getSelection()!.getRangeAt(0).cloneRange();
        before.setStart(event.currentTarget, 0);
        const caret = before.toString().length;
        // the next key must already land in the box
        flushSync(() => setSource({ words, caret }));
      }}
      onBlur={(event) => {
        if (event.currentTarget.isConnected) onDone(event.currentTarget.innerText.replace(/\n$/, ""));
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === "Escape") event.currentTarget.blur();
      }}
    />
  );
}

const SOURCE_GAP_PX = 12;
const SOURCE_WIDTH_PX = 280;

/** The slide shows the formulas while what is typed stands in a small box under them. */
function FormulaField({ text, slide, placeholder, maxWidthPx, onSize, onDone, opening }: FieldProps & { opening: { words: string; caret: number } }) {
  const [words, setWords] = useState(opening.words);
  const shown = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    box.current!.focus();
    box.current!.setSelectionRange(opening.caret, opening.caret);
  }, [opening]);
  useLayoutEffect(() => {
    const field = box.current!;
    const layer = field.parentElement!.getBoundingClientRect();
    const above = shown.current!.getBoundingClientRect();
    field.style.width = `${Math.min(layer.width, Math.max(SOURCE_WIDTH_PX, Math.min(layer.width * 0.6, above.width)))}px`;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
    const { width, height } = field.getBoundingClientRect();
    const under = above.bottom - layer.top + SOURCE_GAP_PX;
    field.style.left = `${Math.max(0, Math.min(above.left - layer.left, layer.width - width))}px`;
    field.style.top = `${under + height > layer.height ? Math.max(0, above.top - layer.top - SOURCE_GAP_PX - height) : under}px`;
  }, [words, text, slide]);
  return (
    <>
      <div ref={(element) => {
        shown.current = element;
        return onSize(element);
      }} className="slideText is-editing" style={{ ...textStyle(text, slide), maxWidth: maxWidthPx }} data-placeholder={placeholder} onMouseDown={(event) => event.preventDefault()}>
        <Words text={words} />
      </div>
      <textarea
        ref={box}
        className="slideSource"
        aria-label={placeholder}
        rows={1}
        value={words}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        onChange={(event) => setWords(event.target.value)}
        onBlur={() => onDone(words)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === "Escape") event.currentTarget.blur();
        }}
      />
    </>
  );
}

export function Handle({ part, onDown, onMove, onUp }: {
  part: "edge" | "corner";
  onDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onUp: () => void;
}) {
  return (
    <span
      className={`slideText__handle is-${part}`}
      aria-hidden="true"
      onPointerDown={onDown}
      onPointerMove={(event) => {
        event.stopPropagation();
        onMove(event);
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        onUp();
      }}
    />
  );
}

/** The drag that takes a text from the front of the setup to behind it, px. */
const DEPTH_DRAG_PX = 280;
/** the near end of the slider, where a text is in front of everything */
const FRONT_SHARE = 0.08;
const EDGE_ROOM_PX = 24;
const shareOf = (depth: number | undefined) => (depth === undefined ? 0 : FRONT_SHARE + depth * (1 - FRONT_SHARE));
const depthAt = (share: number) => (share < FRONT_SHARE ? undefined : (share - FRONT_SHARE) / (1 - FRONT_SHARE));

/** A track running into the page: wide at the near end, narrow at the far one, with a bead where the text is. */
function DepthTrack({ share, tall, wide, bead }: { share: number; tall: number; wide: number; bead: number }) {
  const far = 0.16;
  const half = (at: number) => (wide / 2) * (1 - at * (1 - far));
  const y = (at: number) => tall * (1 - at);
  // even steps in depth crowd together towards the far end, as sleepers under a railway do
  const steps = tall > 100 ? 6 : 3;
  const sleepers = Array.from({ length: steps + 1 }, (_, step) => {
    const nearness = 1 / (1 + (step / steps) * (1 / far - 1));
    return (1 - nearness) / (1 - far);
  });
  const radius = bead * (1 - share * 0.55);
  return (
    <svg className="depthTrack" width={wide} height={tall} viewBox={`${-wide / 2} 0 ${wide} ${tall}`} aria-hidden="true">
      <path d={`M${-half(0)} ${y(0)}L${-half(1)} ${y(1)}M${half(0)} ${y(0)}L${half(1)} ${y(1)}`} />
      <path className="depthTrack__sleepers" d={sleepers.map((at) => `M${-half(at)} ${y(at)}H${half(at)}`).join("")} />
      <circle cy={y(share)} r={radius} />
    </svg>
  );
}

type DepthPress = { x: number; y: number; nearPx: number; farPx: number; from: number; moved: boolean; now: number | undefined; color: string };

/** Pushes a text into the page, or pulls it out. A tap sends it all the way. */
export function DepthHandle({ depth, onDepth }: { depth: number | undefined; onDepth: (depth: number | undefined, done: boolean) => void }) {
  const handle = useKeptOnSlide();
  const press = useRef<DepthPress | null>(null);
  const [held, setHeld] = useState<DepthPress | null>(null);
  const says = depth === undefined ? "In front" : depth > 0.97 ? "Behind" : "Among the parts";
  const share = shareOf(depth);
  const end = () => {
    press.current = null;
    setHeld(null);
  };
  return (
    <span
      ref={handle}
      className={`slideText__depth${held ? " is-held" : ""}`}
      role="button"
      aria-label={`Depth: ${says}`}
      title="Hold and drag up to push it into the page, down to pull it out"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        const box = event.currentTarget.getBoundingClientRect();
        const y = event.clientY;
        // the bead starts under the finger, and each end stays on the screen
        const nearPx = Math.min(share * DEPTH_DRAG_PX, Math.max(0, window.innerHeight - EDGE_ROOM_PX - y));
        const farPx = Math.min(DEPTH_DRAG_PX - nearPx, Math.max(0, y - EDGE_ROOM_PX));
        press.current = { x: box.left + box.width / 2, y, nearPx, farPx, from: share, moved: false, now: depth, color: getComputedStyle(event.currentTarget).color };
        setHeld(press.current);
      }}
      onPointerMove={(event) => {
        event.stopPropagation();
        const { current } = press;
        if (!current) return;
        const up = current.y - event.clientY;
        current.moved ||= Math.abs(up) > CLICK_SLOP_PX;
        if (!current.moved) return;
        const room = up > 0 ? current.farPx : current.nearPx;
        const part = room ? clamp(up / room, [-1, 1]) : 0;
        current.now = depthAt(current.from + part * (part > 0 ? 1 - current.from : current.from));
        onDepth(current.now, false);
      }}
      onPointerUp={(event) => {
        event.stopPropagation();
        const { current } = press;
        end();
        if (current) onDepth(current.moved ? current.now : depth === undefined ? 1 : undefined, true);
      }}
      onPointerCancel={() => {
        const { current } = press;
        end();
        if (current) onDepth(depthAt(current.from), true);
      }}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <DepthTrack share={share} tall={28} wide={26} bead={5} />
      {held ? createPortal(<HeldTrack press={held} share={share} says={says} />, document.body) : null}
    </span>
  );
}

function HeldTrack({ press, share, says }: { press: DepthPress; share: number; says: string }) {
  const { x, y, nearPx, farPx, from, color } = press;
  const tall = nearPx + farPx;
  // where the ends had to be moved to stay on the screen, the bead still follows the finger
  const at = share < from ? (nearPx * share) / from : nearPx + (from === 1 ? 0 : (farPx * (share - from)) / (1 - from));
  return (
    <span className="depthHeld" style={{ left: x, top: y - farPx, height: tall, color }} aria-hidden="true">
      <DepthTrack share={tall ? at / tall : 0} tall={tall} wide={72} bead={13} />
      <b style={{ top: tall - at }}>{says}</b>
    </span>
  );
}

type Press = {
  id: string;
  part: "text" | "edge" | "corner";
  text: SlideText;
  element: HTMLElement;
  startX: number;
  startY: number;
  box: PxRect;
  others: PxRect[];
  wasSelected: boolean;
  moved: boolean;
};

export type TextPlace = Pick<SlideText, "x" | "y" | "width"> & Partial<Pick<SlideText, "size">>;

/** A text with its right side dragged: its words wrap to the new width. */
function widened(text: SlideText, box: PxRect, dxPx: number, slide: Size): SlideText {
  const unit = slideUnitPx(slide);
  const roomPx = slide.width - slideMarginPx(slide) - box.left;
  return { ...text, width: Math.min(roomPx / unit, clamp((box.width + dxPx) / unit, TEXT_WIDTH_RANGE)) };
}

/** A text with its corner dragged: words and box grow together, as far as the drag goes along the box's diagonal. */
function scaled(text: SlideText, box: PxRect, dxPx: number, dyPx: number): SlideText {
  const { width, height } = box;
  const factor = 1 + (dxPx * width + dyPx * height) / (width ** 2 + height ** 2);
  const size = Math.round(clamp(text.size * factor, TEXT_SIZE_RANGE) * 10) / 10;
  return { ...text, size, width: text.width === undefined ? undefined : clamp((text.width * size) / text.size, TEXT_WIDTH_RANGE) };
}

/** The words of the slide being edited: a drag moves a text, a press selects it, and a second press types in it. */
export function EditableTexts({ texts, slide, selectedId, editingId, onSelect, onEdit, onPlace, onWords, hold, inScene, onDepth, onTurn }: {
  /** the words are drawn in the scene, and only their box is here */
  inScene: (text: SlideText) => boolean;
  /** missing where there is no setup to stand among */
  onDepth?: (id: string, depth: number | undefined, done: boolean) => void;
  onTurn?: (id: string, turn: number | undefined, done: boolean) => void;
  texts: SlideText[];
  slide: Size;
  selectedId: string | null;
  editingId: string | null;
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
  onPlace: (id: string, place: TextPlace) => void;
  onWords: (id: string, words: string, place: Place) => void;
  /** on a split slide, what keeps the text being typed in its half */
  hold: Hold | null;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const [moving, setMoving] = useState<{ id: string; place: TextPlace; guides: SnapGuide[] } | null>(null);
  const margin = slideMarginPx(slide);

  const boxOf = (element: Element): PxRect => {
    const origin = layer.current!.getBoundingClientRect();
    const { left, top, width, height } = element.getBoundingClientRect();
    return { left: left - origin.left + margin, top: top - origin.top + margin, width, height };
  };

  const uprightOf = (element: Element): PxRect => {
    const origin = layer.current!.getBoundingClientRect();
    return uprightBox(element, { left: origin.left - margin, top: origin.top - margin });
  };

  const down = (event: ReactPointerEvent<HTMLElement>, id: string, part: Press["part"]) => {
    if (event.button !== 0 || press.current) return;
    event.stopPropagation();
    const own = layer.current!.querySelector<HTMLElement>(`[data-text-id="${CSS.escape(id)}"]`)!;
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = {
      id, part, text: texts.find((text) => text.id === id)!, element: own, startX: event.clientX, startY: event.clientY, box: uprightOf(own),
      others: boxesBeside(own, boxOf), wasSelected: id === selectedId, moved: false,
    };
  };

  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const { current } = press;
    if (!current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    current.moved ||= Math.hypot(dx, dy) > (event.pointerType === "touch" ? TAP_SLOP_PX : CLICK_SLOP_PX);
    if (!current.moved) return;
    const { text, element } = current;
    if (current.part === "text") {
      const outer = outerBox(current.box, text.turn);
      const { box, guides } = snapBox({ ...outer, left: outer.left + dx, top: outer.top + dy }, current.others, slide);
      const moved = { ...current.box, left: current.box.left + box.left - outer.left, top: current.box.top + box.top - outer.top };
      setMoving({ id: current.id, place: { ...textSpot(moved, slide), width: text.width }, guides });
      return;
    }
    const [right, down] = alongSides(dx, dy, text.turn);
    const resized = current.part === "edge" ? widened(text, current.box, right, slide) : scaled(text, current.box, right, down);
    // the words wrap anew, and only the browser knows how tall that makes them
    const { width, fontSize } = textStyle(resized, slide);
    element.style.fontSize = `${fontSize}px`;
    element.style.width = width === undefined ? "" : `${width}px`;
    const spot = textSpot(keptCorner(current.box, uprightOf(element), text.turn), slide);
    setMoving({ id: current.id, place: { ...spot, width: resized.width, size: resized.size }, guides: [] });
  };

  const up = () => {
    const { current } = press;
    press.current = null;
    if (!current) return;
    if (moving) onPlace(moving.id, moving.place);
    else if (!current.moved && current.part === "text") {
      if (current.wasSelected) onEdit(current.id);
      else onSelect(current.id);
    }
    setMoving(null);
    if (current.moved) onSelect(current.id);
  };

  return (
    <>
      <div className="slideTexts" ref={layer} style={{ inset: margin }}>
        {texts.map((text) => {
          if (text.id === editingId) {
            return <HeldField key={text.id} hold={hold} text={text} slide={slide} placeholder={texts[0] === text ? "Title" : "Text"} onDone={(words, place) => onWords(text.id, words, place)} />;
          }
          const shown = moving?.id === text.id ? { ...text, ...moving.place } : text;
          const selected = text.id === selectedId;
          return (
            <div
              key={text.id}
              data-text-id={text.id}
              className={`slideText is-movable${selected ? " is-selected" : ""}${inScene(text) && moving?.id !== text.id ? " is-inScene" : ""}`}
              style={textStyle(shown, slide)}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              onFocus={() => {
                if (!press.current) onSelect(text.id);
              }}
              onPointerDown={(event) => down(event, text.id, "text")}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={() => {
                press.current = null;
                setMoving(null);
              }}
              onDoubleClick={() => onEdit(text.id)}
            >
              <Words text={text.text} />
              {selected ? (
                <>
                  {onDepth ? <DepthHandle depth={text.depth} onDepth={(depth, done) => onDepth(text.id, depth, done)} /> : null}
                  {onTurn ? <TurnHandle turn={text.turn} onTurn={(turn, done) => onTurn(text.id, turn, done)} /> : null}
                  <Handle part="edge" onDown={(event) => down(event, text.id, "edge")} onMove={move} onUp={up} />
                  <Handle part="corner" onDown={(event) => down(event, text.id, "corner")} onMove={move} onUp={up} />
                </>
              ) : null}
            </div>
          );
        })}
      </div>
      {moving?.guides.map(({ axis, atPx }) => (
        <span key={axis} className={`slideGuide is-${axis}`} style={axis === "x" ? { left: atPx } : { top: atPx }} aria-hidden="true" />
      ))}
    </>
  );
}

/** How far a press of an arrow key moves the selected text, px on a slide of any size. */
export function nudgedPlace(text: SlideText, element: Element, slide: Size, dxPx: number, dyPx: number): TextPlace {
  const { width, height } = uprightBox(element, { left: 0, top: 0 });
  const box = textRect(text, { width, height }, slide);
  return { ...textSpot({ ...box, left: box.left + dxPx, top: box.top + dyPx }, slide), width: text.width };
}
