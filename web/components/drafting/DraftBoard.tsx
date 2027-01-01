"use client";

import { ArrowRight, Undo2 } from "lucide-react";

import { ChampionIcon, useChampionLookup } from "@/components/drafting/champions";
import type { StepProps } from "@/components/drafting/DraftEditor";
import { DraftPanel } from "@/components/drafting/DraftPanel";
import { Notes, PatchCard, Pools } from "@/components/drafting/Prepare";
import { Card } from "@/components/Placeholder";
import { Button } from "@/components/ui/button";
import { slots, turnAt, TURN_COUNT, type Draft, type Team } from "@/lib/drafting";
import { cn } from "@/lib/utils";

/**
 * Preparing and drafting on one page. On wide screens it fills the window: the board and the panel on
 * the right stay put, and what the team knows scrolls in its own area under the board. On small screens
 * the page scrolls as usual and the panel follows the board.
 */
export function DraftBoard({ onPlan, ...props }: StepProps & { onPlan: () => void }) {
  const { draft, editable, opponent, save } = props;
  const { byId } = useChampionLookup();
  const turn = turnAt(draft.turns.length, draft.we_pick_first);
  const nameOf = (id: string) => byId.get(id)?.name ?? id;

  return (
    <div className="grid grid-cols-1 gap-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_340px] lg:grid-rows-[minmax(0,1fr)] lg:gap-x-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      {/* One column on wide screens; on small ones its two parts sit around the panel */}
      <div className="contents lg:@container lg:flex lg:min-h-0 lg:min-w-0 lg:flex-col lg:gap-4">
        <Card className="order-1 flex min-w-0 shrink-0 flex-col gap-4 lg:px-5 lg:py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div aria-live="polite">
              <h2 className="text-lg">{turn ? `${turn.team === "ours" ? "We" : opponent} ${turn.kind}` : "Draft finished"}</h2>
              <p className="text-sm text-muted-foreground">{turn ? `Turn ${draft.turns.length + 1} of ${TURN_COUNT}` : "All 20 turns are done"}</p>
            </div>
            <div className="flex items-center gap-2">
              {editable && (
                <Button variant="outline" size="lg" className="px-4" disabled={!draft.turns.length} onClick={() => save({ turns: draft.turns.slice(0, -1) })}>
                  <Undo2 strokeWidth={1.75} aria-hidden />
                  Undo
                </Button>
              )}
              {!turn && (
                <Button size="lg" className="px-4" onClick={onPlan}>
                  Game plan
                  <ArrowRight strokeWidth={1.75} aria-hidden />
                </Button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:gap-8">
            {(["ours", "theirs"] as const).map((team) => (
              <TeamTurns key={team} team={team} title={team === "ours" ? "Us" : opponent} draft={draft} nameOf={nameOf} />
            ))}
          </div>
        </Card>
        {/* The scrollbar sits in the gap between the columns; 100cqw keeps the cards as wide as the board */}
        <div
          tabIndex={0}
          role="group"
          aria-label="Champion pools, draft notes and patch changes"
          className="order-3 flex min-w-0 flex-col gap-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none lg:-mr-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:thin] lg:*:w-[100cqw] lg:*:shrink-0"
        >
          <Pools draft={draft} editable={editable} save={save} />
          <Notes opponentId={draft.opponent_id} opponent={opponent} />
          <PatchCard draft={draft} />
        </div>
      </div>
      <DraftPanel {...props} className="order-2" />
    </div>
  );
}

function TeamTurns({ team, title, draft, nameOf }: { team: Team; title: string; draft: Draft; nameOf: (id: string) => string }) {
  const side = (draft.our_side === "blue") === (team === "ours") ? "Blue side" : "Red side";
  const first = draft.we_pick_first === (team === "ours");
  return (
    <section aria-label={title} className="flex min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="truncate text-base">{title}</h3>
        <span className="shrink-0 text-xs text-muted-foreground">
          {side}
          {first && " · First pick"}
        </span>
      </div>
      {(["ban", "pick"] as const).map((kind) => (
        <ol key={kind} aria-label={kind === "ban" ? "Bans" : "Picks"} className="grid grid-cols-5 gap-2">
          {slots(draft, team, kind).map(({ turn, champion }) => {
            const now = turn === draft.turns.length;
            return (
              <li key={turn} className="flex min-w-0 flex-col items-center gap-1">
                <span
                  aria-current={now ? "step" : undefined}
                  className={cn(
                    "flex items-center justify-center rounded-[14px] text-xs",
                    "aspect-square w-full",
                    kind === "ban" ? "max-w-10" : "max-w-14",
                    now ? "turn-now bg-purple text-sm font-semibold text-white" : "bg-secondary text-muted-foreground",
                  )}
                >
                  {champion ? <ChampionIcon id={champion} size={kind === "ban" ? 40 : 56} className={cn("size-full!", kind === "ban" && "opacity-60 grayscale")} /> : champion === null ? "None" : turn + 1}
                </span>
                <span className="h-4 w-full truncate text-center text-xs">{champion && nameOf(champion)}</span>
              </li>
            );
          })}
        </ol>
      ))}
    </section>
  );
}
