"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addCeEntry,
  ceEntriesInCycle,
  ceHoursLogged,
  ceUnitLabel,
  emptyCeDraft,
  formatHours,
  parseCeDraft,
  removeCeEntry,
  usedCeCategories,
  type CeDraft,
} from "@/lib/cards";
import { formatDate } from "@/lib/dates";
import {
  PHOTOS_CHANGED_EVENT,
  compressCardPhoto,
  deleteCePhoto,
  getCePhoto,
  putCePhoto,
} from "@/lib/photos";
import type { CeEntry, Discipline } from "@/lib/types";
import { cn } from "@/lib/utils";

export function CeSection({
  discipline,
  today,
  onUpdate,
}: {
  discipline: Discipline;
  today: Date;
  onUpdate: (recipe: (current: Discipline) => Discipline) => void;
}) {
  const [open, setOpen] = useState(false);
  const [viewer, setViewer] = useState<CeEntry | null>(null);
  const required = discipline.ceHoursRequired;
  const logged = ceHoursLogged(discipline);
  const unit = ceUnitLabel(discipline);
  const entries = ceEntriesInCycle(discipline).slice().reverse();
  const met = required !== null && logged + 1e-9 >= required;
  const needed = required === null ? null : Math.max(0, Math.round((required - logged) * 100) / 100);
  const percent = required && required > 0 ? Math.min(100, Math.round((logged / required) * 100)) : 0;

  return (
    <section aria-label={`${discipline.name} continuing education`} className="grid gap-3">
      <div className="rounded-xl bg-muted px-3 py-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold">Continuing education</h3>
            {required === null && logged === 0 ? (
              <p className="mt-1 text-sm text-muted-foreground">
                Optional. Track hours, CEUs, credits, PDHs, or any unit you choose. Set a requirement in Edit if you need one.
              </p>
            ) : required === null ? (
              <p className="mt-1 text-lg font-semibold tabular-nums leading-snug">
                {formatHours(logged)} {unit} logged
              </p>
            ) : (
              <p className="mt-1 text-lg font-semibold tabular-nums leading-snug">
                {formatHours(logged)} of {formatHours(required)} {unit}
              </p>
            )}
          </div>
        </div>
        {required !== null ? (
          <>
            <div
              className="mt-3 h-2 overflow-hidden rounded-full bg-background"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={required}
              aria-valuenow={logged}
              aria-label={`Continuing education progress: ${formatHours(logged)} of ${formatHours(required)} ${unit}`}
            >
              <div
                className={cn("h-full rounded-full", met ? "bg-status-ok" : "bg-status-requirement")}
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {met ? "Requirement met." : `${formatHours(needed ?? 0)} ${unit} still needed.`}
            </p>
          </>
        ) : null}
        <Button type="button" className="mt-3 h-11 w-full font-semibold" onClick={() => setOpen(true)}>
          Log continuing education
        </Button>
      </div>

      {entries.length > 0 ? (
        <ul className="divide-y divide-border rounded-xl ring-1 ring-foreground/10">
          {entries.map((entry) => (
            <CeEntryRow
              key={entry.id}
              disciplineId={discipline.id}
              entry={entry}
              unit={ceUnitLabel(discipline, entry.hours === 1)}
              onView={() => setViewer(entry)}
              onDelete={() => {
                onUpdate((current) => removeCeEntry(current, entry.id));
                void deleteCePhoto(discipline.id, entry.id);
              }}
            />
          ))}
        </ul>
      ) : null}

      {open ? (
        <LogCeDialog
          discipline={discipline}
          today={today}
          onClose={() => setOpen(false)}
          onSave={(value, photo) => {
            const withId = { ...value, id: crypto.randomUUID() };
            onUpdate((current) => addCeEntry(current, withId));
            if (photo) void putCePhoto(discipline.id, withId.id, photo);
            setOpen(false);
          }}
        />
      ) : null}

      {viewer ? (
        <CePhotoDialog
          disciplineId={discipline.id}
          entry={viewer}
          unit={unit}
          onClose={() => setViewer(null)}
        />
      ) : null}
    </section>
  );
}

