"use client";

import "katex/dist/katex.min.css";
import { type CSSProperties, memo, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { type PxRect, type Size, slideMarginPx, slideUnitPx, type SnapGuide, snapBox, textRect, textSpot } from "@/components/builder/slide-layout";
import { wordParts } from "@/components/builder/slide-math";
import { TEXT_SIZE_RANGE, TEXT_WIDTH_RANGE } from "@/components/builder/slides";
import { clamp } from "@/components/builder/builder-constants";
import type { SlideText } from "@/components/builder/types";

export const CLICK_SLOP_PX = 4;
export const TAP_SLOP_PX = 9;

function textStyle({ x, y, size, width }: SlideText, slide: Size): CSSProperties {
  const unit = slideUnitPx(slide);
  return {
    left: `${x * 100}%`,
    top: `${y * 100}%`,
    transform: `translate(${-x * 100}%, ${-y * 100}%)`,
    fontSize: size * unit,
    width: width === undefined ? undefined : width * unit,
  };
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

type FieldProps = { text: SlideText; slide: Size; placeholder: string; onDone: (words: string) => void };

/** Words are typed on the slide itself, until the first $ asks for a formula. */
function TextField(props: FieldProps) {
  const { text, slide, placeholder, onDone } = props;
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
      ref={field}
      className="slideText is-editing"
      style={textStyle(text, slide)}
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
function FormulaField({ text, slide, placeholder, onDone, opening }: FieldProps & { opening: { words: string; caret: number } }) {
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
      <div ref={shown} className="slideText is-editing" style={textStyle(text, slide)} data-placeholder={placeholder} onMouseDown={(event) => event.preventDefault()}>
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
export function EditableTexts({ texts, slide, selectedId, editingId, onSelect, onEdit, onPlace, onWords }: {
  texts: SlideText[];
  slide: Size;
  selectedId: string | null;
  editingId: string | null;
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
  onPlace: (id: string, place: TextPlace) => void;
  onWords: (id: string, words: string) => void;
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

  const down = (event: ReactPointerEvent<HTMLElement>, id: string, part: Press["part"]) => {
    if (event.button !== 0 || press.current) return;
    event.stopPropagation();
    const own = layer.current!.querySelector<HTMLElement>(`[data-text-id="${CSS.escape(id)}"]`)!;
    event.currentTarget.setPointerCapture(event.pointerId);
    press.current = {
      id, part, text: texts.find((text) => text.id === id)!, element: own, startX: event.clientX, startY: event.clientY, box: boxOf(own),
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
      const { box, guides } = snapBox({ ...current.box, left: current.box.left + dx, top: current.box.top + dy }, current.others, slide);
      setMoving({ id: current.id, place: { ...textSpot(box, slide), width: text.width }, guides });
      return;
    }
    const resized = current.part === "edge" ? widened(text, current.box, dx, slide) : scaled(text, current.box, dx, dy);
    // the words wrap anew, and only the browser knows how tall that makes them
    const { width, fontSize } = textStyle(resized, slide);
    element.style.fontSize = `${fontSize}px`;
    element.style.width = width === undefined ? "" : `${width}px`;
    const wrapped = boxOf(element);
    const spot = textSpot({ ...wrapped, left: current.box.left, top: current.box.top }, slide);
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
            return <TextField key={text.id} text={text} slide={slide} placeholder={texts[0] === text ? "Title" : "Text"} onDone={(words) => onWords(text.id, words)} />;
          }
          const shown = moving?.id === text.id ? { ...text, ...moving.place } : text;
          const selected = text.id === selectedId;
          return (
            <div
              key={text.id}
              data-text-id={text.id}
              className={`slideText is-movable${selected ? " is-selected" : ""}`}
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
  const { width, height } = element.getBoundingClientRect();
  const box = textRect(text, { width, height }, slide);
  return { ...textSpot({ ...box, left: box.left + dxPx, top: box.top + dyPx }, slide), width: text.width };
}
