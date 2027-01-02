// Texts and pictures with a depth are drawn in the scene, each on a plane that faces the camera, so parts nearer than it cover it.

import { CanvasTexture, LinearFilter, Mesh, MeshBasicMaterial, type PerspectiveCamera, PlaneGeometry, type Scene, SRGBColorSpace, Texture, Vector3 } from "three";

import { pictureRect, type PxRect, type Size, slideMarginPx, slideUnitPx, textRect } from "./slide-layout.ts";
import { pictureImage } from "./picture-store.ts";
import type { SlidePicture, SlideText } from "./scene-model.ts";

const LINE = 1.15;
const PAD_PX = 6;
type Plane = { mesh: Mesh<PlaneGeometry, MeshBasicMaterial>; key: string; box: PxRect; pad: number; used: boolean };
export type PlacedWords = { item: SlideText | SlidePicture; distanceMm: number; shiftPx: number };

function linesOf(words: string, wide: number, measure: (line: string) => number): string[] {
  return words.split("\n").flatMap((row) => {
    const lines = [""];
    for (const word of row.split(/(?<= )/)) {
      if (lines.at(-1) && measure((lines.at(-1)! + word).trimEnd()) > wide + 1) lines.push(word);
      else lines[lines.length - 1] += word;
    }
    return lines;
  });
}

export class WordPlanes {
  private planes = new Map<string, Plane>();
  private scene: Scene;
  private host: HTMLElement;
  private images = new Map<string, HTMLImageElement | null | undefined>();
  private onLoaded: () => void;
  constructor(scene: Scene, host: HTMLElement, onLoaded: () => void) { this.scene = scene; this.host = host; this.onLoaded = onLoaded; }

  private hang(item: SlidePicture, slide: Size): Plane | null {
    const { picture } = item;
    if (!this.images.has(picture)) {
      this.images.set(picture, undefined);
      void pictureImage(picture).then((image) => {
        this.images.set(picture, image);
        this.onLoaded();
      });
    }
    const image = this.images.get(picture);
    if (!image) return null;
    const box = pictureRect(item, slide);
    const old = this.planes.get(item.id);
    if (old?.key === picture) {
      old.box = box;
      return old;
    }
    const map = new Texture(image);
    map.needsUpdate = true;
    return this.keep(item.id, map, picture, box, 0);
  }

  private keep(id: string, map: Texture, key: string, box: PxRect, pad: number): Plane {
    const old = this.planes.get(id);
    map.colorSpace = SRGBColorSpace;
    const mesh = old?.mesh ?? new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ transparent: true, alphaTest: 0.02, toneMapped: false }));
    mesh.material.map?.dispose();
    mesh.material.map = map;
    mesh.material.needsUpdate = true;
    mesh.frustumCulled = false;
    // before the beams and glass, which then lie in front of it or behind it point by point; sorted by distance
    // like other see-through things, it would jump past a whole beam at once
    mesh.renderOrder = -0.5;
    mesh.raycast = () => {};
    if (!old) this.scene.add(mesh);
    const plane = { mesh, key, box, pad, used: true };
    this.planes.set(id, plane);
    return plane;
  }

  private paint(text: SlideText, slide: Size): Plane {
    const dpr = Math.min(3, Math.max(2, window.devicePixelRatio));
    const style = getComputedStyle(this.host);
    const color = style.getPropertyValue("--foreground").trim() || "#fff";
    const family = style.getPropertyValue("--slide-font").trim() || style.fontFamily;
    const key = [text.text, text.x, text.y, text.size, text.width, slide.width, slide.height, color, family].join("|");
    const old = this.planes.get(text.id);
    if (old?.key === key) return old;
    const fontPx = text.size * slideUnitPx(slide);
    const canvas = document.createElement("canvas");
    const pen = canvas.getContext("2d")!;
    const setUp = () => {
      pen.font = `400 ${fontPx}px ${family}`;
      // any spacing at all stops the font joining "oe" into one letter
      pen.letterSpacing = "0.01px";
      pen.fillStyle = color;
      pen.textBaseline = "alphabetic";
    };
    setUp();
    const room = slide.width - 2 * slideMarginPx(slide);
    const wide = Math.min(room, text.width === undefined ? room : text.width * slideUnitPx(slide));
    const lines = linesOf(text.text, wide, (line) => pen.measureText(line).width);
    const width = text.width === undefined ? Math.max(...lines.map((line) => pen.measureText(line.trimEnd()).width)) : wide;
    const box = textRect(text, { width, height: lines.length * LINE * fontPx }, slide);
    canvas.width = Math.ceil((box.width + 2 * PAD_PX) * dpr);
    canvas.height = Math.ceil((box.height + 2 * PAD_PX) * dpr);
    pen.scale(dpr, dpr);
    setUp();
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText("x");
    lines.forEach((line, row) => pen.fillText(line.trimEnd(), PAD_PX, PAD_PX + row * LINE * fontPx + (LINE * fontPx - up - down) / 2 + up));
    const map = new CanvasTexture(canvas);
    map.minFilter = LinearFilter;
    map.generateMipmaps = false;
    return this.keep(text.id, map, key, box, PAD_PX);
  }

  /** Stands the words where they would be on the slide, that far from the camera. */
  place(words: PlacedWords[], camera: PerspectiveCamera, slide: Size) {
    for (const plane of this.planes.values()) plane.used = false;
    const corner = (x: number, y: number, distance: number) => {
      const point = new Vector3((x / slide.width) * 2 - 1, 1 - (y / slide.height) * 2, 0.5).applyMatrix4(camera.projectionMatrixInverse);
      return point.multiplyScalar(-distance / point.z);
    };
    for (const { item, distanceMm, shiftPx } of words) {
      const plane = "text" in item ? this.paint(item, slide) : this.hang(item, slide);
      if (!plane) continue;
      const { pad } = plane;
      const { left, top, width, height } = plane.box;
      const a = corner(left - pad + shiftPx, top - pad, distanceMm);
      const b = corner(left + width + pad + shiftPx, top + height + pad, distanceMm);
      plane.used = true;
      plane.mesh.quaternion.copy(camera.quaternion);
      plane.mesh.rotateZ((-(item.turn ?? 0) * Math.PI) / 180);
      plane.mesh.scale.set(b.x - a.x, a.y - b.y, 1);
      plane.mesh.position.copy(a.add(b).multiplyScalar(0.5)).applyMatrix4(camera.matrixWorld);
    }
    for (const [id, plane] of this.planes) {
      plane.mesh.visible = plane.used;
      if (plane.used) continue;
      this.scene.remove(plane.mesh);
      plane.mesh.material.map?.dispose();
      plane.mesh.material.dispose();
      plane.mesh.geometry.dispose();
      this.planes.delete(id);
    }
  }

  /** The items drawn now; a picture still loading isn't. */
  standing(): string {
    return [...this.planes.keys()].sort().join(" ");
  }

  forget() { for (const plane of this.planes.values()) plane.key = ""; }
}
