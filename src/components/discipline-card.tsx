"use client";

import { useState } from "react";

import { CardPhotos } from "@/components/card-photos";
import { CeSection } from "@/components/ce-section";
import { Button } from "@/components/ui/button";
import {
  classesStillNeeded,
  daysStat,
  detailHint,
  disciplineStatuses,
  expirationLabel,
  loggedTotal,
  primaryStatus,
} from "@/lib/cards";
import { formatDate } from "@/lib/dates";
import type { CycleRecord, Discipline, StatusKind } from "@/lib/types";
import { cn } from "@/lib/utils";

const CHIP_CLASS: Record<StatusKind, string> = {
  ok: "bg-status-ok-bg text-status-ok",
  expiring: "bg-status-expiring-bg text-status-expiring",
  expired: "bg-status-expired-bg text-status-expired",
  requirement: "bg-status-requirement-bg text-status-requirement",
  ce: "bg-status-requirement-bg text-status-requirement",
  "needs-details": "bg-status-details-bg text-status-details",
};

const BAR_CLASS: Record<StatusKind, string> = {
  ok: "bg-status-ok",
  expiring: "bg-status-expiring",
  expired: "bg-status-expired",
  requirement: "bg-status-requirement",
  ce: "bg-status-requirement",
  "needs-details": "bg-status-details",
};

const PREVIEW_COUNT = 5;

