import { daysUntil, formatDate, isValidISODate, todayISO } from "@/lib/dates";
import { normalizeExportedPhotos, type ExportedPhotos } from "@/lib/photos";
import {
  APP_ID,
  EXPIRING_WINDOW_DAYS,
  type AppData,
  type CeEntry,
  type ClassLog,
  type CycleRecord,
  type Discipline,
  type DisciplineDraft,
  type DisciplineInput,
  type FieldErrors,
  type StatusChip,
  type StatusKind,
} from "@/lib/types";

const NAME_LIMIT = 80;
const NOTES_LIMIT = 1000;
const CARD_LIMIT = 100;

export function emptyDraft(): DisciplineDraft {
  return {
    name: "",
    expirationDate: "",
    cycleStartDate: "",
    classesTaught: "0",
    classesRequired: "",
    ceUnit: "",
    ceHoursRequired: "",
    notes: "",
  };
}

export function draftFromDiscipline(discipline: Discipline): DisciplineDraft {
  return {
    name: discipline.name,
    expirationDate: discipline.expirationDate ?? "",
    cycleStartDate: discipline.cycleStartDate ?? "",
    classesTaught: String(discipline.classesTaught),
    classesRequired:
      discipline.classesRequired === null ? "" : String(discipline.classesRequired),
    ceUnit: discipline.ceUnit ?? "",
    ceHoursRequired:
      discipline.ceHoursRequired === null ? "" : String(discipline.ceHoursRequired),
    notes: discipline.notes,
  };
}

export function createDiscipline(name: string, now = new Date()): Discipline {
  const cycleId = crypto.randomUUID();
  const at = now.toISOString();
  return {
    id: crypto.randomUUID(),
    name: name.trim(),
    expirationDate: null,
    cycleStartDate: null,
    classesTaught: 0,
    classesRequired: null,
    ceUnit: "",
    ceHoursRequired: null,
    ceEntries: [],
    notes: "",
    cycleId,
    cycles: [
      {
        id: cycleId,
        startDate: null,
        expirationDate: null,
        classesRequired: null,
        classesTaughtAtClose: null,
        ceHoursRequired: null,
        ceHoursAtClose: null,
        closedOn: null,
      },
    ],
    logs: [],
    createdAt: at,
    updatedAt: at,
  };
}

export function createEmptyData(_now = new Date()): AppData {
  return { version: 1, disciplines: [] };
}


export function disciplineStatuses(discipline: Discipline, now = new Date()): StatusChip[] {
  if (!discipline.expirationDate || discipline.classesRequired === null) {
    return [{ kind: "needs-details", label: "Needs details" }];
  }

  const chips: StatusChip[] = [];
  const days = daysUntil(discipline.expirationDate, now);
  if (days < 0) {
    chips.push({ kind: "expired", label: "Expired" });
  } else if (days <= EXPIRING_WINDOW_DAYS) {
    chips.push({ kind: "expiring", label: "Expiring within 90 days" });
  }
  if (discipline.classesTaught < discipline.classesRequired) {
    chips.push({ kind: "requirement", label: "Requirement not yet met" });
  }
  const ceRequired = discipline.ceHoursRequired;
  if (ceRequired !== null && ceHoursLogged(discipline) + 1e-9 < ceRequired) {
    chips.push({ kind: "ce", label: `${ceUnitLabel(discipline)} not yet met` });
  }
  if (chips.length === 0) {
    chips.push({ kind: "ok", label: "OK" });
  }
  return chips;
}

const STATUS_PRIORITY: StatusKind[] = [
  "expired",
  "expiring",
  "requirement",
  "ce",
  "needs-details",
  "ok",
];

export function primaryStatus(chips: StatusChip[]): StatusKind {
  for (const kind of STATUS_PRIORITY) {
    if (chips.some((chip) => chip.kind === kind)) return kind;
  }
  return "ok";
}

export function compareByExpiration(a: Discipline, b: Discipline, now = new Date()): number {
  const aDays = a.expirationDate ? daysUntil(a.expirationDate, now) : Number.POSITIVE_INFINITY;
  const bDays = b.expirationDate ? daysUntil(b.expirationDate, now) : Number.POSITIVE_INFINITY;
  if (aDays !== bDays) return aDays - bDays;
  return a.createdAt.localeCompare(b.createdAt);
}

export function sortDisciplines(disciplines: Discipline[], now = new Date()): Discipline[] {
  return [...disciplines].sort((a, b) => compareByExpiration(a, b, now));
}

