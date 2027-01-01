"use client";

// The pictures on slides. A Setup only names them (ADR 0004): the browser's storage for a Setup holds about
// 5 MB and undo copies the whole Setup, so the pictures themselves are kept in IndexedDB.

import { useEffect, useSyncExternalStore } from "react";

import { SCENE_TEXT_MAX_BYTES } from "@/components/builder/scene-text";
import { pictureNames } from "@/components/builder/slides";
import { type BuilderSceneData, serializeScene } from "@/components/builder/types";

const DATABASE = "quop-pictures";
const PICTURES = "pictures";
/** Twice the width of a full HD projector would show no more; a phone's photo is over 4000 px wide. */
const LONGEST_SIDE_PX = 2560;
const QUALITY = 0.9;
/** A canvas would keep one frame of the first and only the pixels of the second. */
const KEPT_AS_THEY_ARE = ["image/gif", "image/svg+xml"];
const FILE_MAX_BYTES = 200_000_000;

let opening: Promise<IDBDatabase> | null = null;
function database(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(PICTURES);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function stored(name: string): Promise<Blob | undefined> {
  const request = (await database()).transaction(PICTURES).objectStore(PICTURES).get(name);
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as Blob | undefined);
    request.onerror = () => reject(request.error);
  });
}

async function store(name: string, picture: Blob): Promise<void> {
  const change = (await database()).transaction(PICTURES, "readwrite");
  change.objectStore(PICTURES).put(picture, name);
  return new Promise((resolve, reject) => {
    change.oncomplete = () => resolve();
    change.onerror = () => reject(change.error);
    change.onabort = () => reject(change.error);
  });
}

type Shown = { picture: Blob; url: string } | null;
/** The pictures asked for so far, by name; null is one this browser doesn't have. */
const shown = new Map<string, Shown>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
function show(name: string, picture: Blob | undefined) {
  if (shown.get(name)) return;
  shown.set(name, picture ? { picture, url: URL.createObjectURL(picture) } : null);
  listeners.forEach((listener) => listener());
}

/** Where a picture can be shown from: undefined while it is looked up, null when this browser doesn't have it. */
export function usePictureUrl(name: string): string | null | undefined {
  const found = useSyncExternalStore(subscribe, () => shown.get(name));
  useEffect(() => {
    if (!shown.has(name)) stored(name).then((picture) => show(name, picture), () => show(name, undefined));
  }, [name]);
  return found === null ? null : found?.url;
}

/** The picture to draw from, once it is read; null when this browser doesn't have it. */
export async function pictureImage(name: string): Promise<HTMLImageElement | null> {
  if (!shown.has(name)) show(name, await stored(name).catch(() => undefined));
  const url = shown.get(name)?.url;
  if (!url) return null;
  const image = new Image();
  image.src = url;
  return image.decode().then(() => image, () => null);
}

/** A picture is named by its content, so the same one is kept once and a name never means two pictures. */
async function nameOf(picture: Blob): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await picture.arrayBuffer()));
  return [...digest.slice(0, 16)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** The picture at a size a slide can use, with its width over its height. Throws when the browser can't read it. */
async function fitted(file: Blob): Promise<{ picture: Blob; ratio: number }> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth, naturalHeight } = image;
    const ratio = naturalWidth && naturalHeight ? naturalWidth / naturalHeight : 1;
    const scale = LONGEST_SIDE_PX / Math.max(naturalWidth, naturalHeight);
    if (scale >= 1 || KEPT_AS_THEY_ARE.includes(file.type)) return { picture: file, ratio };
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(naturalWidth * scale);
    canvas.height = Math.round(naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
    // a PNG may be see-through or a sharp plot, which JPEG would spoil
    const smaller = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type === "image/jpeg" ? "image/jpeg" : "image/png", QUALITY));
    return { picture: smaller && smaller.size < file.size ? smaller : file, ratio };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Keeps a picture for the talk. `kept` is false when the browser refuses to store it, and it lasts until the page is closed. */
export async function keepPicture(file: Blob): Promise<{ name: string; ratio: number; kept: boolean }> {
  const { picture, ratio } = await fitted(file);
  const name = await nameOf(picture);
  const kept = await store(name, picture).then(() => true, () => false);
  show(name, picture);
  return { name, ratio, kept };
}

const asDataUrl = (picture: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result as string);
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(picture);
});

/** A Setup's file text, with the pictures its slides name inside it. */
export async function setupFileText(scene: BuilderSceneData): Promise<string> {
  const text = serializeScene(scene);
  const pictures: Record<string, string> = {};
  for (const name of pictureNames(scene)) {
    const picture = shown.get(name)?.picture ?? await stored(name).catch(() => undefined);
    if (picture) pictures[name] = await asDataUrl(picture);
  }
  return Object.keys(pictures).length ? JSON.stringify({ ...JSON.parse(text), pictures }, null, 2) : text;
}

/** Keeps the pictures in a file's text, and gives the text back without them. */
async function unpacked(text: string): Promise<string> {
  let file: { pictures?: unknown } | null;
  try {
    file = JSON.parse(text);
  } catch {
    return text;
  }
  if (!file || typeof file !== "object" || !file.pictures || typeof file.pictures !== "object") return text;
  const { pictures, ...setup } = file;
  for (const [name, url] of Object.entries(pictures as Record<string, unknown>)) {
    if (typeof url !== "string" || !url.startsWith("data:image/")) continue;
    const picture = await fetch(url).then((response) => response.blob(), () => null);
    if (!picture || (await nameOf(picture)) !== name) continue;
    await store(name, picture).catch(() => {});
    show(name, picture);
  }
  return JSON.stringify(setup, null, 2);
}

/** The Setup text of an opened file, or null when it is larger than any Setup. Its pictures are kept on the way. */
export async function readSetupFile(file: File): Promise<string | null> {
  if (file.size > FILE_MAX_BYTES) return null;
  const text = await unpacked(await file.text());
  return new TextEncoder().encode(text).length > SCENE_TEXT_MAX_BYTES ? null : text;
}
