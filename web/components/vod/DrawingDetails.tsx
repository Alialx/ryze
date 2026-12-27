"use client";

import { useId, useState } from "react";

import { Field } from "@/components/home/parts";
import { Button } from "@/components/ui/button";
import { Select, type SelectOption } from "@/components/ui/select";
import { CATEGORY_LABELS, MAX_DETAIL, MAX_NAME, type Canvas, type Category, type DrawingChanges } from "@/lib/drawing";
import { FIELD_CLASS } from "@/lib/fields";
import { cn } from "@/lib/utils";

const TEXTS = [
  { name: "observation", label: "Observation", hint: "What happened in this moment?" },
  { name: "takeaway", label: "Coaching takeaway", hint: "What should the team learn or do differently?" },
] as const;

const CATEGORIES: SelectOption<Category | "none">[] = [
  { value: "none", label: "No category" },
  ...Object.entries(CATEGORY_LABELS).map(([value, label]) => ({ value: value as Category, label })),
];

/**
 * What the open drawing is about. Fields you haven't touched follow teammates' changes, and
 * only the ones you changed are saved. The draft belongs to the caller, so closing the drawing keeps it.
 */
export function DrawingDetailsPanel({
  drawing,
  draft,
  canEdit,
  className,
  onDraft,
  onSave,
}: {
  drawing: Canvas;
  draft: DrawingChanges;
  canEdit: boolean;
  className?: string;
  onDraft: (draft: DrawingChanges) => void;
  onSave: (changes: DrawingChanges) => Promise<void>;
}) {
  const id = useId();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const values = { ...drawing, ...draft };
  const changed = Object.keys(draft).length > 0;

  function change<K extends keyof DrawingChanges>(name: K, value: DrawingChanges[K]) {
    const next = { ...draft, [name]: value };
    if ((value ?? "") === (drawing[name] ?? "")) delete next[name];
    onDraft(next);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!changed || saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await onSave(draft);
      onDraft({});
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  const heading = (
    <h3 id={`${id}-title`} className="text-base">
      Details
    </h3>
  );
  const box = cn("flex flex-col gap-3 border-t border-separator px-1 pt-3", className);

  if (!canEdit) {
    const written = TEXTS.filter(({ name }) => drawing[name]);
    return (
      <section aria-labelledby={`${id}-title`} className={box}>
        {heading}
        {/* The title and category show on the drawing's row */}
        {written.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing written yet</p>
        ) : (
          <dl className="flex flex-col gap-3 text-sm">
            {written.map(({ name, label }) => (
              <div key={name} className="flex flex-col gap-1">
                <dt className="font-medium">{label}</dt>
                <dd className="break-words whitespace-pre-wrap">{drawing[name]}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    );
  }

  return (
    <form aria-labelledby={`${id}-title`} onSubmit={save} className={box}>
      {heading}
      <Field label="Title" htmlFor={`${id}-title-field`}>
        <input
          id={`${id}-title-field`}
          placeholder="Name this moment"
          value={values.name ?? ""}
          maxLength={MAX_NAME}
          disabled={saving}
          onChange={(event) => change("name", event.target.value)}
          className={cn(FIELD_CLASS, "h-10")}
        />
      </Field>
      <Field label="Category" htmlFor={`${id}-category`}>
        <Select
          id={`${id}-category`}
          value={values.category ?? "none"}
          options={CATEGORIES}
          disabled={saving}
          onChange={(value) => change("category", value === "none" ? null : value)}
          className={cn(!values.category && "text-placeholder")}
        />
      </Field>
      {TEXTS.map(({ name, label, hint }) => (
        <Field key={name} label={label} htmlFor={`${id}-${name}`}>
          <textarea
            id={`${id}-${name}`}
            placeholder={hint}
            value={values[name] ?? ""}
            maxLength={MAX_DETAIL}
            disabled={saving}
            onChange={(event) => change(name, event.target.value)}
            className={cn(FIELD_CLASS, "field-sizing-content max-h-48 min-h-20 resize-none py-2.5 leading-5")}
          />
        </Field>
      ))}
      {failed && (
        <p role="alert" className="text-sm text-purple-strong">
          Ryze couldn&apos;t save the details. Try again.
        </p>
      )}
      <Button type="submit" size="lg" className="self-start px-4" disabled={!changed || saving}>
        Save details
      </Button>
    </form>
  );
}
