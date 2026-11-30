"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";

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
import { Textarea } from "@/components/ui/textarea";
import { parseCycleDraft, parseDraft, type CycleDraft } from "@/lib/cards";
import { daysUntil, isValidISODate } from "@/lib/dates";
import type { AppData, DisciplineDraft, DisciplineInput, FieldErrors } from "@/lib/types";

const controlClass = "h-12 px-3 text-base md:text-base";

export function DisciplineFormDialog({
  mode,
  initialDraft,
  onClose,
  onSubmit,
}: {
  mode: "add" | "edit";
  initialDraft: DisciplineDraft;
  onClose: () => void;
  onSubmit: (input: DisciplineInput) => void;
}) {
  const formId = useId();
  const [draft, setDraft] = useState(initialDraft);
  const [errors, setErrors] = useState<FieldErrors>({});

  function update<K extends keyof DisciplineDraft>(key: K, value: DisciplineDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseDraft(draft);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    onSubmit(parsed.value);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} disablePointerDismissal>
      <DialogContent className="flex max-h-[min(40rem,calc(100dvh-1.5rem))] flex-col gap-3 overflow-hidden sm:max-w-md">
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle className="text-lg">
            {mode === "add" ? "Add a certification" : `Edit ${initialDraft.name || "certification"}`}
          </DialogTitle>
          <DialogDescription>
            {mode === "add"
              ? "Type any name, including one that is not already on the list. Set the expiration and classes required now, or later."
              : "Change the expiration date, how many classes this certification requires, or the other details."}
          </DialogDescription>
        </DialogHeader>
        <form id={formId} className="flex min-h-0 flex-1 flex-col gap-3" onSubmit={submit} noValidate>
          <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto pr-1">
            <Field label="Certification" htmlFor={`${formId}-name`} error={errors.name}>
              <Input
                id={`${formId}-name`}
                className={controlClass}
                value={draft.name}
                onChange={(event) => update("name", event.target.value)}
                autoComplete="off"
                placeholder="PALS"
                autoFocus={mode === "add"}
              />
            </Field>
            <Field
              label="Card expiration"
              htmlFor={`${formId}-expiration`}
              error={errors.expirationDate}
              hint="The date printed on the card."
            >
              <Input
                id={`${formId}-expiration`}
                className={controlClass}
                type="date"
                value={draft.expirationDate}
                onChange={(event) => update("expirationDate", event.target.value)}
              />
            </Field>
            <Field
              label="Classes required"
              htmlFor={`${formId}-required`}
              error={errors.classesRequired}
              hint="How many classes this certification requires. Leave blank if you don't know yet."
            >
              <Input
                id={`${formId}-required`}
                className={controlClass}
                inputMode="numeric"
                value={draft.classesRequired}
                onChange={(event) => update("classesRequired", event.target.value)}
                placeholder="8"
              />
            </Field>
            <Field
              label="Classes taught this cycle"
              htmlFor={`${formId}-taught`}
              error={errors.classesTaught}
              hint="Include classes from before you started logging taps."
            >
              <Input
                id={`${formId}-taught`}
                className={controlClass}
                inputMode="numeric"
                value={draft.classesTaught}
                onChange={(event) => update("classesTaught", event.target.value)}
              />
            </Field>
            <Field
              label="Cycle start"
              htmlFor={`${formId}-start`}
              error={errors.cycleStartDate}
              hint="Optional. When this cycle began."
            >
              <Input
                id={`${formId}-start`}
                className={controlClass}
                type="date"
                value={draft.cycleStartDate}
                onChange={(event) => update("cycleStartDate", event.target.value)}
              />
            </Field>
            <Field label="Notes" htmlFor={`${formId}-notes`} error={errors.notes} hint="Optional.">
              <Textarea
                id={`${formId}-notes`}
                className="min-h-24 text-base md:text-base"
                value={draft.notes}
                onChange={(event) => update("notes", event.target.value)}
                placeholder="Anything you want to remember at renewal."
              />
            </Field>
          </div>
          <DialogFooter className="shrink-0 flex-col sm:flex-row">
            <Button type="button" variant="outline" className="h-12" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="h-12 font-semibold">
              {mode === "add" ? "Add certification" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CycleDialog({
  name,
  initialDraft,
  today,
  onClose,
  onSubmit,
}: {
  name: string;
  initialDraft: CycleDraft;
  today: Date;
  onClose: () => void;
  onSubmit: (value: {
    expirationDate: string;
    cycleStartDate: string | null;
    classesRequired: number | null;
  }) => void;
}) {
  const formId = useId();
  const [draft, setDraft] = useState(initialDraft);
  const [errors, setErrors] = useState<Partial<Record<keyof CycleDraft, string>>>({});
  const past =
    isValidISODate(draft.expirationDate) && daysUntil(draft.expirationDate, today) < 0;

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseCycleDraft(draft);
    if (!parsed.ok) {
      setErrors(parsed.errors);
      return;
    }
    onSubmit(parsed.value);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()} disablePointerDismissal>
      <DialogContent className="max-h-[calc(100dvh-1.5rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg">Start a new {name} cycle</DialogTitle>
          <DialogDescription>
            The class count goes back to zero. Class history stays on the card.
          </DialogDescription>
        </DialogHeader>
        <form id={formId} className="grid gap-4" onSubmit={submit} noValidate>
          <Field
            label="New expiration"
            htmlFor={`${formId}-expiration`}
            error={errors.expirationDate}
            hint={past ? "That date is already past, so the card will show as expired." : "The date on the renewed card."}
          >
            <Input
              id={`${formId}-expiration`}
              className={controlClass}
              type="date"
              value={draft.expirationDate}
              onChange={(event) => {
                setDraft((current) => ({ ...current, expirationDate: event.target.value }));
                setErrors((current) => ({ ...current, expirationDate: undefined }));
              }}
            />
          </Field>
          <Field
            label="Cycle start"
            htmlFor={`${formId}-start`}
            error={errors.cycleStartDate}
            hint="Optional. Defaults to blank if you clear it."
          >
            <Input
              id={`${formId}-start`}
              className={controlClass}
              type="date"
              value={draft.cycleStartDate}
              onChange={(event) => {
                setDraft((current) => ({ ...current, cycleStartDate: event.target.value }));
                setErrors((current) => ({ ...current, cycleStartDate: undefined }));
              }}
            />
          </Field>
          <Field
            label="Classes required"
            htmlFor={`${formId}-required`}
            error={errors.classesRequired}
            hint="Leave blank to keep this unknown."
          >
            <Input
              id={`${formId}-required`}
              className={controlClass}
              inputMode="numeric"
              value={draft.classesRequired}
              onChange={(event) => {
                setDraft((current) => ({ ...current, classesRequired: event.target.value }));
                setErrors((current) => ({ ...current, classesRequired: undefined }));
              }}
            />
          </Field>
          <DialogFooter className="flex-col sm:flex-row">
            <Button type="button" variant="outline" className="h-12" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="h-12 font-semibold">
              Start cycle
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteDialog({
  name,
  onClose,
  onConfirm,
}: {
  name: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-lg">Delete {name}?</DialogTitle>
          <DialogDescription>
            The class history on this card goes with it. This only removes it from this device.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col sm:flex-row">
          <Button type="button" variant="outline" className="h-12" onClick={onClose}>
            Keep it
          </Button>
          <Button type="button" variant="destructive" className="h-12 font-semibold" onClick={onConfirm}>
            Delete {name}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ImportDialog({
  backup,
  photoCount = 0,
  onClose,
  onConfirm,
}: {
  backup: AppData;
  photoCount?: number;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const count = backup.disciplines.length;
  const label = count === 1 ? "1 card" : `${count} cards`;
  const photoLabel =
    photoCount === 0 ? "" : photoCount === 1 ? " and 1 photo" : ` and ${photoCount} photos`;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-lg">Replace cards on this device?</DialogTitle>
          <DialogDescription>
            This backup has {label}{photoLabel}. The cards stored here now will be overwritten.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col sm:flex-row">
          <Button type="button" variant="outline" className="h-12" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" className="h-12 font-semibold" onClick={onConfirm}>
            Replace cards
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
      {error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-sm text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
