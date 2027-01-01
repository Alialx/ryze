"use client";

import { ArrowRight, ChevronRight } from "lucide-react";
import Link from "next/link";

import { LoadError } from "@/components/cards/InsightCard";
import { Card } from "@/components/Placeholder";
import { RoleIcon } from "@/components/RoleIcon";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlayers, useTasks } from "@/lib/api";
import { ALL_TASKS_HASH, playerTasksHash, taskProgress } from "@/lib/insights";
import { APP_ROOT } from "@/lib/nav";

const LIMIT = 200;

/** Open, overdue and done action items per player. Each row opens that player's tasks on Home. */
export function ActionItemProgress() {
  const players = usePlayers();
  const tasks = useTasks({ view: "all", limit: LIMIT });
  const progress = taskProgress(tasks.data?.items ?? []);
  const failed = players.isError ? players : tasks.isError ? tasks : null;

  return (
    <Card title="Action item progress">
      {failed ? (
        <LoadError what="the action items" retry={failed.refetch} />
      ) : !players.data || !tasks.data ? (
        <div role="status" className="flex flex-col gap-2">
          <span className="sr-only">Loading action items</span>
          <Skeleton className="h-40 rounded-inner" />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col divide-y divide-separator">
            {players.data.map((player) => {
              const { open, overdue, done } = progress.get(player.id) ?? { open: 0, overdue: 0, done: 0 };
              return (
                <li key={player.id}>
                  <Link
                    href={`${APP_ROOT}${playerTasksHash(player.id)}`}
                    className="-mx-2 flex items-center gap-3 rounded-[12px] px-2 py-2.5 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <RoleIcon role={player.role} className="size-5 shrink-0" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">{player.ign}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {open} open{overdue > 0 && <span className="text-danger-text"> · {overdue} overdue</span>} · {done} done
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
          {tasks.data.total > LIMIT && <p className="text-xs text-muted-foreground">Counts cover the first {LIMIT} action items.</p>}
          <Link
            href={`${APP_ROOT}${ALL_TASKS_HASH}`}
            className="flex w-fit items-center gap-1.5 text-sm font-medium text-purple-strong underline-offset-4 hover:underline"
          >
            View all action items
            <ArrowRight className="size-4" strokeWidth={1.75} aria-hidden />
          </Link>
        </div>
      )}
    </Card>
  );
}
