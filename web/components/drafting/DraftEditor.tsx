"use client";

import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { LoadError } from "@/components/cards/InsightCard";
import { DraftBoard } from "@/components/drafting/DraftBoard";
import { GamePlan } from "@/components/drafting/GamePlan";
import { ResultPill } from "@/components/drafting/parts";
import { SetUp } from "@/components/drafting/SetUp";
import { useDraftEditor } from "@/components/drafting/useDraftEditor";
import { Card } from "@/components/Placeholder";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, useCreateDraft, useDeleteDraft, useDraft, useOpponents } from "@/lib/api";
import { TURN_COUNT, type Draft, type DraftChanges } from "@/lib/drafting";
import { APP_ROOT } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";

const STEPS = [
  { value: "setup", label: "Set up" },
  { value: "draft", label: "Draft" },
  { value: "plan", label: "Game plan" },
] as const;
type Step = (typeof STEPS)[number]["value"];

export interface StepProps {
  draft: Draft;
  /** Coaches edit; the rest of the team reads */
  editable: boolean;
  /** The opponent's name, or "The opponent" */
  opponent: string;
  save: (changes: DraftChanges) => void;
}

// The title and steps stay put on wide screens; only what is below them scrolls
const STEP_CLASS = "lg:min-h-0 lg:flex-1 lg:overflow-y-auto";

const LIST_PATH = `${APP_ROOT}/drafting`;

export function DraftEditor({ id }: { id: string }) {
  const draft = useDraft(id);
  if (draft.isPending) return <Skeleton className="h-96 rounded-card" />;
  if (!draft.data) {
    const gone = draft.error instanceof ApiError && [404, 422].includes(draft.error.status);
    return (
      <Card>
        {gone ? <p className="text-sm text-muted-foreground">This draft isn&apos;t here. It may have been deleted.</p> : <LoadError what="this draft" retry={draft.refetch} />}
      </Card>
    );
  }
  return <Editor saved={draft.data} />;
}

function Editor({ saved }: { saved: Draft }) {
  const { manage } = useMemberRole();
  const { draft, save } = useDraftEditor(saved);
  const name = useOpponents().data?.find((o) => o.id === draft.opponent_id)?.name;
  const [step, setStep] = useState<Step>(draft.turns.length === TURN_COUNT ? "plan" : draft.turns.length ? "draft" : "setup");
  const router = useRouter();
  const create = useCreateDraft();
  const props: StepProps = { draft, editable: manage, opponent: name ?? "The opponent", save };

  const nextGame = () =>
    create.mutate(draft.id, {
      onSuccess: (next) => router.push(`${LIST_PATH}/${next.id}`),
      onError: (error) => toast.error(error instanceof ApiError && error.detail ? error.detail : "Ryze couldn't add the next game. Try again."),
    });

  return (
    <div data-fill className="flex flex-col gap-4 lg:h-full">
      <header className="flex shrink-0 flex-wrap items-center gap-3">
        <Link
          href={LIST_PATH}
          aria-label="Back to drafts"
          className="flex size-10 items-center justify-center rounded-full hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ArrowLeft className="size-5" strokeWidth={1.75} aria-hidden />
        </Link>
        <h1 className="min-w-0 text-2xl break-words sm:text-3xl">
          {name ? `vs ${name}` : "New draft"}, game {draft.game}
        </h1>
        <ResultPill result={draft.result} />
        {manage && (
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="lg" className="px-4" onClick={nextGame} disabled={create.isPending}>
              <Plus strokeWidth={1.75} aria-hidden />
              Next game
            </Button>
            <DeleteDraft id={draft.id} />
          </div>
        )}
      </header>
      <SegmentedControl label="Step" options={STEPS} value={step} onValueChange={(next) => setStep(next as Step)} className="w-full shrink-0 sm:max-w-lg" />
      {step === "setup" && (
        <div className={STEP_CLASS}>
          <SetUp {...props} />
        </div>
      )}
      {step === "draft" && <DraftBoard {...props} onPlan={() => setStep("plan")} />}
      {step === "plan" && (
        <div className={STEP_CLASS}>
          <GamePlan {...props} />
        </div>
      )}
    </div>
  );
}

function DeleteDraft({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const remove = useDeleteDraft();
  const router = useRouter();
  return (
    <>
      <Button variant="ghost" size="icon-lg" aria-label="Delete this draft" onClick={() => setOpen(true)}>
        <Trash2 strokeWidth={1.75} />
      </Button>
      <Dialog open={open} onOpenChange={(next) => !remove.isPending && setOpen(next)}>
        <DialogContent className="rounded-card border border-separator bg-card p-6 text-foreground shadow-card ring-0">
          <DialogHeader className="gap-2 pr-8">
            <DialogTitle className="text-lg">Delete this draft?</DialogTitle>
            <DialogDescription>It goes for the whole team, with its preparation and game plan. Other games in the series stay. This can&apos;t be undone.</DialogDescription>
          </DialogHeader>
          {remove.isError && (
            <p role="alert" className="text-sm text-purple-strong">
              Ryze couldn&apos;t delete it. Try again.
            </p>
          )}
          <DialogFooter className="-mx-6 -mb-6 mt-1 border-separator bg-card px-6 py-4">
            <Button variant="outline" onClick={() => setOpen(false)} disabled={remove.isPending}>
              Cancel
            </Button>
            <Button disabled={remove.isPending} onClick={() => remove.mutate(id, { onSuccess: () => router.replace(LIST_PATH) })}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
