// Texts and pictures with a depth are drawn in the scene, each on a plane that faces the camera, so parts nearer than it cover it.

import { CanvasTexture, LinearFilter, Mesh, MeshBasicMaterial, type PerspectiveCamera, PlaneGeometry, type Scene, SRGBColorSpace, Texture, Vector3 } from "three";

import { pictureRect, type PxRect, type Size, slideMarginPx, slideUnitPx, textRect } from "./slide-layout.ts";
import { BULLET, slideHtml } from "./slide-markdown.ts";
import { pictureImage } from "./picture-store.ts";
import type { SlidePicture, SlideText } from "./scene-model.ts";

const PAD_PX = 6;
type Plane = { mesh: Mesh<PlaneGeometry, MeshBasicMaterial>; key: string; box: PxRect; pad: number; used: boolean };
export type PlacedWords = { item: SlideText | SlidePicture; distanceMm: number; shiftPx: number };

type Run = { text: string; left: number; baseline: number; font: string; color: string };
type Patch = { left: number; top: number; width: number; height: number; color: string };
type Shape = { path: string; x: number; y: number; scale: number; clip: Patch };
type Laid = { runs: Run[]; patches: Patch[]; shapes: Shape[]; width: number; height: number };

/** Lets the browser lay the words out as on the slide, and reads off where each letter, line and root sign came to stand. */
function layOut(text: SlideText, host: HTMLElement, fontPx: number, widthPx: number | undefined, roomPx: number): Laid {
  const box = document.createElement("div");
  box.className = "slideText";
  box.style.cssText = `left:0;top:0;visibility:hidden;max-width:${roomPx}px;font-size:${fontPx}px;${widthPx === undefined ? "" : `width:${widthPx}px`}`;
  box.innerHTML = slideHtml(text.text);
  // what screen readers get, drawn nowhere
  for (const spoken of box.querySelectorAll(".katex-mathml")) spoken.remove();
  host.appendChild(box);
  const origin = box.getBoundingClientRect();
  const at = (rect: DOMRect) => ({ left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height });
  const patches: Patch[] = [];
  const shapes: Shape[] = [];
  for (const code of box.querySelectorAll(".mdCode, code")) {
    for (const rect of code.getClientRects()) patches.push({ ...at(rect), color: getComputedStyle(code).backgroundColor });
  }
  for (const element of box.querySelectorAll<HTMLElement>(".katex-html *")) {
    const style = getComputedStyle(element);
    const line = parseFloat(style.borderBottomWidth);
    const rect = at(element.getBoundingClientRect());
    if (line > 0 && style.borderBottomStyle !== "none") patches.push({ ...rect, top: rect.top + rect.height - line, height: line, color: style.borderBottomColor });
  }
  for (const svg of box.querySelectorAll<SVGSVGElement>(".katex-html svg")) {
    const rect = at(svg.getBoundingClientRect());
    const color = getComputedStyle(svg).fill;
    const { width: wide, height: tall, x, y } = svg.viewBox.baseVal;
    const clip = { ...at(svg.parentElement!.getBoundingClientRect()), color };
    for (const path of svg.querySelectorAll("path")) {
      const scale = wide && tall ? Math.max(rect.width / wide, rect.height / tall) : 1;
      const slack = svg.getAttribute("preserveAspectRatio")?.startsWith("xMax") ? rect.width - wide * scale : svg.getAttribute("preserveAspectRatio")?.startsWith("xMid") ? (rect.width - wide * scale) / 2 : 0;
      shapes.push({ path: path.getAttribute("d") ?? "", x: rect.left + slack - x * scale, y: rect.top - y * scale, scale, clip });
    }
  }
  const runs: Run[] = [];
  const range = document.createRange();
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  const pen = document.createElement("canvas").getContext("2d")!;
  while (walk.nextNode()) {
    const node = walk.currentNode as Text;
    const style = getComputedStyle(node.parentElement!);
    const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    pen.font = font;
    const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = pen.measureText("x");
    let run: (Run & { top: number }) | null = null;
    for (let place = 0; place < node.length; place += 1) {
      range.setStart(node, place);
      range.setEnd(node, place + 1);
      const rect = range.getClientRects()[0];
      if (!rect || node.data[place] === "\u200b") continue;
      if (run && Math.abs(rect.top - run.top) < 2) run.text += node.data[place];
      else {
        run = { text: node.data[place], left: rect.left - origin.left, top: rect.top, baseline: rect.top - origin.top + (rect.height - up - down) / 2 + up, font, color: style.color };
        runs.push(run);
      }
    }
    if (run && node.parentElement!.classList.contains("is-bullet")) {
      Object.assign(run, { text: BULLET, left: node.parentElement!.getBoundingClientRect().left - origin.left, color: getComputedStyle(box).color });
    }
  }
  box.remove();
  return { runs, patches, shapes, width: origin.width, height: origin.height };
}

