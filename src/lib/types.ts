export const STORAGE_KEY = "instructor-cards-blank.v1";
export const THEME_KEY = "instructor-cards-blank.theme";
export const APP_ID = "instructor-cards-blank";
export const PHOTO_DB_NAME = "instructor-cards-blank.photos";
export const EXPIRING_WINDOW_DAYS = 90;

export type ClassLog = {
  id: string;
  /** ISO timestamp of the tap. */
  at: string;
  /** Local calendar day of the tap, YYYY-MM-DD. */
  date: string;
  delta: 1 | -1;
  cycleId: string;
};

export type CycleRecord = {
  id: string;
  startDate: string | null;
  expirationDate: string | null;
  classesRequired: number | null;
  /** Classes taught when this cycle was closed by a renewal. Null while current. */
  classesTaughtAtClose: number | null;
  ceHoursRequired: number | null;
  /** Continuing-education amount logged when this cycle was closed. Null while current. */
  ceHoursAtClose: number | null;
  closedOn: string | null;
};

export type CeEntry = {
  id: string;
  /** ISO timestamp of the save. */
  at: string;
  /** Local calendar day of the course, YYYY-MM-DD. */
  date: string;
  title: string;
  hours: number;
  category: string;
  cycleId: string;
};

export type Discipline = {
  id: string;
  name: string;
  expirationDate: string | null;
  cycleStartDate: string | null;
  classesTaught: number;
  classesRequired: number | null;
  ceUnit: string;
  ceHoursRequired: number | null;
  ceEntries: CeEntry[];
  notes: string;
  cycleId: string;
  cycles: CycleRecord[];
  logs: ClassLog[];
  createdAt: string;
  updatedAt: string;
};

export type AppData = {
  version: 1;
  disciplines: Discipline[];
};

export type StatusKind =
  | "needs-details"
  | "expired"
  | "expiring"
  | "requirement"
  | "ce"
  | "ok";

export type StatusChip = {
  kind: StatusKind;
  label: string;
};

export type DisciplineDraft = {
  name: string;
  expirationDate: string;
  cycleStartDate: string;
  classesTaught: string;
  classesRequired: string;
  ceUnit: string;
  ceHoursRequired: string;
  notes: string;
};

export type DisciplineInput = {
  name: string;
  expirationDate: string | null;
  cycleStartDate: string | null;
  classesTaught: number;
  classesRequired: number | null;
  ceUnit: string;
  ceHoursRequired: number | null;
  notes: string;
};

export type FieldErrors = Partial<Record<keyof DisciplineDraft, string>>;