export function classesStillNeeded(discipline: Discipline): number | null {
  if (discipline.classesRequired === null) return null;
  return Math.max(0, discipline.classesRequired - discipline.classesTaught);
}

export function loggedTotal(discipline: Discipline, cycleId = discipline.cycleId): number {
  return discipline.logs
    .filter((log) => log.cycleId === cycleId)
    .reduce((sum, log) => sum + log.delta, 0);
}

export function detailHint(discipline: Discipline): string | null {
  const missingDate = !discipline.expirationDate;
  const missingRequired = discipline.classesRequired === null;
  if (missingDate && missingRequired) {
    return "Add an expiration date and how many classes this cycle requires.";
  }
  if (missingDate) return "Add an expiration date.";
  if (missingRequired) return "Add how many classes this cycle requires.";
  return null;
}

export function expirationLabel(discipline: Discipline, now = new Date()): string {
  if (!discipline.expirationDate) return "No expiration date yet";
  const formatted = formatDate(discipline.expirationDate);
  const days = daysUntil(discipline.expirationDate, now);
  if (days < 0) return `Expired ${formatted}`;
  if (days === 0) return `Expires today`;
  return `Expires ${formatted}`;
}

export function daysStat(discipline: Discipline, now = new Date()): { value: string; unit: string } {
  if (!discipline.expirationDate) return { value: "—", unit: "no date" };
  const days = daysUntil(discipline.expirationDate, now);
  if (days === 0) return { value: "Today", unit: "expires" };
  if (days > 0) return { value: String(days), unit: days === 1 ? "day left" : "days left" };
  const ago = Math.abs(days);
  return { value: String(ago), unit: ago === 1 ? "day ago" : "days ago" };
}

export function summaryText(disciplines: Discipline[], now = new Date()): string {
  if (disciplines.length === 0) return "No disciplines on this device.";
  const groups = disciplines.map((discipline) => disciplineStatuses(discipline, now));
  const expired = groups.filter((chips) => chips.some((chip) => chip.kind === "expired")).length;
  const expiring = groups.filter((chips) => chips.some((chip) => chip.kind === "expiring")).length;
  const requirement = groups.filter(
    (chips) =>
      chips.some((chip) => chip.kind === "requirement") &&
      !chips.some((chip) => chip.kind === "expired" || chip.kind === "expiring"),
  ).length;
  const details = groups.filter((chips) => chips.some((chip) => chip.kind === "needs-details")).length;

  if (expired === 1) return "1 card is expired.";
  if (expired > 1) return `${expired} cards are expired.`;
  if (expiring === 1) return "1 card expires within 90 days.";
  if (expiring > 1) return `${expiring} cards expire within 90 days.`;
  if (requirement === 1) return "1 card still needs classes.";
  if (requirement > 1) return `${requirement} cards still need classes.`;
  const ceShort = disciplines.filter(
    (discipline) =>
      discipline.ceHoursRequired !== null && ceHoursLogged(discipline) + 1e-9 < discipline.ceHoursRequired,
  ).length;
  if (ceShort === 1) return "1 card still needs continuing education.";
  if (ceShort > 1) return `${ceShort} cards still need continuing education.`;
  if (details > 0) return "Add expiration dates and how many classes each card requires.";
  return "Every card is in good standing.";
}

export function rosterTone(
  disciplines: Discipline[],
  now = new Date(),
): StatusKind | "empty" {
  if (disciplines.length === 0) return "empty";
  const chips = disciplines.flatMap((discipline) => disciplineStatuses(discipline, now));
  return primaryStatus(chips);
}

export function adjustClasses(discipline: Discipline, delta: 1 | -1, now = new Date()): Discipline {
  if (delta === -1 && discipline.classesTaught <= 0) return discipline;
  const log: ClassLog = {
    id: crypto.randomUUID(),
    at: now.toISOString(),
    date: todayISO(now),
    delta,
    cycleId: discipline.cycleId,
  };
  return {
    ...discipline,
    classesTaught: discipline.classesTaught + delta,
    logs: [...discipline.logs, log],
    updatedAt: now.toISOString(),
  };
}

