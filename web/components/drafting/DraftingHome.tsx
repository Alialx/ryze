"use client";

import { ChevronRight, ListOrdered, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { LoadError } from "@/components/cards/InsightCard";
import { ResultPill } from "@/components/drafting/parts";
import { TeamComps } from "@/components/drafting/TeamComps";
import { SectionHeading } from "@/components/home/parts";
import { Card, Placeholder } from "@/components/Placeholder";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, localDate, useCreateDraft, useDrafts, useOpponents } from "@/lib/api";
import { groupSeries, TURN_COUNT, type DraftSummary } from "@/lib/drafting";
import { shortDate } from "@/lib/home";
import { APP_ROOT } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";

/** The team's usual comps, then every saved draft by series. */
export function DraftingHome() {
  const { manage } = useMemberRole();
  const drafts = useDrafts();
  const create = useCreateDraft();
  const router = useRouter();
  const opponents = useOpponents().data ?? [];

  const start = () =>
    create.mutate(undefined, {
      onSuccess: (draft) => router.push(`${APP_ROOT}/drafting/${draft.id}`),
      onError: (error) => toast.error(error instanceof ApiError && error.detail ? error.detail : "Ryze couldn't start a draft. Try again."),
    });

  return (
    <div className="flex flex-col gap-8 lg:gap-10">
      <TeamComps />
      <section aria-labelledby="drafts" className="flex flex-col gap-4">
        <SectionHeading
          id="drafts"
          aside={
            manage && (
              <Button size="lg" className="px-4" onClick={start} disabled={create.isPending}>
                <Plus strokeWidth={1.75} aria-hidden />
                New draft
              </Button>
            )
          }
        >
          Drafts
        </SectionHeading>
        {drafts.isPending ? (
          <Skeleton className="h-40 rounded-card" />
        ) : drafts.isError ? (
          <Card>
            <LoadError what="the drafts" retry={drafts.refetch} />
          </Card>
        ) : !drafts.data.length ? (
          <Card>
            <Placeholder icon={ListOrdered} label="No drafts yet" description={manage ? "Start one to plan picks and bans for your next game" : "Drafts your coaches plan appear here"} />
          </Card>
        ) : (
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-6 xl:grid-cols-3">
            {groupSeries(drafts.data).map((games) => (
              <li key={games[0].series_id}>
                <Series games={games} opponent={opponents.find((o) => o.id === games[0].opponent_id)?.name} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Series({ games, opponent }: { games: DraftSummary[]; opponent: string | undefined }) {
  const [first] = games;
  const detail = [shortDate(localDate(new Date(first.created_at))), first.fearless && "Fearless", first.created_by_name];
  return (
    <Card className="flex h-full flex-col gap-3">
      <div>
        <h3 className="text-lg break-words">{opponent ? `vs ${opponent}` : "No opponent yet"}</h3>
        <p className="text-xs text-muted-foreground">{detail.filter(Boolean).join(" · ")}</p>
      </div>
      <ul className="flex flex-col divide-y divide-separator">
        {games.map((game) => (
          <li key={game.id}>
            <Link
              href={`${APP_ROOT}/drafting/${game.id}`}
              className="-mx-2 flex items-center gap-3 rounded-[12px] px-2 py-2.5 text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="font-medium">Game {game.game}</span>
              <span className="flex-1 text-muted-foreground">{progress(game)}</span>
              <ResultPill result={game.result} />
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function progress({ turns }: DraftSummary): string {
  if (!turns.length) return "Preparing";
  return turns.length === TURN_COUNT ? "Drafted" : `Turn ${turns.length + 1} of ${TURN_COUNT}`;
}
