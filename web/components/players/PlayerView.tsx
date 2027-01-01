"use client";

import { useState } from "react";

import { InsightList, LoadError, PrepNotes } from "@/components/cards/InsightCard";
import { Pill } from "@/components/home/parts";
import { Filter } from "@/components/media/FileList";
import { Card } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";
import { localDate, useCalendar, useInsights, useMe, usePlayer, useTasks } from "@/lib/api";
import { dayLabel, dueDate, startTime, taskStatusPill } from "@/lib/home";
import { TOPIC_OPTIONS } from "@/lib/insights";
import { useMemberRole } from "@/lib/session";

/** Everything noted about one player, their action items and what to cover in the next 1:1. */
export function PlayerView({ id }: { id: string }) {
  const [topic, setTopic] = useState("");
  const player = usePlayer(id);
  const me = useMe().data;
  const { staffView } = useMemberRole();
  const insights = useInsights({ player_id: id, limit: 200 });
  const shown = topic ? insights.data?.filter((insight) => insight.topic === topic) : insights.data;
  // Players see only their own action items, so a teammate's page leaves those cards out
  const prep = staffView || me?.player?.id === id;

  if (player.isSuccess && !player.data) return null; // the title says the player wasn't found
  return (
    <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-[1fr_360px]">
      <Card title="Insights" className="self-start">
        <div className="mb-4 max-w-56">
          <Filter label="Topic" value={topic} options={TOPIC_OPTIONS} onChange={setTopic} />
        </div>
        <InsightList
          query={{ ...insights, data: shown }}
          empty={topic ? { label: "No insights on this topic" } : { label: "No insights yet", description: "Notes tagged to this player appear here" }}
        />
      </Card>
      {prep && (
        <div className="flex flex-col gap-4 lg:gap-6">
          <ActionItems playerId={id} />
          <Card title="1:1 prep">
            <NextOneOnOne playerId={id} />
            {insights.isPending ? (
              <Skeleton className="h-32 rounded-inner" />
            ) : insights.isError ? (
              <LoadError what="the notes" retry={insights.refetch} />
            ) : (
              <PrepNotes insights={insights.data} empty="Approved notes about this player appear here by topic." />
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

function NextOneOnOne({ playerId }: { playerId: string }) {
  const next = useCalendar().data?.events.find(
    (event) => event.type === "one_on_one" && event.participants.some((p) => p.id === playerId) && new Date(event.ends_at) > new Date(),
  );
  if (!next) return null;
  return (
    <p className="mb-4 text-sm text-muted-foreground">
      Next 1:1: {dayLabel(next.starts_at, localDate())}, {startTime(next.starts_at)}
    </p>
  );
}

function ActionItems({ playerId }: { playerId: string }) {
  const tasks = useTasks({ view: "all", player_id: playerId, limit: 20 });
  return (
    <Card title="Action items">
      {tasks.isPending ? (
        <Skeleton className="h-24 rounded-inner" />
      ) : tasks.isError ? (
        <LoadError what="the action items" retry={tasks.refetch} />
      ) : !tasks.data.items.length ? (
        <p className="text-sm text-muted-foreground">No action items yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-separator">
          {tasks.data.items.map((task) => {
            const { label, ...colors } = taskStatusPill(task);
            return (
              <li key={task.id} className="flex items-start justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
                <span className="flex min-w-0 flex-col">
                  <span className={task.status === "suggested" ? "break-words text-muted-foreground" : "break-words"}>{task.text}</span>
                  {task.due_date && <span className="text-xs text-muted-foreground">Due {dueDate(task.due_date)}</span>}
                </span>
                <Pill colors={colors} className="shrink-0">
                  {label}
                </Pill>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
