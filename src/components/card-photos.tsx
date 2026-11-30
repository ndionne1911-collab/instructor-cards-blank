"use client";

import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  PHOTOS_CHANGED_EVENT,
  compressCardPhoto,
  deletePhoto,
  getPhotos,
  putPhoto,
  type PhotoSide,
} from "@/lib/photos";
import { cn } from "@/lib/utils";

type PhotoUrls = Record<PhotoSide, string | null>;

export function CardPhotos({ disciplineId, name }: { disciplineId: string; name: string }) {
  const inputId = useId();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [urls, setUrls] = useState<PhotoUrls>({ front: null, back: null });
  const [pendingSide, setPendingSide] = useState<PhotoSide>("front");
  const [viewer, setViewer] = useState<PhotoSide | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const created: string[] = [];

    async function load() {
      const photos = await getPhotos(disciplineId);
      if (cancelled) return;
      const next: PhotoUrls = { front: null, back: null };
      for (const side of ["front", "back"] as const) {
        if (!photos[side]) continue;
        const url = URL.createObjectURL(photos[side]!);
        created.push(url);
        next[side] = url;
      }
      setUrls((current) => {
        if (current.front) URL.revokeObjectURL(current.front);
        if (current.back) URL.revokeObjectURL(current.back);
        return next;
      });
    }

    void load();
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ disciplineId?: string }>).detail;
      if (!detail?.disciplineId || detail.disciplineId === disciplineId) void load();
    };
    window.addEventListener(PHOTOS_CHANGED_EVENT, onChange);
    return () => {
      cancelled = true;
      window.removeEventListener(PHOTOS_CHANGED_EVENT, onChange);
      for (const url of created) URL.revokeObjectURL(url);
    };
  }, [disciplineId]);

  function openPicker(side: PhotoSide, source: "camera" | "gallery") {
    setPendingSide(side);
    setError(null);
    const input = source === "camera" ? cameraRef.current : galleryRef.current;
    if (input) {
      input.value = "";
      input.click();
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await compressCardPhoto(file);
      await putPhoto(disciplineId, pendingSide, blob);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save that photo.");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(side: PhotoSide) {
    setBusy(true);
    setError(null);
    try {
      await deletePhoto(disciplineId, side);
      if (viewer === side) setViewer(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete that photo.");
    } finally {
      setBusy(false);
    }
  }

  const viewingUrl = viewer ? urls[viewer] : null;

  return (
    <section aria-label={`${name} card photos`} className="grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        <PhotoSlot
          side="front"
          name={name}
          url={urls.front}
          busy={busy}
          onView={() => setViewer("front")}
          onCamera={() => openPicker("front", "camera")}
          onGallery={() => openPicker("front", "gallery")}
        />
        <PhotoSlot
          side="back"
          name={name}
          url={urls.back}
          busy={busy}
          onView={() => setViewer("back")}
          onCamera={() => openPicker("back", "camera")}
          onGallery={() => openPicker("back", "gallery")}
        />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Photos stay on this device. They’re included if you export a backup.</p>
      )}

      <input
        id={`${inputId}-camera`}
        ref={cameraRef}
        className="sr-only"
        type="file"
        accept="image/*"
        capture="environment"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => void onFile(event.target.files?.[0])}
      />
      <input
        id={`${inputId}-gallery`}
        ref={galleryRef}
        className="sr-only"
        type="file"
        accept="image/*"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => void onFile(event.target.files?.[0])}
      />

      {viewer && viewingUrl ? (
        <Dialog open onOpenChange={(open) => !open && setViewer(null)}>
          <DialogContent className="max-h-[calc(100dvh-1.5rem)] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-lg">
                {name} · {viewer === "front" ? "Front" : "Back"}
              </DialogTitle>
              <DialogDescription>Saved on this device. You can replace or delete this photo.</DialogDescription>
            </DialogHeader>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={viewingUrl}
              alt={`${viewer === "front" ? "Front" : "Back"} of ${name} card`}
              className="max-h-[60dvh] w-full rounded-xl bg-muted object-contain"
            />
            <DialogFooter className="flex-col gap-2 sm:flex-col">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="h-12"
                  disabled={busy}
                  onClick={() => openPicker(viewer, "camera")}
                >
                  Take photo
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-12"
                  disabled={busy}
                  onClick={() => openPicker(viewer, "gallery")}
                >
                  From gallery
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="destructive" className="h-12" disabled={busy} onClick={() => void onDelete(viewer)}>
                  Delete photo
                </Button>
                <Button type="button" className="h-12 font-semibold" onClick={() => setViewer(null)}>
                  Close
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  );
}

function PhotoSlot({
  side,
  name,
  url,
  busy,
  onView,
  onCamera,
  onGallery,
}: {
  side: PhotoSide;
  name: string;
  url: string | null;
  busy: boolean;
  onView: () => void;
  onCamera: () => void;
  onGallery: () => void;
}) {
  const label = side === "front" ? "Front" : "Back";
  const optional = side === "back" ? " (optional)" : "";

  if (url) {
    return (
      <div className="overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/10">
        <button
          type="button"
          className="relative block aspect-[1.6] w-full"
          onClick={onView}
          aria-label={`View ${label.toLowerCase()} of ${name} card`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" className="h-full w-full object-cover" />
          <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[11px] font-semibold text-white">
            {label}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex aspect-[1.6] flex-col justify-between rounded-xl border border-dashed border-foreground/25 bg-muted/40 p-2",
      )}
    >
      <p className="text-xs font-semibold text-muted-foreground">
        {label}
        {optional}
      </p>
      <div className="grid gap-1.5">
        <Button type="button" variant="outline" className="h-9 px-2 text-xs" disabled={busy} onClick={onCamera}>
          Take photo
        </Button>
        <Button type="button" variant="outline" className="h-9 px-2 text-xs" disabled={busy} onClick={onGallery}>
          From gallery
        </Button>
      </div>
    </div>
  );
}
