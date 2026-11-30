import { describe, expect, it } from "vitest";

import {
  addCeEntry,
  adjustClasses,
  applyDisciplineInput,
  compareByExpiration,
  ceHoursLogged,
  ceUnitLabel,
  createDiscipline,
  createEmptyData,
  disciplineStatuses,
  emptyDraft,
  parseBackup,
  removeCeEntry,
  parseBackupBundle,
  parseCycleDraft,
  parseDraft,
  serializeBackup,
  sortDisciplines,
  startNewCycle,
  summaryText,
  usedCeCategories,
} from "@/lib/cards";
import { daysUntil } from "@/lib/dates";
import { loadAppData, saveAppData } from "@/lib/storage";
import { STORAGE_KEY, type Discipline } from "@/lib/types";

const TODAY = new Date(2026, 10, 30);

function memoryStorage(initial?: Record<string, string>) {
  const map = new Map(Object.entries(initial ?? {}));
  return {
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

function filled(overrides: Partial<Discipline> = {}): Discipline {
  const base = createDiscipline("ACLS", TODAY);
  return { ...base, ...overrides, id: overrides.id ?? base.id };
}

describe("empty first launch", () => {
  it("starts with no certifications", () => {
    expect(createEmptyData(TODAY).disciplines).toEqual([]);
  });

  it("writes an empty roster only when storage is empty", () => {
    const storage = memoryStorage();
    const first = loadAppData(storage);
    expect(first.problem).toBeNull();
    expect(first.data.disciplines).toEqual([]);
    expect(storage.getItem(STORAGE_KEY)).toContain('"disciplines":[]');

    saveAppData(storage, { version: 1, disciplines: [createDiscipline("PALS", TODAY)] });
    const second = loadAppData(storage);
    expect(second.data.disciplines).toHaveLength(1);
    expect(second.data.disciplines[0]?.name).toBe("PALS");
  });

  it("does not overwrite a saved roster that cannot be read", () => {
    const storage = memoryStorage({ [STORAGE_KEY]: "{not json" });
    const loaded = loadAppData(storage);
    expect(loaded.problem).toBe("corrupt");
    expect(loaded.data.disciplines).toEqual([]);
    expect(storage.getItem(STORAGE_KEY)).toBe("{not json");
  });
});

describe("status", () => {
  it("counts calendar days and treats day 90 as expiring", () => {
    expect(daysUntil("2026-11-30", TODAY)).toBe(0);
    expect(daysUntil("2026-11-29", TODAY)).toBe(-1);
    expect(daysUntil("2027-02-28", TODAY)).toBe(90);
    expect(daysUntil("2027-03-01", TODAY)).toBe(91);
  });

  it("asks for details until both the date and the requirement are set", () => {
    expect(disciplineStatuses(filled(), TODAY)[0]?.kind).toBe("needs-details");
    expect(
      disciplineStatuses(filled({ expirationDate: "2027-06-01" }), TODAY)[0]?.kind,
    ).toBe("needs-details");
    expect(
      disciplineStatuses(filled({ classesRequired: 4, classesTaught: 4 }), TODAY)[0]?.kind,
    ).toBe("needs-details");
  });

  it("reports expiration and the class requirement together when both apply", () => {
    const expiringShort = filled({
      expirationDate: "2027-01-15",
      classesRequired: 6,
      classesTaught: 2,
    });
    expect(disciplineStatuses(expiringShort, TODAY).map((chip) => chip.kind)).toEqual([
      "expiring",
      "requirement",
    ]);

    const expiredShort = filled({
      expirationDate: "2026-11-01",
      classesRequired: 4,
      classesTaught: 1,
    });
    expect(disciplineStatuses(expiredShort, TODAY).map((chip) => chip.label)).toEqual([
      "Expired",
      "Requirement not yet met",
    ]);

    const dueToday = filled({
      expirationDate: "2026-11-30",
      classesRequired: 1,
      classesTaught: 1,
    });
    expect(disciplineStatuses(dueToday, TODAY).map((chip) => chip.kind)).toEqual(["expiring"]);

    const healthy = filled({
      expirationDate: "2027-03-01",
      classesRequired: 4,
      classesTaught: 4,
    });
    expect(disciplineStatuses(healthy, TODAY)).toEqual([{ kind: "ok", label: "OK" }]);

    const metWithExtras = filled({
      expirationDate: "2027-06-01",
      classesRequired: 4,
      classesTaught: 6,
    });
    expect(disciplineStatuses(metWithExtras, TODAY)[0]?.kind).toBe("ok");
  });

  it("sorts the soonest expiration first and leaves undated cards in entry order", () => {
    const early = filled({
      id: "early",
      name: "PHTLS",
      expirationDate: "2026-10-01",
      createdAt: "2026-01-03T00:00:00.000Z",
    });
    const soon = filled({
      id: "soon",
      name: "ACLS",
      expirationDate: "2027-01-01",
      createdAt: "2026-01-02T00:00:00.000Z",
    });
    const later = filled({
      id: "later",
      name: "BLS",
      expirationDate: "2027-08-01",
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    const blankA = createDiscipline("EPC", new Date("2026-01-04T00:00:00.000Z"));
    const blankB = createDiscipline("AMLS", new Date("2026-01-05T00:00:00.000Z"));

    expect(sortDisciplines([later, blankB, soon, blankA, early], TODAY).map((d) => d.id)).toEqual([
      early.id,
      soon.id,
      later.id,
      blankA.id,
      blankB.id,
    ]);
    expect(compareByExpiration(blankA, blankB, TODAY)).toBeLessThan(0);
  });

  it("summarizes the most urgent roster problem", () => {
    expect(summaryText([], TODAY)).toMatch(/no disciplines/i);
    expect(summaryText([createDiscipline("PALS", TODAY)], TODAY)).toMatch(/expiration dates/i);

    const expired = filled({ expirationDate: "2026-01-01", classesRequired: 1, classesTaught: 1 });
    const expiring = filled({ expirationDate: "2027-01-01", classesRequired: 1, classesTaught: 1 });
    expect(summaryText([expired, expiring], TODAY)).toBe("1 card is expired.");
    expect(summaryText([expiring], TODAY)).toBe("1 card expires within 90 days.");
  });
});

describe("class log and renewal", () => {
  it("logs every tap and will not drop the count below zero", () => {
    const started = filled({ classesTaught: 0 });
    expect(adjustClasses(started, -1, TODAY)).toBe(started);

    const once = adjustClasses(started, 1, TODAY);
    expect(once.classesTaught).toBe(1);
    expect(once.logs).toHaveLength(1);
    expect(once.logs[0]).toMatchObject({ delta: 1, date: "2026-11-30", cycleId: started.cycleId });

    const undone = adjustClasses(once, -1, TODAY);
    expect(undone.classesTaught).toBe(0);
    expect(undone.logs.map((log) => log.delta)).toEqual([1, -1]);
  });

  it("starts a new cycle without deleting history", () => {
    const logged = adjustClasses(
      filled({
        expirationDate: "2026-12-01",
        cycleStartDate: "2026-01-01",
        classesRequired: 4,
        classesTaught: 3,
      }),
      1,
      TODAY,
    );
    const renewed = startNewCycle(
      logged,
      { expirationDate: "2027-12-01", cycleStartDate: "2026-12-01", classesRequired: 8, ceHoursRequired: null },
      TODAY,
    );

    expect(renewed.classesTaught).toBe(0);
    expect(renewed.expirationDate).toBe("2027-12-01");
    expect(renewed.cycleStartDate).toBe("2026-12-01");
    expect(renewed.classesRequired).toBe(8);
    expect(renewed.cycleId).not.toBe(logged.cycleId);
    expect(renewed.logs).toEqual(logged.logs);
    const closed = renewed.cycles.find((cycle) => cycle.id === logged.cycleId);
    expect(closed).toMatchObject({
      classesTaughtAtClose: 4,
      closedOn: "2026-11-30",
      expirationDate: "2026-12-01",
    });
  });
});

describe("backup json", () => {
  it("round-trips a roster and accepts a bare array", () => {
    const bls = createDiscipline("BLS", TODAY);
    const acls = adjustClasses(
      {
        ...createDiscipline("ACLS", new Date(TODAY.getTime() + 1)),
        expirationDate: "2027-04-01",
        classesRequired: 6,
        notes: "Tuesday nights",
      },
      1,
      TODAY,
    );
    const original = { version: 1 as const, disciplines: [bls, acls] };
    const parsed = parseBackup(serializeBackup(original, TODAY));
    expect(parsed.disciplines[1]).toMatchObject({
      name: "ACLS",
      expirationDate: "2027-04-01",
      classesRequired: 6,
      classesTaught: 1,
      notes: "Tuesday nights",
    });
    expect(parsed.disciplines[1]?.logs).toHaveLength(1);

    const bare = parseBackup(JSON.stringify([original.disciplines[0]]));
    expect(bare.disciplines).toHaveLength(1);
    expect(bare.disciplines[0]?.name).toBe("BLS");
  });

  it("rejects files that are not a card list and repairs duplicate ids", () => {
    expect(() => parseBackup("[]")).not.toThrow();
    expect(() => parseBackup('{"hello":true}')).toThrow(/list of cards/i);
    expect(() => parseBackup("not-json")).toThrow(/isn't JSON/i);
    expect(() => parseBackup('{"version":2,"disciplines":[]}')).toThrow(/newer version/i);

    const card = createDiscipline("BLS", TODAY);
    const backup = parseBackup(JSON.stringify([card, { ...card }]));
    expect(backup.disciplines).toHaveLength(2);
    expect(backup.disciplines[0]?.id).not.toBe(backup.disciplines[1]?.id);
    expect(backup.disciplines[1]?.name).toBe("BLS");
  });
});

describe("forms", () => {
  it("validates discipline details", () => {
    expect(parseDraft(emptyDraft()).ok).toBe(false);
    const parsed = parseDraft({
      ...emptyDraft(),
      name: "  PALS ",
      expirationDate: "2027-05-01",
      classesTaught: "",
      classesRequired: "10",
      notes: " Affiliate ",
    });
    expect(parsed).toEqual({
      ok: true,
      value: {
        name: "PALS",
        expirationDate: "2027-05-01",
        cycleStartDate: null,
        classesTaught: 0,
        classesRequired: 10,
        ceUnit: "",
        ceHoursRequired: null,
        notes: "Affiliate",
      },
    });
    const bad = parseDraft({ ...emptyDraft(), name: "BLS", classesRequired: "-2" });
    expect(bad.ok).toBe(false);
  });

  it("requires a new expiration when renewing", () => {
    expect(parseCycleDraft({ expirationDate: "", cycleStartDate: "2026-12-01", classesRequired: "4", ceHoursRequired: "" }).ok).toBe(
      false,
    );
    const parsed = parseCycleDraft({
      expirationDate: "2027-12-01",
      cycleStartDate: "",
      classesRequired: "",
      ceHoursRequired: "",
    });
    expect(parsed).toEqual({
      ok: true,
      value: {
        expirationDate: "2027-12-01",
        cycleStartDate: null,
        classesRequired: null,
        ceHoursRequired: null,
      },
    });
  });
});

describe("backup photos", () => {
  it("round-trips photos in a backup without changing card data", () => {
    const card = createDiscipline("BLS", TODAY);
    const photos = {
      [card.id]: { front: { mime: "image/jpeg" as const, data: "QQ==" } },
    };
    const raw = serializeBackup({ version: 1, disciplines: [card] }, TODAY, photos);
    const bundle = parseBackupBundle(raw);
    expect(bundle.data.disciplines[0]?.name).toBe("BLS");
    expect(bundle.photos[card.id]?.front).toEqual({ mime: "image/jpeg", data: "QQ==" });
  });

  it("imports a roster that has no photos field", () => {
    const card = createDiscipline("BLS", TODAY);
    const bundle = parseBackupBundle(JSON.stringify({ version: 1, disciplines: [card] }));
    expect(bundle.data.disciplines).toHaveLength(1);
    expect(bundle.photos).toEqual({});
  });
});

describe("continuing education", () => {
  it("logs optional entries in a user-chosen unit and totals the current cycle", () => {
    const started = applyDisciplineInput(
      createDiscipline("Journeyman license", TODAY),
      {
        name: "Journeyman license",
        expirationDate: "2027-05-01",
        cycleStartDate: null,
        classesTaught: 0,
        classesRequired: 0,
        ceUnit: "PDHs",
        ceHoursRequired: 8,
        notes: "",
      },
      TODAY,
    );
    const first = addCeEntry(started, { date: "2026-11-01", title: "Code update", hours: 4.5, category: "Technical" }, TODAY);
    const second = addCeEntry(first, { date: "2026-11-15", title: "Safety", hours: 2, category: "" }, TODAY);
    expect(ceHoursLogged(second)).toBe(6.5);
    expect(ceUnitLabel(second)).toBe("PDHs");
    expect(usedCeCategories(second)).toEqual(["Technical"]);
    const chips = disciplineStatuses(second, TODAY).map((chip) => chip.label);
    expect(chips).toContain("PDHs not yet met");

    const removed = removeCeEntry(second, first.ceEntries[0]!.id);
    expect(ceHoursLogged(removed)).toBe(2);

    const renewed = startNewCycle(
      second,
      { expirationDate: "2028-05-01", cycleStartDate: "2027-05-01", classesRequired: 0, ceHoursRequired: 10 },
      TODAY,
    );
    expect(ceHoursLogged(renewed)).toBe(0);
    expect(renewed.ceHoursRequired).toBe(10);
    expect(renewed.ceUnit).toBe("PDHs");
    const closed = renewed.cycles.find((cycle) => cycle.id === second.cycleId);
    expect(closed?.ceHoursAtClose).toBe(6.5);
    expect(renewed.ceEntries).toHaveLength(2);
  });

  it("imports older backups that have no continuing-education fields", () => {
    const card = createDiscipline("BLS", TODAY);
    const { ceUnit, ceHoursRequired, ceEntries, ...legacy } = card;
    const parsed = parseBackup(JSON.stringify({ version: 1, disciplines: [legacy] }));
    expect(parsed.disciplines[0]?.ceUnit).toBe("");
    expect(parsed.disciplines[0]?.ceHoursRequired).toBeNull();
    expect(parsed.disciplines[0]?.ceEntries).toEqual([]);
  });
});