export function applyDisciplineInput(
  discipline: Discipline,
  input: DisciplineInput,
  now = new Date(),
): Discipline {
  const name = input.name.trim();
  const notes = input.notes.trim();
  return {
    ...discipline,
    name,
    notes,
    expirationDate: input.expirationDate,
    cycleStartDate: input.cycleStartDate,
    classesTaught: input.classesTaught,
    classesRequired: input.classesRequired,
    ceUnit: input.ceUnit.trim(),
    ceHoursRequired: input.ceHoursRequired,
    cycles: discipline.cycles.map((cycle) =>
      cycle.id === discipline.cycleId
        ? {
            ...cycle,
            startDate: input.cycleStartDate,
            expirationDate: input.expirationDate,
            classesRequired: input.classesRequired,
            ceHoursRequired: input.ceHoursRequired,
          }
        : cycle,
    ),
    updatedAt: now.toISOString(),
  };
}

export function startNewCycle(
  discipline: Discipline,
  input: {
    expirationDate: string;
    cycleStartDate: string | null;
    classesRequired: number | null;
    ceHoursRequired: number | null;
  },
  now = new Date(),
): Discipline {
  const cycleId = crypto.randomUUID();
  const closedOn = todayISO(now);
  const cycles = discipline.cycles.map((cycle) =>
    cycle.id === discipline.cycleId
      ? {
          ...cycle,
          startDate: discipline.cycleStartDate,
          expirationDate: discipline.expirationDate,
          classesRequired: discipline.classesRequired,
          classesTaughtAtClose: discipline.classesTaught,
          ceHoursRequired: discipline.ceHoursRequired,
          ceHoursAtClose: ceHoursLogged(discipline),
          closedOn,
        }
      : cycle,
  );
  const nextCycle: CycleRecord = {
    id: cycleId,
    startDate: input.cycleStartDate,
    expirationDate: input.expirationDate,
    classesRequired: input.classesRequired,
    classesTaughtAtClose: null,
    ceHoursRequired: input.ceHoursRequired,
    ceHoursAtClose: null,
    closedOn: null,
  };
  return {
    ...discipline,
    expirationDate: input.expirationDate,
    cycleStartDate: input.cycleStartDate,
    classesRequired: input.classesRequired,
    classesTaught: 0,
    ceHoursRequired: input.ceHoursRequired,
    cycleId,
    cycles: [...cycles, nextCycle],
    updatedAt: now.toISOString(),
  };
}


const CE_TITLE_LIMIT = 120;
const CE_CATEGORY_LIMIT = 80;

export function formatHours(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

export const UNIT_PRESETS = ["hours", "CEUs", "credits", "contact hours", "PDHs"] as const;
const UNIT_LIMIT = 40;

export function ceUnitLabel(discipline: Pick<Discipline, "ceUnit">, plural = true): string {
  const unit = (discipline.ceUnit ?? "").trim();
  if (unit) return unit;
  return plural ? "units" : "unit";
}

export function usedCeCategories(discipline: Discipline): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const entry of discipline.ceEntries ?? []) {
    const name = entry.category.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

export function ceEntriesInCycle(discipline: Discipline, cycleId = discipline.cycleId): CeEntry[] {
  return (discipline.ceEntries ?? []).filter((entry) => entry.cycleId === cycleId);
}

export function ceHoursLogged(discipline: Discipline, cycleId = discipline.cycleId): number {
  const total = ceEntriesInCycle(discipline, cycleId).reduce((sum, entry) => sum + entry.hours, 0);
  return Math.round(total * 100) / 100;
}

export function addCeEntry(
  discipline: Discipline,
  input: { date: string; title: string; hours: number; category: string; id?: string },
  now = new Date(),
): Discipline {
  const entry: CeEntry = {
    id: input.id ?? crypto.randomUUID(),
    at: now.toISOString(),
    date: input.date,
    title: input.title.trim(),
    hours: input.hours,
    category: input.category.trim(),
    cycleId: discipline.cycleId,
  };
  return {
    ...discipline,
    ceEntries: [...(discipline.ceEntries ?? []), entry],
    updatedAt: now.toISOString(),
  };
}

export function removeCeEntry(discipline: Discipline, entryId: string, now = new Date()): Discipline {
  return {
    ...discipline,
    ceEntries: (discipline.ceEntries ?? []).filter((entry) => entry.id !== entryId),
    updatedAt: now.toISOString(),
  };
}

export type CeDraft = {
  date: string;
  title: string;
  hours: string;
  category: string;
};

export function emptyCeDraft(now = new Date()): CeDraft {
  return { date: todayISO(now), title: "", hours: "", category: "" };
}

export function parseCeDraft(draft: CeDraft):
  | { ok: true; value: { date: string; title: string; hours: number; category: string } }
  | { ok: false; errors: Partial<Record<keyof CeDraft, string>> } {
  const errors: Partial<Record<keyof CeDraft, string>> = {};
  const date = draft.date.trim();
  if (!date) errors.date = "Enter the course date.";
  else if (!isValidISODate(date)) errors.date = "Enter a real date.";

  const title = draft.title.trim();
  if (!title) errors.title = "Enter the course or title.";
  else if (title.length > CE_TITLE_LIMIT) errors.title = `Keep the title to ${CE_TITLE_LIMIT} characters.`;

  const hours = decimalHours(draft.hours);
  if (hours === "empty" || hours === "invalid" || hours === 0) {
    errors.hours = "Enter an amount greater than 0, up to 999, with at most two decimal places.";
  }

  const category = draft.category.trim();
  if (category.length > CE_CATEGORY_LIMIT) {
    errors.category = `Keep the category to ${CE_CATEGORY_LIMIT} characters.`;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { date, title, hours: hours as number, category } };
}

function optionalDate(value: string, label: string): { value: string | null; error?: string } {
  const trimmed = value.trim();
  if (!trimmed) return { value: null };
  if (!isValidISODate(trimmed)) return { value: null, error: `Enter a real ${label}.` };
  return { value: trimmed };
}

function wholeNumber(value: string): number | "empty" | "invalid" {
  const trimmed = value.trim();
  if (!trimmed) return "empty";
  if (!/^\d{1,3}$/.test(trimmed)) return "invalid";
  return Number(trimmed);
}

function decimalHours(value: string): number | "empty" | "invalid" {
  const trimmed = value.trim();
  if (!trimmed) return "empty";
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(trimmed)) return "invalid";
  const amount = Number(trimmed);
  if (!Number.isFinite(amount) || amount < 0 || amount > 999) return "invalid";
  return Math.round(amount * 100) / 100;
}

