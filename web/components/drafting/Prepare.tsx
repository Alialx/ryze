"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { LoadError, PrepNotes } from "@/components/cards/InsightCard";
import { ChampionIcon, ChampionSet, ROUND, SearchBox, useChampionLookup } from "@/components/drafting/champions";
import type { StepProps } from "@/components/drafting/DraftEditor";
import { Pill } from "@/components/home/parts";
import { Card } from "@/components/Placeholder";
import { RoleIcon, ROLE_LABELS } from "@/components/RoleIcon";
import { Skeleton } from "@/components/ui/skeleton";
import { useDraftContext, useInsights, usePlayers, type Player } from "@/lib/api";
import { DRAFT_ROLES, findChampions, type DraftPrep } from "@/lib/drafting";
import { PATCHES_PATH } from "@/lib/nav";
import { DIRECTION_PILLS } from "@/lib/patches";
import { cn } from "@/lib/utils";

const MATCHES = 5;

/** One search for every pool: each champion found has a button per player to add it to theirs. */
function PoolSearch({ roster, pools, onAdd }: { roster: Player[]; pools: DraftPrep["pools"]; onAdd: (playerId: string, champion: string) => void }) {
  const { champions } = useChampionLookup();
  const [search, setSearch] = useState("");
  const matches = search.trim() ? findChampions(champions, search, "").slice(0, MATCHES) : [];
  const has = (player: Player, id: string) => pools[player.id]?.includes(id) ?? false;

  /** Enter adds the first champion to the player in its main position. */
  function addFirst() {
    const [first] = matches;
    const player = first && roster.find((p) => p.role === first.roles[0]);
    if (!player) return;
    if (!has(player, first.id)) onAdd(player.id, first.id);
    setSearch("");
  }

  return (
    <div className="mb-5 flex flex-col gap-2">
      <SearchBox value={search} label="Search champions to add" onChange={setSearch} onEnter={addFirst} />
      {search.trim() && !matches.length && <p className="text-sm text-muted-foreground">No champions match</p>}
      {matches.length > 0 && (
        <ul className="flex flex-col rounded-inner bg-secondary px-3 py-1.5">
          {matches.map((champion) => (
            <li key={champion.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
              <ChampionIcon id={champion.id} size={32} />
              <span className="min-w-24 flex-1 truncate text-sm font-medium">{champion.name}</span>
              <div role="group" aria-label={`Add ${champion.name} to`} className="flex flex-wrap gap-1">
                {roster.map((player) => {
                  const added = has(player, champion.id);
                  return (
                    <button
                      key={player.id}
                      type="button"
                      disabled={added}
                      aria-label={added ? `In ${player.ign}'s pool` : `${player.ign}, ${ROLE_LABELS[player.role].toLowerCase()}`}
                      title={added ? `In ${player.ign}'s pool` : `Add to ${player.ign}'s pool`}
                      onClick={() => onAdd(player.id, champion.id)}
                      // The positions it is played in stand out
                      className={cn(ROUND, added ? "bg-brain-light text-purple-strong" : champion.roles.includes(player.role) ? "bg-card hover:bg-brain-light" : "opacity-50 hover:bg-card hover:opacity-100")}
                    >
                      {added ? <Check className="size-4" strokeWidth={1.75} aria-hidden /> : <RoleIcon role={player.role} />}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Your own players' champions, by position. Each new draft starts from the newest one's pools. */
export function Pools({ draft, editable, save }: Pick<StepProps, "draft" | "editable" | "save">) {
  const players = usePlayers();
  const roster = [...(players.data ?? [])].sort((a, b) => DRAFT_ROLES.indexOf(a.role) - DRAFT_ROLES.indexOf(b.role));
  const setPool = (playerId: string, ids: string[]) => save({ prep: { ...draft.prep, pools: { ...draft.prep.pools, [playerId]: ids } } });
  return (
    <Card title="Your team's champion pools">
      {editable && roster.length > 0 && (
        <PoolSearch roster={roster} pools={draft.prep.pools} onAdd={(playerId, champion) => setPool(playerId, [...(draft.prep.pools[playerId] ?? []), champion])} />
      )}
      {players.isPending ? (
        <Skeleton className="h-40 rounded-inner" />
      ) : players.isError ? (
        <LoadError what="the players" retry={players.refetch} />
      ) : (
        <ul className="flex flex-col divide-y divide-separator">
          {roster.map((player) => (
            <li key={player.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:gap-4">
              <span className="flex h-9 w-40 shrink-0 items-center gap-2 text-sm font-medium">
                <RoleIcon role={player.role} title={ROLE_LABELS[player.role]} />
                <span className="truncate">{player.ign}</span>
              </span>
              <div className="min-w-0 flex-1">
                <ChampionSet
                  label={`${player.ign}'s pool`}
                  search={false}
                  ids={draft.prep.pools[player.id] ?? []}
                  editable={editable}
                  onChange={(ids) => setPool(player.id, ids)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Approved draft notes on the opponent. */
export function Notes({ opponentId, opponent }: { opponentId: string | null; opponent: string }) {
  const insights = useInsights({ opponent_id: opponentId ?? undefined, topic: "draft", status: "approved" });
  return (
    <Card title="Draft notes">
      {!opponentId ? (
        <p className="text-sm text-muted-foreground">Choose an opponent in Set up to see your notes on their drafts.</p>
      ) : insights.isPending ? (
        <Skeleton className="h-24 rounded-inner" />
      ) : insights.isError ? (
        <LoadError what="the notes" retry={insights.refetch} />
      ) : (
        <PrepNotes insights={insights.data} empty={`Approved draft notes on ${opponent} appear here.`} />
      )}
    </Card>
  );
}

/** The newest patch's changes to champions in this draft's preparation. */
export function PatchCard({ draft }: Pick<StepProps, "draft">) {
  const context = useDraftContext(draft.id, draft.opponent_id);
  const { byId } = useChampionLookup();
  const prepared = new Set([...Object.values(draft.prep.pools).flat(), ...draft.prep.priority, ...draft.prep.bans]);
  const changed = [...prepared].flatMap((id) => {
    const direction = context.data?.champions[id]?.patch;
    return direction ? [{ id, direction }] : [];
  });
  return (
    <Card title={context.data?.patch ? `Changed in ${context.data.patch}` : "Patch changes"}>
      {context.isPending ? (
        <Skeleton className="h-16 rounded-inner" />
      ) : context.isError ? (
        <LoadError what="the patch changes" retry={context.refetch} />
      ) : !changed.length ? (
        <p className="text-sm text-muted-foreground">No champions in your pools, priority picks or target bans changed.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {changed.map(({ id, direction }) => (
            <li key={id} className="flex items-center gap-2.5 text-sm">
              <ChampionIcon id={id} size={32} />
              <span className="min-w-0 flex-1 truncate">{byId.get(id)?.name ?? id}</span>
              <Pill colors={DIRECTION_PILLS[direction]}>{DIRECTION_PILLS[direction].label}</Pill>
            </li>
          ))}
        </ul>
      )}
      <Link href={PATCHES_PATH} className="mt-4 block w-fit text-sm font-medium text-purple-strong underline-offset-4 hover:underline">
        See every change
      </Link>
    </Card>
  );
}
