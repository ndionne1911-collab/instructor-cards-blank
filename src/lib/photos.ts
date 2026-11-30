import { PHOTO_DB_NAME } from "@/lib/types";

export const PHOTO_SIDES = ["front", "back"] as const;
export type PhotoSide = (typeof PHOTO_SIDES)[number];

export type ExportedPhoto = {
  mime: "image/jpeg";
  data: string;
};

export type DisciplinePhotosExport = {
  front?: ExportedPhoto;
  back?: ExportedPhoto;
  ce?: Record<string, ExportedPhoto>;
};

export type ExportedPhotos = Record<string, DisciplinePhotosExport>;

const STORE = "photos";
const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.82;
const MAX_INPUT_BYTES = 20 * 1024 * 1024;
const MAX_BASE64_CHARS = 2_000_000;

type PhotoRecord = {
  disciplineId: string;
  side: PhotoSide;
  blob: Blob;
  updatedAt: string;
};

function photoKey(disciplineId: string, side: PhotoSide): string {
  return `${disciplineId}:${side}`;
}

function openPhotoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(PHOTO_DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open photo storage."));
  });
}

async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await openPhotoDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const store = tx.objectStore(STORE);
      const request = run(store);
      tx.oncomplete = () => resolve((request ? request.result : undefined) as T);
      tx.onerror = () => reject(tx.error ?? new Error("Photo storage failed."));
      if (request) {
        request.onerror = () => reject(request.error ?? new Error("Photo storage failed."));
      }
    });
  } finally {
    db.close();
  }
}

export async function getPhoto(disciplineId: string, side: PhotoSide): Promise<Blob | null> {
  try {
    const record = await withStore<PhotoRecord | undefined>("readonly", (store) => store.get(photoKey(disciplineId, side)));
    return record?.blob ?? null;
  } catch {
    return null;
  }
}

export async function getPhotos(disciplineId: string): Promise<Record<PhotoSide, Blob | null>> {
  const [front, back] = await Promise.all([getPhoto(disciplineId, "front"), getPhoto(disciplineId, "back")]);
  return { front, back };
}

export async function putPhoto(disciplineId: string, side: PhotoSide, blob: Blob): Promise<void> {
  const record: PhotoRecord = { disciplineId, side, blob, updatedAt: new Date().toISOString() };
  await withStore("readwrite", (store) => store.put(record, photoKey(disciplineId, side)));
  emitPhotosChanged(disciplineId);
}

export async function deletePhoto(disciplineId: string, side: PhotoSide): Promise<void> {
  await withStore("readwrite", (store) => store.delete(photoKey(disciplineId, side)));
  emitPhotosChanged(disciplineId);
}


export async function deletePhotosForDiscipline(disciplineId: string): Promise<void> {
  const db = await openPhotoDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const request = store.getAllKeys();
      request.onsuccess = () => {
        for (const key of request.result) {
          const value = String(key);
          if (
            value === photoKey(disciplineId, "front") ||
            value === photoKey(disciplineId, "back") ||
            value.startsWith(`${disciplineId}:ce:`)
          ) {
            store.delete(key);
          }
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Photo storage failed."));
    });
  } finally {
    db.close();
  }
  emitPhotosChanged(disciplineId);
}

function cePhotoKey(disciplineId: string, entryId: string): string {
  return `${disciplineId}:ce:${entryId}`;
}

export async function getCePhoto(disciplineId: string, entryId: string): Promise<Blob | null> {
  try {
    const record = await withStore<{ blob?: Blob } | undefined>("readonly", (store) => store.get(cePhotoKey(disciplineId, entryId)));
    return record?.blob ?? null;
  } catch {
    return null;
  }
}

export async function putCePhoto(disciplineId: string, entryId: string, blob: Blob): Promise<void> {
  const record = { disciplineId, entryId, blob, updatedAt: new Date().toISOString() };
  await withStore("readwrite", (store) => store.put(record, cePhotoKey(disciplineId, entryId)));
  emitPhotosChanged(disciplineId);
}

export async function deleteCePhoto(disciplineId: string, entryId: string): Promise<void> {
  await withStore("readwrite", (store) => store.delete(cePhotoKey(disciplineId, entryId)));
  emitPhotosChanged(disciplineId);
}

export async function clearAllPhotos(): Promise<void> {
  await withStore("readwrite", (store) => store.clear());
  emitPhotosChanged();
}