function CeEntryRow({
  disciplineId,
  entry,
  unit,
  onView,
  onDelete,
}: {
  disciplineId: string;
  entry: CeEntry;
  unit: string;
  onView: () => void;
  onDelete: () => void;
}) {
  const [thumb, setThumb] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;
    void getCePhoto(disciplineId, entry.id).then((blob) => {
      if (cancelled || !blob) return;
      url = URL.createObjectURL(blob);
      setThumb(url);
    });
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ disciplineId?: string }>).detail;
      if (detail?.disciplineId && detail.disciplineId !== disciplineId) return;
      void getCePhoto(disciplineId, entry.id).then((blob) => {
        if (url) URL.revokeObjectURL(url);
        url = blob ? URL.createObjectURL(blob) : null;
        setThumb(url);
      });
    };
    window.addEventListener(PHOTOS_CHANGED_EVENT, onChange);
    return () => {
      cancelled = true;
      window.removeEventListener(PHOTOS_CHANGED_EVENT, onChange);
      if (url) URL.revokeObjectURL(url);
    };
  }, [disciplineId, entry.id]);

  return (
    <li className="flex items-start gap-3 px-3 py-3">
      {thumb ? (
        <button
          type="button"
          className="h-12 w-16 shrink-0 overflow-hidden rounded-md bg-muted ring-1 ring-foreground/10"
          onClick={onView}
          aria-label={`View certificate photo for ${entry.title}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumb} alt="" className="h-full w-full object-cover" />
        </button>
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="font-medium leading-snug">{entry.title}</p>
        <p className="text-sm text-muted-foreground">
          <time dateTime={entry.date}>{formatDate(entry.date)}</time>
          {entry.category ? ` · ${entry.category}` : ""}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <p className="text-sm font-semibold tabular-nums">
          {formatHours(entry.hours)} {unit}
        </p>
        <Button type="button" variant="ghost" className="h-8 px-2 text-xs" onClick={onDelete}>
          Delete
        </Button>
      </div>
    </li>
  );
}

function LogCeDialog({
  discipline,
  today,
  onClose,
  onSave,
}: {
  discipline: Discipline;
  today: Date;
  onClose: () => void;
  onSave: (value: { date: string; title: string; hours: number; category: string }, photo: Blob | null) => void;
}) {
  const formId = useId();
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<CeDraft>(() => emptyCeDraft(today));
  const [errors, setErrors] = useState<Partial<Record<keyof CeDraft, string>>>({});
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const categories = usedCeCategories(discipline);
  const unit = (discipline.ceUnit ?? "").trim();
  const amountHint = unit
    ? `Amount in ${unit}. Up to two decimal places.`
    : "Amount in whatever unit you use. You can name the unit in Edit.";

  useEffect(() => {
    if (!photo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  function update<K extends keyof CeDraft>(key: K, value: CeDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setPhotoError(null);
    try {
      setPhoto(await compressCardPhoto(file));
    } catch (caught) {
      setPhotoError(caught instanceof Error ? caught.message : "Could not save that photo.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseCeDraft(draft);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    onSave(parsed.value, photo);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} disablePointerDismissal>
      <DialogContent className="flex max-h-[min(40rem,calc(100dvh-1.5rem))] flex-col gap-3 overflow-hidden sm:max-w-md">
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle className="text-lg">Log continuing education</DialogTitle>
          <DialogDescription>
            Add a course or activity toward {discipline.name}. Category and a photo of the certificate are optional.
          </DialogDescription>
        </DialogHeader>
        <form id={formId} className="flex min-h-0 flex-1 flex-col gap-3" onSubmit={submit} noValidate>
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto pr-1">
            <Field label="Date" htmlFor={`${formId}-date`} error={errors.date}>
              <Input
                id={`${formId}-date`}
                className="h-12 px-3 text-base"
                type="date"
                value={draft.date}
                onChange={(event) => update("date", event.target.value)}
              />
            </Field>
            <Field label="Course or title" htmlFor={`${formId}-title`} error={errors.title}>
              <Input
                id={`${formId}-title`}
                className="h-12 px-3 text-base"
                value={draft.title}
                onChange={(event) => update("title", event.target.value)}
                autoComplete="off"
                placeholder="Course, class, or activity name"
              />
            </Field>
            <Field label={unit ? `Amount (${unit})` : "Amount"} htmlFor={`${formId}-hours`} error={errors.hours} hint={amountHint}>
              <Input
                id={`${formId}-hours`}
                className="h-12 px-3 text-base"
                inputMode="decimal"
                value={draft.hours}
                onChange={(event) => update("hours", event.target.value)}
                placeholder="1.5"
              />
            </Field>
            <Field
              label="Category"
              htmlFor={`${formId}-category`}
              error={errors.category}
              hint="Optional. Use your own category name, if you use categories."
            >
              <Input
                id={`${formId}-category`}
                className="h-12 px-3 text-base"
                value={draft.category}
                onChange={(event) => update("category", event.target.value)}
                list={`${formId}-categories`}
                autoComplete="off"
                placeholder="Optional"
              />
              {categories.length > 0 ? (
                <datalist id={`${formId}-categories`}>
                  {categories.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              ) : null}
            </Field>
            <div className="grid gap-2">
              <p className="text-sm font-medium">Certificate photo</p>
              <p className="text-sm text-muted-foreground">Optional. Stays on this device and is included in a backup.</p>
              {preview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={preview} alt="Certificate preview" className="max-h-40 w-full rounded-xl bg-muted object-contain" />
              ) : null}
              {photoError ? <p className="text-sm text-destructive">{photoError}</p> : null}
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => cameraRef.current?.click()}>
                  Take photo
                </Button>
                <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => galleryRef.current?.click()}>
                  From gallery
                </Button>
              </div>
              {photo ? (
                <Button type="button" variant="ghost" className="h-10" onClick={() => setPhoto(null)}>
                  Remove photo
                </Button>
              ) : null}
              <input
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
                ref={galleryRef}
                className="sr-only"
                type="file"
                accept="image/*"
                aria-hidden="true"
                tabIndex={-1}
                onChange={(event) => void onFile(event.target.files?.[0])}
              />
            </div>
          </div>
          <DialogFooter className="shrink-0 flex-col sm:flex-row">
            <Button type="button" variant="outline" className="h-12" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="h-12 font-semibold" disabled={busy}>
              Save entry
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CePhotoDialog({
  disciplineId,
  entry,
  unit,
  onClose,
}: {
  disciplineId: string;
  entry: CeEntry;
  unit: string;
  onClose: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let current: string | null = null;
    void getCePhoto(disciplineId, entry.id).then((blob) => {
      if (!blob) return;
      current = URL.createObjectURL(blob);
      setUrl(current);
    });
    return () => {
      if (current) URL.revokeObjectURL(current);
    };
  }, [disciplineId, entry.id]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-1.5rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-lg">{entry.title}</DialogTitle>
          <DialogDescription>
            {formatDate(entry.date)}
            {entry.category ? ` · ${entry.category}` : ""} · {formatHours(entry.hours)} {unit}
          </DialogDescription>
        </DialogHeader>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={`Certificate for ${entry.title}`} className="max-h-[60dvh] w-full rounded-xl bg-muted object-contain" />
        ) : (
          <p className="text-sm text-muted-foreground">No photo is saved for this entry.</p>
        )}
        <DialogFooter>
          <Button type="button" className="h-12 font-semibold" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {error ? <p className="text-sm text-destructive">{error}</p> : hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
