"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { DisciplineCard } from "@/components/discipline-card";
import {
  CycleDialog,
  DeleteDialog,
  DisciplineFormDialog,
  ImportDialog,
} from "@/components/discipline-dialogs";
import { Button } from "@/components/ui/button";
import {
  applyDisciplineInput,
  adjustClasses,
  backupFilename,
  createDiscipline,
  createEmptyData,
  draftFromDiscipline,
  emptyDraft,
  rosterTone,
  serializeBackup,
  sortDisciplines,
  startNewCycle,
  summaryText,
  parseBackup,
  parseBackupBundle,
} from "@/lib/cards";
import { todayISO } from "@/lib/dates";
import { readCards, readCardsRaw, subscribeCards, subscribeTheme, readTheme, writeCards, writeTheme } from "@/lib/card-store";
import type { AppData, Discipline, StatusKind } from "@/lib/types";
import { cn } from "@/lib/utils";
import { BASE_PATH } from "@/lib/base-path";
import {
  clearAllPhotos,
  countExportedPhotos,
  deletePhotosForDiscipline,
  exportPhotosFor,
  replaceAllPhotos,
  type ExportedPhotos,
} from "@/lib/photos";

type Theme = "light" | "dark";

type ActiveDialog =
  | { type: "add" }
  | { type: "edit"; id: string }
  | { type: "cycle"; id: string }
  | { type: "delete"; id: string }
  | { type: "import"; backup: AppData; photos: ExportedPhotos };

const TONE_CLASS: Record<StatusKind | "empty", string> = {
  ok: "bg-status-ok-bg text-status-ok",
  expiring: "bg-status-expiring-bg text-status-expiring",
  expired: "bg-status-expired-bg text-status-expired",
  requirement: "bg-status-requirement-bg text-status-requirement",
  ce: "bg-status-requirement-bg text-status-requirement",
  "needs-details": "bg-primary text-primary-foreground",
  empty: "bg-muted text-foreground",
};