export async function exportPhotosFor(
  cards: Array<{ id: string; ceEntryIds?: string[] }>,
): Promise<ExportedPhotos> {
  const photos: ExportedPhotos = {};
  for (const card of cards) {
    const bundle: DisciplinePhotosExport = {};
    for (const side of PHOTO_SIDES) {
      const blob = await getPhoto(card.id, side);
      if (!blob) continue;
      bundle[side] = { mime: "image/jpeg", data: await blobToBase64(blob) };
    }
    const ce: Record<string, ExportedPhoto> = {};
    for (const entryId of card.ceEntryIds ?? []) {
      const blob = await getCePhoto(card.id, entryId);
      if (!blob) continue;
      ce[entryId] = { mime: "image/jpeg", data: await blobToBase64(blob) };
    }
    if (Object.keys(ce).length > 0) bundle.ce = ce;
    if (bundle.front || bundle.back || bundle.ce) photos[card.id] = bundle;
  }
  return photos;
}

export async function replaceAllPhotos(photos: ExportedPhotos): Promise<void> {
  await clearAllPhotos();
  for (const [disciplineId, bundle] of Object.entries(photos)) {
    for (const side of PHOTO_SIDES) {
      const entry = bundle[side];
      if (!entry) continue;
      const blob = base64ToBlob(entry.data, "image/jpeg");
      const record: PhotoRecord = { disciplineId, side, blob, updatedAt: new Date().toISOString() };
      await withStore("readwrite", (store) => store.put(record, photoKey(disciplineId, side)));
    }
    for (const [entryId, entry] of Object.entries(bundle.ce ?? {})) {
      const blob = base64ToBlob(entry.data, "image/jpeg");
      const record = { disciplineId, entryId, blob, updatedAt: new Date().toISOString() };
      await withStore("readwrite", (store) => store.put(record, cePhotoKey(disciplineId, entryId)));
    }
  }
  emitPhotosChanged();
}

export function countExportedPhotos(photos: ExportedPhotos): number {
  let count = 0;
  for (const bundle of Object.values(photos)) {
    if (bundle.front) count += 1;
    if (bundle.back) count += 1;
    if (bundle.ce) count += Object.keys(bundle.ce).length;
  }
  return count;
}

export function normalizeExportedPhotos(
  value: unknown,
  idMap: Record<string, string> = {},
): ExportedPhotos {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const photos: ExportedPhotos = {};
  for (const [rawId, pairValue] of Object.entries(value as Record<string, unknown>)) {
    if (!rawId || !pairValue || typeof pairValue !== "object" || Array.isArray(pairValue)) continue;
    const pair = pairValue as Record<string, unknown>;
    const next: DisciplinePhotosExport = {};
    for (const side of PHOTO_SIDES) {
      const photo = normalizeOnePhoto(pair[side]);
      if (photo) next[side] = photo;
    }
    if (pair.ce && typeof pair.ce === "object" && !Array.isArray(pair.ce)) {
      const ce: Record<string, ExportedPhoto> = {};
      for (const [entryId, photoValue] of Object.entries(pair.ce as Record<string, unknown>)) {
        const photo = normalizeOnePhoto(photoValue);
        if (entryId && photo) ce[entryId] = photo;
      }
      if (Object.keys(ce).length > 0) next.ce = ce;
    }
    if (!next.front && !next.back && !next.ce) continue;
    const id = idMap[rawId] ?? rawId;
    photos[id] = next;
  }
  return photos;
}

function normalizeOnePhoto(value: unknown): ExportedPhoto | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.data !== "string") return null;
  const data = record.data.replace(/\s+/g, "");
  if (!data || data.length > MAX_BASE64_CHARS) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return null;
  return { mime: "image/jpeg", data };
}

export async function compressCardPhoto(file: Blob): Promise<Blob> {
  if (file.size > MAX_INPUT_BYTES) {
    throw new Error("That photo is too large. Try a smaller picture of the card.");
  }
  if (file.type && !file.type.startsWith("image/")) {
    throw new Error("That file isn't an image. Choose a photo of the card.");
  }

  const bitmap = await decodeImage(file);
  try {
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Could not process that photo on this device.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("Could not save that photo."))),
        "image/jpeg",
        JPEG_QUALITY,
      );
    });
    return blob;
  } finally {
    if ("close" in bitmap && typeof bitmap.close === "function") bitmap.close();
  }
}

async function decodeImage(file: Blob): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      // Fall through to the HTMLImageElement path.
    }
  }
  return await new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn't an image we can use. Try a photo of the card."));
    };
    image.src = url;
  });
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

function base64ToBlob(data: string, mime: string): Blob {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mime });
}

export const PHOTOS_CHANGED_EVENT = "card-tracker-photos-changed";

function emitPhotosChanged(disciplineId?: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(PHOTOS_CHANGED_EVENT, { detail: { disciplineId } }));
}
