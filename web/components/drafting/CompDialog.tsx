"use client";

import { useId, useState } from "react";

import { ChampionSet } from "@/components/drafting/champions";
import { Field } from "@/components/home/parts";
import { RoleIcon, ROLE_LABELS } from "@/components/RoleIcon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, useDeleteTeamComp, useSaveTeamComp } from "@/lib/api";
import { DRAFT_ROLES, placeChampion, STYLE_OPTIONS, type DraftStyle, type TeamComp } from "@/lib/drafting";
import { FIELD_CLASS } from "@/lib/fields";
import { cn } from "@/lib/utils";

/** Adds a team comp, or edits or deletes the one given. Coaches only. */
export function CompDialog({ comp, open, onClose }: { comp: TeamComp | null; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto p-6 sm:max-w-lg">{open && <CompForm comp={comp} onDone={onClose} />}</DialogContent>
    </Dialog>
  );
}

function CompForm({ comp, onDone }: { comp: TeamComp | null; onDone: () => void }) {
  const id = useId();
  const save = useSaveTeamComp();
  const remove = useDeleteTeamComp();
  const [name, setName] = useState(comp?.name ?? "");
  const [positions, setPositions] = useState(comp?.positions ?? {});
  const [style, setStyle] = useState<DraftStyle | "">(comp?.style ?? "");
  const [notes, setNotes] = useState(comp?.notes ?? "");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = save.isPending || remove.isPending;
  const failed = (fallback: string) => (failure: unknown) => setError(failure instanceof ApiError && failure.detail ? failure.detail : fallback);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setError("Give the comp a name");
    setError(null);
    save.mutate(
      { id: comp?.id, name: name.trim(), positions, style: style || null, notes: notes.trim() },
      { onSuccess: onDone, onError: failed("Ryze couldn't save the comp") },
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <DialogHeader className="gap-1 pr-8">
        <DialogTitle className="text-lg">{comp ? "Edit team comp" : "Add a team comp"}</DialogTitle>
        <DialogDescription>A line-up your team plays often. The whole team can see it.</DialogDescription>
      </DialogHeader>
      <Field label="Name" htmlFor={`${id}-name`}>
        <input id={`${id}-name`} value={name} maxLength={80} placeholder="Front to back" onChange={(event) => setName(event.target.value)} className={cn(FIELD_CLASS, "h-10")} />
      </Field>
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium">Champions</legend>
        {DRAFT_ROLES.map((role) => (
          <div key={role} className="flex items-start gap-3">
            <span className="flex h-9 w-24 shrink-0 items-center gap-2 text-sm">
              <RoleIcon role={role} />
              {ROLE_LABELS[role]}
            </span>
            <div className="min-w-0 flex-1">
              {/* One champion, so a new one takes the old one's place */}
              <ChampionSet
                label={ROLE_LABELS[role]}
                role={role}
                ids={[positions[role] ?? []].flat()}
                editable
                onChange={(ids) => setPositions(placeChampion(positions, role, ids.at(-1)))}
                single
              />
            </div>
          </div>
        ))}
      </fieldset>
      <Field label="Style" htmlFor={`${id}-style`}>
        <Select<DraftStyle | ""> id={`${id}-style`} value={style} options={[{ value: "", label: "Not chosen" }, ...STYLE_OPTIONS]} onChange={setStyle} />
      </Field>
      <Field label="Notes" htmlFor={`${id}-notes`}>
        <Textarea id={`${id}-notes`} rows={4} value={notes} maxLength={2000} placeholder="When to pick it and how to play it" onChange={(event) => setNotes(event.target.value)} />
      </Field>
      {error && (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      )}
      <DialogFooter className="-mx-6 -mb-6 px-6">
        {comp && (
          <Button
            type="button"
            size="lg"
            variant="ghost"
            className="px-4 sm:mr-auto"
            disabled={busy}
            onClick={() => (confirming ? remove.mutate(comp.id, { onSuccess: onDone, onError: failed("Ryze couldn't delete the comp") }) : setConfirming(true))}
          >
            {confirming ? "Delete for everyone?" : "Delete"}
          </Button>
        )}
        <Button type="button" size="lg" variant="outline" className="px-4" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg" className="px-4" disabled={busy}>
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}