export function InstructorApp() {
  const raw = useSyncExternalStore(subscribeCards, readCardsRaw, () => null);
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light" as const);
  const stored = raw === null ? null : readCardsFromRaw(raw);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [today, setToday] = useState(() => new Date());
  const [dialog, setDialog] = useState<ActiveDialog | null>(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    applyTheme(readTheme());
  }, [theme]);

  useEffect(() => {
    const refreshDay = () => {
      if (document.visibilityState === "visible") setToday(new Date());
    };
    document.addEventListener("visibilitychange", refreshDay);

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker
        .register(`${BASE_PATH}/sw.js`, { scope: `${BASE_PATH}/`, updateViaCache: "none" })
        .then((registration) => {
          const mark = () => setOfflineReady(true);
          if (registration.active) mark();
          void navigator.serviceWorker.ready.then(mark);
        })
        .catch(() => setOfflineReady(false));
    }

    return () => {
      document.removeEventListener("visibilitychange", refreshDay);
    };
  }, []);

  function notify(message: string) {
    setNotice(message);
    window.setTimeout(() => {
      setNotice((current) => (current === message ? null : current));
    }, 3500);
  }

  function persist(recipe: (current: AppData) => AppData) {
    const result = writeCards(recipe(readCards().data));
    setSaveError(result.ok ? null : result.message);
  }

  function updateDiscipline(id: string, recipe: (discipline: Discipline) => Discipline) {
    persist((current) => ({
      ...current,
      disciplines: current.disciplines.map((discipline) =>
        discipline.id === id ? recipe(discipline) : discipline,
      ),
    }));
  }

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    writeTheme(next);
    applyTheme(next);
  }

  async function exportBackup() {
    const data = stored?.data ?? readCards().data;
    let photos = {};
    let photoNote = "";
    try {
      photos = await exportPhotosFor(data.disciplines.map((discipline) => ({ id: discipline.id, ceEntryIds: (discipline.ceEntries ?? []).map((entry) => entry.id) })));
      const count = countExportedPhotos(photos);
      photoNote = count === 0 ? "" : count === 1 ? ", including 1 photo" : `, including ${count} photos`;
    } catch {
      photoNote = ", but photos could not be included";
    }
    const blob = new Blob([serializeBackup(data, new Date(), photos)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = backupFilename();
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify(`Backup downloaded${photoNote}.`);
    setImportError(null);
  }

  function onImportFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const bundle = parseBackupBundle(String(reader.result ?? ""));
        setImportError(null);
        setDialog({ type: "import", backup: bundle.data, photos: bundle.photos });
      } catch (error) {
        setNotice(null);
        setImportError(error instanceof Error ? error.message : "Could not read that file.");
      }
    };
    reader.onerror = () => setImportError("Could not read that file.");
    reader.readAsText(file);
  }

  const data = stored?.data ?? { version: 1 as const, disciplines: [] };
  const problem = stored?.problem ?? null;
  const sorted = sortDisciplines(data.disciplines, today);
  const tone = rosterTone(data.disciplines, today);
  const editing = dialog?.type === "edit" ? data.disciplines.find((item) => item.id === dialog.id) : undefined;
  const cycling = dialog?.type === "cycle" ? data.disciplines.find((item) => item.id === dialog.id) : undefined;
  const deleting = dialog?.type === "delete" ? data.disciplines.find((item) => item.id === dialog.id) : undefined;

  return (
    <div className="min-h-full bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-lg items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              Anything that expires
            </p>
            <h1 className="text-xl font-semibold tracking-tight">Card Tracker</h1>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" className="h-11 px-3" onClick={toggleTheme}>
              {theme === "dark" ? "Light" : "Dark"}
            </Button>
            <Button type="button" className="h-11 px-4 font-semibold" onClick={() => setDialog({ type: "add" })}>
              Add
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-lg flex-col gap-4 px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {stored === null ? (
          <div className="flex flex-col gap-4" aria-busy="true" aria-live="polite">
            <div className="h-24 animate-pulse rounded-2xl bg-muted" />
            <div className="h-64 animate-pulse rounded-2xl bg-muted" />
            <div className="h-64 animate-pulse rounded-2xl bg-muted" />
            <p className="text-sm text-muted-foreground">Loading your cards…</p>
          </div>
        ) : (
          <>
            {data.disciplines.length > 0 ? (
              <section className={cn("rounded-2xl px-4 py-4", TONE_CLASS[tone])}>
                <p className="text-xs font-semibold tracking-wide uppercase opacity-80">
                  {data.disciplines.length === 1 ? "1 card" : `${data.disciplines.length} cards`}
                </p>
                <p className="mt-1 text-lg font-semibold leading-snug">{summaryText(data.disciplines, today)}</p>
                <p className="mt-1 text-sm opacity-80">Soonest expiration first.</p>
              </section>
            ) : null}

            {problem === "corrupt" ? (
              <div role="alert" className="rounded-2xl bg-status-expired-bg px-4 py-3 text-sm text-status-expired">
                <p>
                  The saved cards on this device could not be read. They are still in browser storage until you
                  replace them.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-3 h-11"
                  onClick={() => {
                    persist(() => createEmptyData());
                    void clearAllPhotos();
                    notify("Started over with no cards.");
                  }}
                >
                  Start fresh
                </Button>
              </div>
            ) : null}

            {saveError ? (
              <p role="alert" className="rounded-2xl bg-status-expired-bg px-4 py-3 text-sm text-status-expired">
                {saveError}
              </p>
            ) : null}
            {importError ? (
              <p role="alert" className="rounded-2xl bg-status-expired-bg px-4 py-3 text-sm text-status-expired">
                {importError}
              </p>
            ) : null}
            {notice ? (
              <p role="status" className="rounded-2xl bg-muted px-4 py-3 text-sm">
                {notice}
              </p>
            ) : null}

            {sorted.length === 0 ? (
              <section className="rounded-2xl bg-card px-4 py-8 text-center shadow-sm ring-1 ring-foreground/10">
                <h2 className="text-lg font-semibold">Nothing here yet</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  This app starts empty. Add a certification, license, permit, or anything that expires. You choose what to track on each card.
                </p>
                <Button type="button" className="mt-4 h-12 px-5 font-semibold" onClick={() => setDialog({ type: "add" })}>
                  Add a certification
                </Button>
              </section>
            ) : (
              <div className="flex flex-col gap-4">
                {sorted.map((discipline) => (
                  <DisciplineCard
                    key={discipline.id}
                    discipline={discipline}
                    today={today}
                    onIncrement={() => updateDiscipline(discipline.id, (item) => adjustClasses(item, 1))}
                    onDecrement={() => updateDiscipline(discipline.id, (item) => adjustClasses(item, -1))}
                    onEdit={() => setDialog({ type: "edit", id: discipline.id })}
                    onCycle={() => setDialog({ type: "cycle", id: discipline.id })}
                    onDelete={() => setDialog({ type: "delete", id: discipline.id })}
                    onUpdate={(recipe) => updateDiscipline(discipline.id, recipe)}
                  />
                ))}
              </div>
            )}

            <section className="rounded-2xl bg-card px-4 py-4 shadow-sm ring-1 ring-foreground/10">
              <h2 className="text-base font-semibold">Backup</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {offlineReady
                  ? "Saved on this device, including card photos, and this page can open offline."
                  : "Saved on this device, including card photos. Export a copy before you clear browser data, or to move phones."}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" className="h-12" onClick={exportBackup}>
                  Export JSON
                </Button>
                <Button type="button" variant="outline" className="h-12" onClick={() => fileRef.current?.click()}>
                  Import JSON
                </Button>
              </div>
              <input
                ref={fileRef}
                className="sr-only"
                type="file"
                accept="application/json,.json"
                aria-label="Import a backup file"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) onImportFile(file);
                }}
              />
              <p className="mt-3 text-sm text-muted-foreground">
                Add this page to your home screen to use it like an app.
              </p>
            </section>
          </>
        )}
      </main>

      {dialog?.type === "add" ? (
        <DisciplineFormDialog
          mode="add"
          initialDraft={emptyDraft()}
          onClose={() => setDialog(null)}
          onSubmit={(input) => {
            const discipline = applyDisciplineInput(createDiscipline(input.name), input);
            persist((current) => ({ ...current, disciplines: [...current.disciplines, discipline] }));
            setDialog(null);
            notify(`${discipline.name} added.`);
          }}
        />
      ) : null}

      {dialog?.type === "edit" && editing ? (
        <DisciplineFormDialog
          key={editing.id}
          mode="edit"
          initialDraft={draftFromDiscipline(editing)}
          onClose={() => setDialog(null)}
          onSubmit={(input) => {
            updateDiscipline(editing.id, (item) => applyDisciplineInput(item, input));
            setDialog(null);
            notify(`${input.name} saved.`);
          }}
        />
      ) : null}

      {dialog?.type === "cycle" && cycling ? (
        <CycleDialog
          key={cycling.id}
          name={cycling.name}
          today={today}
          initialDraft={{
            expirationDate: "",
            cycleStartDate: todayISO(today),
            classesRequired: cycling.classesRequired === null ? "" : String(cycling.classesRequired),
            ceHoursRequired: cycling.ceHoursRequired === null ? "" : String(cycling.ceHoursRequired),
          }}
          onClose={() => setDialog(null)}
          onSubmit={(value) => {
            updateDiscipline(cycling.id, (item) => startNewCycle(item, value));
            setDialog(null);
            notify(`${cycling.name} started a new cycle. The class count is back to zero.`);
          }}
        />
      ) : null}

      {dialog?.type === "delete" && deleting ? (
        <DeleteDialog
          name={deleting.name}
          onClose={() => setDialog(null)}
          onConfirm={() => {
            const id = deleting.id;
            persist((current) => ({
              ...current,
              disciplines: current.disciplines.filter((item) => item.id !== id),
            }));
            void deletePhotosForDiscipline(id);
            setDialog(null);
            notify(`${deleting.name} deleted.`);
          }}
        />
      ) : null}

      {dialog?.type === "import" ? (
        <ImportDialog
          backup={dialog.backup}
          photoCount={countExportedPhotos(dialog.photos)}
          onClose={() => setDialog(null)}
          onConfirm={() => {
            const backup = dialog.backup;
            const photos = dialog.photos;
            persist(() => backup);
            void replaceAllPhotos(photos).catch(() => {
              setImportError("Cards were imported, but photos could not be saved on this device.");
            });
            setDialog(null);
            const photoCount = countExportedPhotos(photos);
            const photoNote =
              photoCount === 0 ? "" : photoCount === 1 ? " and 1 photo" : ` and ${photoCount} photos`;
            notify(
              backup.disciplines.length === 1
                ? `Imported 1 card${photoNote}.`
                : `Imported ${backup.disciplines.length} cards${photoNote}.`,
            );
          }}
        />
      ) : null}
    </div>
  );
}

function readCardsFromRaw(raw: string): { data: AppData; problem: null | "corrupt" } {
  try {
    return { data: parseBackup(raw), problem: null };
  } catch {
    return { data: { version: 1, disciplines: [] }, problem: "corrupt" };
  }
}

function applyTheme(next: Theme) {
  document.documentElement.classList.toggle("dark", next === "dark");
  document.documentElement.style.colorScheme = next;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", next === "dark" ? "#142321" : "#134e4a");
}