export function parseDraft(draft: DisciplineDraft):
  | { ok: true; value: DisciplineInput }
  | { ok: false; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const name = draft.name.trim();
  if (!name) errors.name = "Enter a name.";
  else if (name.length > NAME_LIMIT) errors.name = `Keep the name to ${NAME_LIMIT} characters.`;

  const expiration = optionalDate(draft.expirationDate, "expiration date");
  if (expiration.error) errors.expirationDate = expiration.error;
  const cycleStart = optionalDate(draft.cycleStartDate, "cycle start date");
  if (cycleStart.error) errors.cycleStartDate = cycleStart.error;

  const taught = wholeNumber(draft.classesTaught);
  if (taught === "invalid") errors.classesTaught = "Use a whole number from 0 to 999.";
  const required = wholeNumber(draft.classesRequired);
  if (required === "invalid") errors.classesRequired = "Use a whole number from 0 to 999, or leave it blank.";
  const ceUnit = draft.ceUnit.trim();
  if (ceUnit.length > UNIT_LIMIT) errors.ceUnit = `Keep the unit name to ${UNIT_LIMIT} characters.`;
  const ceRequired = decimalHours(draft.ceHoursRequired);
  if (ceRequired === "invalid") {
    errors.ceHoursRequired = "Use a number from 0 to 999, with at most two decimal places, or leave it blank.";
  }

  if (draft.notes.trim().length > NOTES_LIMIT) {
    errors.notes = `Keep notes to ${NOTES_LIMIT} characters.`;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      name,
      expirationDate: expiration.value,
      cycleStartDate: cycleStart.value,
      classesTaught: taught === "empty" || taught === "invalid" ? 0 : taught,
      classesRequired: required === "empty" || required === "invalid" ? null : required,
      ceUnit,
      ceHoursRequired: ceRequired === "empty" || ceRequired === "invalid" ? null : ceRequired,
      notes: draft.notes.trim(),
    },
  };
}

export type CycleDraft = {
  expirationDate: string;
  cycleStartDate: string;
  classesRequired: string;
  ceHoursRequired: string;
};

