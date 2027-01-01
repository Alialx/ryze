"use client";

import { useId, useState } from "react";
import { toast } from "sonner";

import { Field } from "@/components/home/parts";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, useOpponents, usePlayers, useUpdateInsight, type Insight, type InsightChanges } from "@/lib/api";
import { FIELD_CLASS } from "@/lib/fields";
import { PHASE_OPTIONS, TOPIC_OPTIONS, type InsightPhase, type InsightTopic } from "@/lib/insights";
import { cn } from "@/lib/utils";

/** Edits a card's words and tags, and approves suggestions. Coaches only. */
export function InsightDialog({
  insight,
  open,
  onOpenChange,
}: {
  insight: Insight;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto p-6 sm:max-w-lg">
        {open && <InsightForm insight={insight} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function InsightForm({ insight, onDone }: { insight: Insight; onDone: () => void }) {
  const id = useId();
  const players = usePlayers().data ?? [];
  const opponents = useOpponents().data ?? [];
  const update = useUpdateInsight();
  const [summary, setSummary] = useState(insight.summary ?? "");
  const [text, setText] = useState(insight.text);
  const [playerIds, setPlayerIds] = useState(insight.player_ids);
  const [opponentId, setOpponentId] = useState(insight.opponent_id ?? "");
  const [phase, setPhase] = useState<InsightPhase | "">(insight.phase ?? "");
  const [topic, setTopic] = useState<InsightTopic | "">(insight.topic ?? "");
  const [error, setError] = useState<string | null>(null);

  const suggested = insight.status === "suggested";
  const reason = (failure: unknown, fallback: string) => (failure instanceof ApiError && failure.detail ? failure.detail : fallback);

  // mutateAsync, because an approved card has often left the list by the time it is saved or undone
  async function undo() {
    try {
      await update.mutateAsync({ id: insight.id, changes: { status: "suggested" } });
    } catch (failure) {
      toast.error(reason(failure, "Ryze couldn't undo that"));
    }
  }

  async function save(approve: boolean) {
    if (!text.trim()) {
      setError("Write what the card should say");
      return;
    }
    const changes: InsightChanges = {
      text: text.trim(),
      summary: summary.trim() || null,
      player_ids: playerIds,
      opponent_id: opponentId || null,
      phase: phase || null,
      topic: topic || null,
      ...(approve && { status: "approved" }),
    };
    try {
      await update.mutateAsync({ id: insight.id, changes });
      if (approve) toast.success("Insight approved", { action: { label: "Undo", onClick: () => void undo() } });
      onDone();
    } catch (failure) {
      setError(reason(failure, "Ryze couldn't save the card"));
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    void save(suggested);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Edit insight</DialogTitle>
        <DialogDescription>
          {suggested ? "Players see it once you approve it." : "Changes show for the team straight away."}
        </DialogDescription>
      </DialogHeader>
      <Field label="Title" htmlFor={`${id}-summary`}>
        <input
          id={`${id}-summary`}
          maxLength={200}
          className={cn(FIELD_CLASS, "h-10")}
          value={summary}
          placeholder="Late mid arrival at herald"
          onChange={(e) => setSummary(e.target.value)}
        />
      </Field>
      <Field label="Insight" htmlFor={`${id}-text`}>
        <Textarea id={`${id}-text`} required maxLength={2000} className="min-h-28" value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Players</legend>
        <div className="flex flex-wrap gap-2">
          {players.map((player) => (
            <label
              key={player.id}
              className="flex h-8 cursor-pointer items-center rounded-full border border-border bg-card px-3 text-sm transition-colors hover:bg-accent has-checked:border-purple-strong has-checked:bg-purple-tint has-checked:text-purple-strong has-focus-visible:ring-2 has-focus-visible:ring-ring"
            >
              <input
                type="checkbox"
                className="sr-only"
                checked={playerIds.includes(player.id)}
                onChange={(e) =>
                  setPlayerIds((current) => (e.target.checked ? [...current, player.id] : current.filter((p) => p !== player.id)))
                }
              />
              {player.ign}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Opponent" htmlFor={`${id}-opponent`}>
          <Select id={`${id}-opponent`} value={opponentId} options={[{ value: "", label: "None" }, ...opponents.map((o) => ({ value: o.id, label: o.name }))]} onChange={setOpponentId} />
        </Field>
        <Field label="Topic" htmlFor={`${id}-topic`}>
          <Select<InsightTopic | ""> id={`${id}-topic`} value={topic} options={[{ value: "", label: "None" }, ...TOPIC_OPTIONS]} onChange={setTopic} />
        </Field>
        <Field label="Phase" htmlFor={`${id}-phase`}>
          <Select<InsightPhase | ""> id={`${id}-phase`} value={phase} options={[{ value: "", label: "None" }, ...PHASE_OPTIONS]} onChange={setPhase} />
        </Field>
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      )}
      <DialogFooter className="-mx-6 -mb-6 px-6">
        <Button type="button" size="lg" variant="outline" className="px-4" onClick={onDone}>
          Cancel
        </Button>
        {suggested && (
          <Button type="button" size="lg" variant="outline" className="px-4" disabled={update.isPending} onClick={() => void save(false)}>
            Save
          </Button>
        )}
        <Button type="submit" size="lg" className="px-4" disabled={update.isPending}>
          {suggested ? "Save and approve" : "Save"}
        </Button>
      </DialogFooter>
    </form>
  );
}
