"use client";

import { type PointerEvent as ReactPointerEvent, useRef, useState } from "react";

import { clamp } from "@/components/builder/builder-constants";
import { Icon } from "@/components/builder/builder-icons";
import { usePictureUrl } from "@/components/builder/picture-store";
import { pictureRect, pictureSpot, type PxRect, type Size, slideUnitPx, type SnapGuide, snapBox } from "@/components/builder/slide-layout";
import { boxesBeside, CLICK_SLOP_PX, Handle, TAP_SLOP_PX } from "@/components/builder/slide-texts";
import { PICTURE_WIDTH_RANGE } from "@/components/builder/slides";
import type { SlidePicture } from "@/components/builder/types";

function Picture({ name }: { name: string }) {
  const url = usePictureUrl(name);
  if (url) return <img src={url} alt="" draggable={false} />; // eslint-disable-line @next/next/no-img-element -- it is in this browser, not on a server
  return url === null ? <span className="slidePicture__missing" title="This picture isn't in this browser. Open the talk's .json to bring it in."><Icon name="image" size={28} off /></span> : null;
}

/** A slide's pictures, on the slide itself and on its thumbnail. */
export function SlidePictures({ pictures, slide }: { pictures: SlidePicture[]; slide: Size }) {
  return pictures.map((picture) => <div key={picture.id} className="slidePicture" style={pictureRect(picture, slide)}><Picture name={picture.picture} /></div>);
}

export type PicturePlace = Pick<SlidePicture, "x" | "y" | "width">;

type Press = { picture: SlidePicture; part: "picture" | "corner"; startX: number; startY: number; box: PxRect; others: PxRect[]; moved: boolean };

/** A picture with its corner dragged, as far as the drag goes along its diagonal, up to the slide's edges. */
function resized({ ratio }: SlidePicture, box: PxRect, dxPx: number, dyPx: number, slide: Size): PxRect {
  const factor = 1 + (dxPx * box.width + dyPx * box.height) / (box.width ** 2 + box.height ** 2);
  const width = Math.min(Math.max(box.width * factor, PICTURE_WIDTH_RANGE[0] * slideUnitPx(slide)), slide.width - box.left, (slide.height - box.top) * ratio);
  return { left: box.left, top: box.top, width, height: width / ratio };
}

const placeOf = (box: PxRect, slide: Size): PicturePlace => ({ ...pictureSpot(box, slide), width: clamp(box.width / slideUnitPx(slide), PICTURE_WIDTH_RANGE) });

/** The pictures of the slide being edited: a press selects one, a drag moves it, and its corner resizes it. */
export function EditablePictures({ pictures, slide, selectedId, onSelect, onPlace }: {
  pictures: SlidePicture[];
  slide: Size;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onPlace: (id: string, place: PicturePlace) => void;
}) {
  const press = useRef<Press | null>(null);
  const [moving, setMoving] = useState<{ id: string; place: PicturePlace; guides: SnapGuide[] } | null>(null);

  const down = (event: ReactPointerEvent<HTMLElement>, picture: SlidePicture, part: Press["part"]) => {
    if (event.button !== 0 || press.current) return;
    event.stopPropagation();
    const own = event.currentTarget.closest("[data-picture-id]")!;
    const origin = own.closest(".slideOver")!.getBoundingClientRect();
    const boxOf = (element: Element): PxRect => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return { left: left - origin.left, top: top - origin.top, width, height };
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    const edges = { left: 0, top: 0, width: slide.width, height: slide.height };
    press.current = { picture, part, startX: event.clientX, startY: event.clientY, box: pictureRect(picture, slide), others: [edges, ...boxesBeside(own, boxOf)], moved: false };
  };

  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const { current } = press;
    if (!current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { picture, box } = current;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    current.moved ||= Math.hypot(dx, dy) > (event.pointerType === "touch" ? TAP_SLOP_PX : CLICK_SLOP_PX);
    if (!current.moved) return;
    if (current.part === "corner") {
      setMoving({ id: picture.id, place: placeOf(resized(picture, box, dx, dy, slide), slide), guides: [] });
      return;
    }
    const snapped = snapBox({ ...box, left: box.left + dx, top: box.top + dy }, current.others, slide);
    setMoving({ id: picture.id, place: { ...pictureSpot(snapped.box, slide), width: picture.width }, guides: snapped.guides });
  };

  const up = () => {
    const { current } = press;
    press.current = null;
    if (!current) return;
    if (moving) onPlace(moving.id, moving.place);
    setMoving(null);
    onSelect(current.picture.id);
  };

  return (
    <>
      {pictures.map((picture) => {
        const selected = picture.id === selectedId;
        return (
          <div
            key={picture.id}
            data-picture-id={picture.id}
            className={`slidePicture is-movable${selected ? " is-selected" : ""}`}
            style={pictureRect(moving?.id === picture.id ? { ...picture, ...moving.place } : picture, slide)}
            role="button"
            tabIndex={0}
            aria-label="Picture"
            aria-pressed={selected}
            onFocus={() => {
              if (!press.current) onSelect(picture.id);
            }}
            onPointerDown={(event) => down(event, picture, "picture")}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => {
              press.current = null;
              setMoving(null);
            }}
          >
            <Picture name={picture.picture} />
            {selected ? <Handle part="corner" onDown={(event) => down(event, picture, "corner")} onMove={move} onUp={up} /> : null}
          </div>
        );
      })}
      {moving?.guides.map(({ axis, atPx }) => (
        <span key={axis} className={`slideGuide is-${axis}`} style={axis === "x" ? { left: atPx } : { top: atPx }} aria-hidden="true" />
      ))}
    </>
  );
}

/** How far a press of an arrow key moves the selected picture, px on a slide of any size. */
export function nudgedPicture(picture: SlidePicture, slide: Size, dxPx: number, dyPx: number): PicturePlace {
  const box = pictureRect(picture, slide);
  return { ...pictureSpot({ ...box, left: box.left + dxPx, top: box.top + dyPx }, slide), width: picture.width };
}
