"use client";

import { Plus } from "lucide-react";
import { useRef, useState } from "react";

import { LoadError } from "@/components/cards/InsightCard";
import { ChampionGrid, ChampionIcon, ChampionSet, useChampionLookup } from "@/components/drafting/champions";
import type { StepProps } from "@/components/drafting/DraftEditor";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDraftContext, usePlayers } from "@/lib/api";
import { openRoles, picksOf, prepIdeas, suggest, turnAt, unavailable, type DraftPrep } from "@/lib/drafting";
import { cn } from "@/lib/utils";

/**
 * Suggestions, priority picks, target bans and every champion, in one panel as tall as the screen.
 * The champions scroll; the lists above them do too only when the window is too short to fit them.
 */
export function DraftPanel({ draft, editable, opponent, save, className }: StepProps & { className?: string }) {
  const { query, champions, byId, roles } = useChampionLookup();
  const players = usePlayers().data ?? [];
  const context = useDraftContext(draft.id, draft.opponent_id);
  const [chosen, setChosen] = useState<string | null>(null);
  const [onlyOpen, setOnlyOpen] = useState(true);
  const confirm = useRef<HTMLDivElement>(null);

  const turn = turnAt(draft.turns.length, draft.we_pick_first);
  const gone = unavailable(draft);
  const selected = chosen && !gone.has(chosen) ? chosen : null;
  const nameOf = (id: string) => byId.get(id)?.name ?? id;
  const open = turn?.kind === "pick" && onlyOpen ? openRoles(picksOf(draft, turn.team), roles) : null;
  const shown = open ? champions.filter((c) => c.roles.some((role) => open.includes(role))) : champions;
  const suggestions = suggest({ draft, players, roles, context: context.data, opponent });
  const ideas = prepIdeas({ draft, players, context: context.data, opponent });
  const named = opponent === "The opponent" ? "this opponent" : opponent;

  function take(champion: string | null) {
    save({ turns: [...draft.turns, champion] });
    setChosen(null);
  }

  const list = (title: string, key: "priority" | "bans") => (
    <Section title={title}>
      <ChampionSet label={title} ids={draft.prep[key]} editable={editable} onChange={(ids) => save({ prep: { ...draft.prep, [key]: ids } satisfies DraftPrep })}>
        {editable && ideas[key].length > 0
          ? ideas[key].map(({ id, reasons }) => (
              <li key={id}>
                <button
                  type="button"
                  title={reasons.join(" · ")}
                  aria-label={`Add ${nameOf(id)}. ${reasons.join(". ")}`}
                  onClick={() => save({ prep: { ...draft.prep, [key]: [...draft.prep[key], id] } })}
                  className="flex items-center gap-2 rounded-full border border-dashed border-purple-soft py-[3px] pr-2 pl-1 text-sm text-purple-strong hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <ChampionIcon id={id} size={24} className="rounded-full" />
                  {nameOf(id)}
                  <Plus className="size-3.5" strokeWidth={1.75} aria-hidden />
                </button>
              </li>
            ))
          : null}
      </ChampionSet>
      {editable && !draft.opponent_id && !ideas[key].length && <p className="text-xs text-muted-foreground">Choose an opponent in Set up to see ideas</p>}
    </Section>
  );

  return (
    <aside
      aria-label="Champions and suggestions"
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-card border border-separator bg-card shadow-card lg:min-h-0",
        className,
      )}
    >
      <div className="flex min-h-0 flex-col divide-y divide-separator px-5 lg:overflow-y-auto lg:[scrollbar-width:thin]">
        {turn && (
          <Section title={turn.team === "ours" ? "Suggestions" : `Seen from ${opponent}`}>
            {context.isPending ? (
              <Skeleton className="h-32 rounded-inner" />
            ) : suggestions.length ? (
              <ol className="-mx-2 flex flex-col">
                {suggestions.map(({ id, reasons }) => (
                  <li key={id}>
                    <button
                      type="button"
                      disabled={!editable}
                      aria-pressed={selected === id}
                      title={reasons.join(" · ")}
                      onClick={() => {
                        setChosen(id);
                        // On small or short screens the confirm button may be out of sight
                        confirm.current?.scrollIntoView({ block: "nearest" });
                      }}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-[12px] px-2 py-0.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        selected === id ? "bg-brain-light" : "enabled:hover:bg-accent",
                      )}
                    >
                      <ChampionIcon id={id} size={28} />
                      <span className="shrink-0 text-sm font-medium">{nameOf(id)}</span>
                      <span className="min-w-0 truncate text-xs text-muted-foreground">{reasons.join(" · ")}</span>
                    </button>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">
                {turn.team === "theirs"
                  ? `Finished drafts against ${named} will show what they ${turn.kind} here.`
                  : turn.kind === "pick"
                    ? "Add to your champion pools or priority picks to see suggestions."
                    : `Add target bans, or approve notes on ${named}, to see suggestions.`}
              </p>
            )}
            {context.isError && <LoadError what="your notes and saved drafts" retry={context.refetch} />}
          </Section>
        )}
        {list("Priority picks", "priority")}
        {list("Target bans", "bans")}
      </div>
      {turn && (
        <Section
          title="Champions"
          grow
          action={
            editable && (
              <div ref={confirm} className="flex items-center gap-1">
                {turn.kind === "ban" && (
                  <Button variant="ghost" className="px-3" onClick={() => take(null)}>
                    No ban
                  </Button>
                )}
                <Button className="px-3" disabled={!selected} aria-label={selected ? `Confirm ${turn.kind}: ${nameOf(selected)}` : undefined} onClick={() => take(selected)}>
                  Confirm {turn.kind}
                </Button>
              </div>
            )
          }
        >
          {query.isPending ? (
            <Skeleton className="h-64 rounded-inner" />
          ) : query.isError ? (
            <LoadError what="the champions" retry={query.refetch} />
          ) : (
            <>
              {turn.kind === "pick" && (
                <label className="flex w-fit items-center gap-2 text-sm">
                  <input type="checkbox" checked={onlyOpen} onChange={(event) => setOnlyOpen(event.target.checked)} className="size-4 accent-purple" />
                  Only positions still open
                </label>
              )}
              <ChampionGrid champions={shown} selected={selected} unavailable={gone} disabled={!editable} onSelect={setChosen} />
            </>
          )}
        </Section>
      )}
    </aside>
  );
}

/** A grow section takes the height the others leave. */
function Section({ title, action, grow, children }: { title: string; action?: React.ReactNode; grow?: boolean; children: React.ReactNode }) {
  return (
    <section aria-label={title} className={cn("flex flex-col", grow ? "gap-2 border-t border-separator px-5 pt-2 pb-3 lg:min-h-56 lg:flex-1 lg:shrink-0" : "shrink-0 gap-1.5 py-2.5")}>
      <div className={cn("flex items-center justify-between gap-3", action && "min-h-8")}>
        <h2 className="text-base">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