export class WordPlanes {
  private planes = new Map<string, Plane>();
  private scene: Scene;
  private host: HTMLElement;
  private images = new Map<string, HTMLImageElement | null | undefined>();
  /** whether the wait for a font is over */
  private fonts = new Map<string, boolean>();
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

  /** Each font is waited for once: a list of fonts with one that this computer lacks never counts as loaded. */
  private waitsFor(fonts: Set<string>): boolean {
    for (const font of fonts) {
      if (this.fonts.has(font)) continue;
      const isHere = document.fonts.check(font);
      this.fonts.set(font, isHere);
      if (!isHere) void document.fonts.load(font).catch(() => {}).then(() => {
        this.fonts.set(font, true);
        this.onLoaded();
      });
    }
    return [...fonts].some((font) => !this.fonts.get(font));
  }

  private paint(text: SlideText, slide: Size): Plane | null {
    const dpr = Math.min(3, Math.max(2, window.devicePixelRatio));
    const style = getComputedStyle(this.host);
    const color = style.getPropertyValue("--foreground").trim() || "#fff";
    const family = style.getPropertyValue("--slide-font").trim() || style.fontFamily;
    const key = [text.text, text.x, text.y, text.size, text.width, slide.width, slide.height, color, family].join("|");
    const old = this.planes.get(text.id);
    if (old?.key === key) return old;
    const unit = slideUnitPx(slide);
    const { runs, patches, shapes, width, height } = layOut(text, this.host.closest<HTMLElement>(".slidesTool")!, text.size * unit, text.width === undefined ? undefined : text.width * unit, slide.width - 2 * slideMarginPx(slide));
    if (this.waitsFor(new Set(runs.map(({ font }) => font)))) return old ?? null;
    const box = textRect(text, { width, height }, slide);
    const canvas = document.createElement("canvas");
    const pen = canvas.getContext("2d")!;
    // a large formula reaches over the edges of its line
    const pad = PAD_PX + (text.text.includes("$") ? text.size * unit * 0.4 : 0);
    canvas.width = Math.ceil((width + 2 * pad) * dpr);
    canvas.height = Math.ceil((height + 2 * pad) * dpr);
    pen.scale(dpr, dpr);
    pen.translate(pad, pad);
    for (const patch of patches) {
      pen.fillStyle = patch.color;
      pen.fillRect(patch.left, patch.top, patch.width, patch.height);
    }
    for (const { path, x, y, scale, clip } of shapes) {
      pen.save();
      pen.beginPath();
      pen.rect(clip.left, clip.top, clip.width, clip.height);
      pen.clip();
      pen.translate(x, y);
      pen.scale(scale, scale);
      pen.fillStyle = clip.color;
      pen.fill(new Path2D(path));
      pen.restore();
    }
    // any spacing at all stops the font joining "oe" into one letter
    pen.letterSpacing = "0.01px";
    for (const run of runs) {
      pen.font = run.font;
      pen.fillStyle = run.color;
      pen.fillText(run.text, run.left, run.baseline);
    }
    const map = new CanvasTexture(canvas);
    map.minFilter = LinearFilter;
    map.generateMipmaps = false;
    return this.keep(text.id, map, key, box, pad);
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