export function parseCycleDraft(draft: CycleDraft):
  | {
      ok: true;
      value: {
        expirationDate: string;
        cycleStartDate: string | null;
        classesRequired: number | null;
        ceHoursRequired: number | null;
      };
    }
  | { ok: false; errors: Partial<Record<keyof CycleDraft, string>> } {
  const errors: Partial<Record<keyof CycleDraft, string>> = {};
  const expiration = draft.expirationDate.trim();
  if (!expiration) errors.expirationDate = "Enter the new expiration date.";
  else if (!isValidISODate(expiration)) errors.expirationDate = "Enter a real expiration date.";

  const cycleStart = optionalDate(draft.cycleStartDate, "cycle start date");
  if (cycleStart.error) errors.cycleStartDate = cycleStart.error;

  const required = wholeNumber(draft.classesRequired);
  if (required === "invalid") errors.classesRequired = "Use a whole number from 0 to 999, or leave it blank.";
  const ceRequired = decimalHours(draft.ceHoursRequired);
  if (ceRequired === "invalid") {
    errors.ceHoursRequired = "Use a number from 0 to 999, with at most two decimal places, or leave it blank.";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      expirationDate: expiration,
      cycleStartDate: cycleStart.value,
      classesRequired: required === "empty" || required === "invalid" ? null : required,
      ceHoursRequired: ceRequired === "empty" || ceRequired === "invalid" ? null : ceRequired,
    },
  };
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function optionalImportedDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !isValidISODate(value)) {
    throw new Error("A card has a date that is not YYYY-MM-DD.");
  }
  return value;
}


function importedHours(value: unknown, label: string, allowNull: boolean): number | null {
  if (value === null || value === undefined || value === "") {
    if (allowNull) return null;
    throw new Error(`${label} is missing.`);
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 999) {
    throw new Error(`${label} must be a number from 0 to 999.`);
  }
  return Math.round(value * 100) / 100;
}

function normalizeCeEntry(value: unknown, fallbackCycleId: string): CeEntry | null {
  const record = asRecord(value);
  if (!record) return null;
  if (typeof record.title !== "string" || !record.title.trim()) return null;
  if (typeof record.date !== "string" || !isValidISODate(record.date)) return null;
  if (typeof record.hours !== "number" || !Number.isFinite(record.hours) || record.hours <= 0 || record.hours > 999) {
    return null;
  }
  const title = record.title.trim().slice(0, CE_TITLE_LIMIT);
  const category = typeof record.category === "string" ? record.category.trim().slice(0, CE_CATEGORY_LIMIT) : "";
  const at = typeof record.at === "string" ? record.at : `${record.date}T12:00:00.000Z`;
  const cycleId = typeof record.cycleId === "string" && record.cycleId ? record.cycleId : fallbackCycleId;
  const id = typeof record.id === "string" && record.id ? record.id : crypto.randomUUID();
  return { id, at, date: record.date, title, hours: Math.round(record.hours * 100) / 100, category, cycleId };
}

function importedCount(value: unknown, label: string, allowNull: boolean): number | null {
  if (value === null || value === undefined || value === "") {
    if (allowNull) return null;
    throw new Error(`${label} is missing.`);
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 999) {
    throw new Error(`${label} must be a whole number from 0 to 999.`);
  }
  return value;
}

function normalizeLog(value: unknown, fallbackCycleId: string): ClassLog | null {
  const record = asRecord(value);
  if (!record) return null;
  if (record.delta !== 1 && record.delta !== -1) return null;
  if (typeof record.date !== "string" || !isValidISODate(record.date)) return null;
  const at = typeof record.at === "string" ? record.at : `${record.date}T12:00:00.000Z`;
  const cycleId = typeof record.cycleId === "string" && record.cycleId ? record.cycleId : fallbackCycleId;
  const id = typeof record.id === "string" && record.id ? record.id : crypto.randomUUID();
  return { id, at, date: record.date, delta: record.delta, cycleId };
}

function normalizeCycle(value: unknown): CycleRecord | null {
  const record = asRecord(value);
  if (!record || typeof record.id !== "string" || !record.id) return null;
  return {
    id: record.id,
    startDate: optionalImportedDate(record.startDate),
    expirationDate: optionalImportedDate(record.expirationDate),
    classesRequired: importedCount(record.classesRequired, "Classes required", true),
    classesTaughtAtClose: importedCount(record.classesTaughtAtClose, "Classes taught", true),
    ceHoursRequired: importedHours(record.ceHoursRequired, "Continuing-education requirement", true),
    ceHoursAtClose: importedHours(record.ceHoursAtClose, "Continuing-education total at renewal", true),
    closedOn: optionalImportedDate(record.closedOn),
  };
}