export function DisciplineCard({
  discipline,
  today,
  onIncrement,
  onDecrement,
  onEdit,
  onCycle,
  onDelete,
  onUpdate,
}: {
  discipline: Discipline;
  today: Date;
  onIncrement: () => void;
  onDecrement: () => void;
  onEdit: () => void;
  onCycle: () => void;
  onDelete: () => void;
  onUpdate: (recipe: (current: Discipline) => Discipline) => void;
}) {
  const chips = disciplineStatuses(discipline, today);
  const tone = primaryStatus(chips);
  const needed = classesStillNeeded(discipline);
  const days = daysStat(discipline, today);
  const hint = detailHint(discipline);
  const incomplete = tone === "needs-details";
  const headingId = `discipline-${discipline.id}`;

  return (
    <article
      aria-labelledby={headingId}
      className="overflow-hidden rounded-2xl bg-card text-card-foreground shadow-sm ring-1 ring-foreground/10"
    >
      <div className={cn("h-1.5", BAR_CLASS[tone])} />
      <div className="flex flex-col gap-4 p-4">
        <div className="flex flex-col gap-2">
          <h2 id={headingId} className="text-2xl font-semibold tracking-tight">
            {discipline.name}
          </h2>
          <p className="text-sm text-muted-foreground">{expirationLabel(discipline, today)}</p>
          {discipline.cycleStartDate ? (
            <p className="text-sm text-muted-foreground">
              Cycle started {formatDate(discipline.cycleStartDate)}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <span
                key={chip.kind}
                className={cn(
                  "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold",
                  CHIP_CLASS[chip.kind],
                )}
              >
                {chip.label}
              </span>
            ))}
          </div>
          {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
        </div>

        <dl className="grid grid-cols-3 gap-2">
          <Stat label="Taught" value={String(discipline.classesTaught)} unit="this cycle" />
          <Stat
            label="Still needed"
            value={needed === null ? "—" : String(needed)}
            unit={needed === null ? "not set" : needed === 1 ? "class" : "classes"}
            valueClass={needed !== null && needed > 0 ? "text-status-requirement" : undefined}
          />
          <Stat
            label="Expiration"
            value={days.value}
            unit={days.unit}
            valueClass={
              tone === "expired"
                ? "text-status-expired"
                : tone === "expiring"
                  ? "text-status-expiring"
                  : undefined
            }
          />
        </dl>

        <CardPhotos disciplineId={discipline.id} name={discipline.name} />

        <div className="flex items-stretch gap-2">
          <Button
            type="button"
            className="h-14 flex-1 text-base font-semibold"
            onClick={onIncrement}
          >
            +1 class taught
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-14 min-w-16 px-4 text-base font-semibold"
            onClick={onDecrement}
            disabled={discipline.classesTaught === 0}
            aria-label={`Subtract one class taught for ${discipline.name}`}
          >
            −1
          </Button>
        </div>
        <p className="sr-only" aria-live="polite">
          {discipline.name}: {discipline.classesTaught}{" "}
          {discipline.classesTaught === 1 ? "class" : "classes"} taught this cycle.
        </p>

        <CeSection discipline={discipline} today={today} onUpdate={onUpdate} />

        {discipline.notes ? (
          <p className="rounded-xl bg-muted px-3 py-2 text-sm whitespace-pre-wrap">
            {discipline.notes}
          </p>
        ) : null}

        <History discipline={discipline} />

        <div className="grid grid-cols-3 gap-2">
          <Button
            type="button"
            variant="outline"
            className="h-12 whitespace-normal px-2 text-sm"
            onClick={onEdit}
          >
            {incomplete ? "Add details" : "Edit"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-12 whitespace-normal px-2 text-sm"
            onClick={onCycle}
          >
            New cycle
          </Button>
          <Button
            type="button"
            variant="destructive"
            className="h-12 whitespace-normal px-2 text-sm"
            onClick={onDelete}
          >
            Delete
          </Button>
        </div>
      </div>
    </article>
  );
}

function Stat({
  label,
  value,
  unit,
  valueClass,
}: {
  label: string;
  value: string;
  unit: string;
  valueClass?: string;
}) {
  return (
    <div className="rounded-xl bg-muted px-2 py-3 text-center">
      <dt className="text-[0.7rem] font-medium tracking-wide text-muted-foreground uppercase">
        {label}
      </dt>
      <dd className="mt-1">
        <span className={cn("block text-2xl font-semibold tabular-nums tracking-tight", valueClass)}>
          {value}
        </span>
        <span className="text-xs text-muted-foreground">{unit}</span>
      </dd>
    </div>
  );
}

function History({ discipline }: { discipline: Discipline }) {
  const [expanded, setExpanded] = useState(false);
  const current = discipline.logs.filter((log) => log.cycleId === discipline.cycleId).slice().reverse();
  const visible = expanded ? current : current.slice(0, PREVIEW_COUNT);
  const earlier = discipline.cycles.filter((cycle) => cycle.id !== discipline.cycleId).slice().reverse();
  const known = new Set(discipline.cycles.map((cycle) => cycle.id));
  const orphans = discipline.logs.filter(
    (log) => log.cycleId !== discipline.cycleId && !known.has(log.cycleId),
  );
  const logged = loggedTotal(discipline);
  const handEdited = current.length > 0 && discipline.classesTaught !== logged;

  return (
    <section aria-label={`${discipline.name} class history`} className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">This cycle</h3>
      {current.length === 0 ? (
        <p className="text-sm text-muted-foreground">No classes logged this cycle.</p>
      ) : (
        <LogList logs={visible} />
      )}
      {current.length > PREVIEW_COUNT ? (
        <Button
          type="button"
          variant="ghost"
          className="h-11 self-start px-2 text-sm"
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Show less" : `Show all ${current.length}`}
        </Button>
      ) : null}
      {handEdited ? (
        <p className="text-sm text-muted-foreground">
          The count was edited by hand, so it may not match the tap history.
        </p>
      ) : null}
      {earlier.length > 0 || orphans.length > 0 ? (
        <details className="rounded-xl bg-muted/70 px-3">
          <summary className="cursor-pointer py-3 text-sm font-medium">
            Earlier cycles{earlier.length > 0 ? ` (${earlier.length})` : ""}
          </summary>
          <div className="flex flex-col gap-4 pb-3">
            {earlier.map((cycle) => (
              <EarlierCycle key={cycle.id} cycle={cycle} discipline={discipline} />
            ))}
            {orphans.length > 0 ? (
              <div>
                <p className="text-sm font-medium">Other logged classes</p>
                <LogList logs={orphans.slice().reverse()} />
              </div>
            ) : null}
          </div>
        </details>
      ) : null}
    </section>
  );
}

function EarlierCycle({ cycle, discipline }: { cycle: CycleRecord; discipline: Discipline }) {
  const logs = discipline.logs.filter((log) => log.cycleId === cycle.id).slice().reverse();
  const parts = [
    cycle.startDate ? `Started ${formatDate(cycle.startDate)}` : null,
    cycle.closedOn ? `Renewed ${formatDate(cycle.closedOn)}` : null,
    cycle.classesTaughtAtClose !== null ? `${cycle.classesTaughtAtClose} classes at renewal` : null,
    cycle.ceHoursAtClose !== null ? `${cycle.ceHoursAtClose} continuing education at renewal` : null,
    cycle.expirationDate ? `Card date ${formatDate(cycle.expirationDate)}` : null,
  ].filter(Boolean);

  return (
    <div>
      <p className="text-sm text-muted-foreground">{parts.join(" · ") || "Earlier cycle"}</p>
      {logs.length > 0 ? <LogList logs={logs} /> : <p className="text-sm text-muted-foreground">No taps logged.</p>}
    </div>
  );
}

function LogList({ logs }: { logs: { id: string; date: string; delta: 1 | -1 }[] }) {
  return (
    <ul className="divide-y divide-border">
      {logs.map((log) => (
        <li key={log.id} className="flex items-center justify-between gap-3 py-2 text-sm">
          <time dateTime={log.date}>{formatDate(log.date)}</time>
          <span
            className={cn(
              "font-semibold tabular-nums",
              log.delta > 0 ? "text-status-ok" : "text-muted-foreground",
            )}
          >
            {log.delta > 0 ? "+1" : "−1"}
          </span>
        </li>
      ))}
    </ul>
  );
}