export function normalizeDiscipline(value: unknown, index: number): Discipline {
  const record = asRecord(value);
  if (!record) throw new Error(`Card ${index + 1} is not an object.`);
  if (typeof record.name !== "string" || !record.name.trim()) {
    throw new Error(`Card ${index + 1} is missing a name.`);
  }
  const name = record.name.trim();
  if (name.length > NAME_LIMIT) throw new Error(`Card ${index + 1} has a name longer than ${NAME_LIMIT} characters.`);

  const cycleId =
    typeof record.cycleId === "string" && record.cycleId ? record.cycleId : crypto.randomUUID();
  const id = typeof record.id === "string" && record.id ? record.id : crypto.randomUUID();
  const logs = Array.isArray(record.logs)
    ? record.logs.flatMap((entry) => {
        const log = normalizeLog(entry, cycleId);
        return log ? [log] : [];
      })
    : [];

  let cycles = Array.isArray(record.cycles)
    ? record.cycles.flatMap((entry) => {
        const cycle = normalizeCycle(entry);
        return cycle ? [cycle] : [];
      })
    : [];
  if (!cycles.some((cycle) => cycle.id === cycleId)) {
    cycles = [
      ...cycles,
      {
        id: cycleId,
        startDate: optionalImportedDate(record.cycleStartDate),
        expirationDate: optionalImportedDate(record.expirationDate),
        classesRequired: importedCount(record.classesRequired, "Classes required", true),
        classesTaughtAtClose: null,
        ceHoursRequired: importedHours(record.ceHoursRequired, "Continuing-education requirement", true),
        ceHoursAtClose: null,
        closedOn: null,
      },
    ];
  }

  const notes = typeof record.notes === "string" ? record.notes.trim().slice(0, NOTES_LIMIT) : "";
  const createdAt = typeof record.createdAt === "string" ? record.createdAt : new Date().toISOString();
  const updatedAt = typeof record.updatedAt === "string" ? record.updatedAt : createdAt;

  return {
    id,
    name,
    expirationDate: optionalImportedDate(record.expirationDate),
    cycleStartDate: optionalImportedDate(record.cycleStartDate),
    classesTaught: importedCount(record.classesTaught ?? 0, `Card ${index + 1} class count`, false) ?? 0,
    classesRequired: importedCount(record.classesRequired, `Card ${index + 1} classes required`, true),
    ceUnit: typeof record.ceUnit === "string" ? record.ceUnit.trim().slice(0, UNIT_LIMIT) : "",
    ceHoursRequired: importedHours(record.ceHoursRequired, `Card ${index + 1} continuing-education requirement`, true),
    ceEntries: Array.isArray(record.ceEntries)
      ? record.ceEntries.flatMap((entry) => {
          const item = normalizeCeEntry(entry, cycleId);
          return item ? [item] : [];
        })
      : [],
    notes,
    cycleId,
    cycles,
    logs,
    createdAt,
    updatedAt,
  };
}

export function parseBackup(text: string): AppData {
  return parseBackupBundle(text).data;
}

export function parseBackupBundle(text: string): { data: AppData; photos: ExportedPhotos } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("That file isn't JSON.");
  }

  const record = asRecord(parsed);
  const list = Array.isArray(parsed) ? parsed : record && Array.isArray(record.disciplines) ? record.disciplines : null;
  if (!list) throw new Error("That file doesn't contain a list of cards.");
  if (record && record.version !== undefined && record.version !== 1) {
    throw new Error("That backup is from a newer version of Card Tracker.");
  }
  if (list.length > CARD_LIMIT) {
    throw new Error(`That file has more than ${CARD_LIMIT} cards.`);
  }

  const seen = new Set<string>();
  const idMap: Record<string, string> = {};
  const disciplines = list.map((entry, index) => {
    const discipline = normalizeDiscipline(entry, index);
    const originalId = discipline.id;
    if (seen.has(discipline.id)) discipline.id = crypto.randomUUID();
    seen.add(discipline.id);
    idMap[originalId] = discipline.id;
    return discipline;
  });
  const photos = normalizeExportedPhotos(record?.photos, idMap);
  return { data: { version: 1, disciplines }, photos };
}

export function serializeBackup(data: AppData, now = new Date(), photos: ExportedPhotos = {}): string {
  return JSON.stringify(
    {
      app: APP_ID,
      version: 1,
      exportedAt: now.toISOString(),
      disciplines: data.disciplines,
      photos,
    },
    null,
    2,
  );
}

export function backupFilename(now = new Date()): string {
  return `instructor-cards-blank-${todayISO(now)}.json`;
}
