"use client";

import { useState } from "react";

import { InsightList, LoadError, PrepNotes } from "@/components/cards/InsightCard";
import { Filter } from "@/components/media/FileList";
import { Card } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";
import { localDate, useCalendar, useInsights, useOpponent } from "@/lib/api";
import { dayLabel, startTime } from "@/lib/home";
import { TOPIC_OPTIONS } from "@/lib/insights";

/** Everything saved about one opponent, and what to read before playing them. */
export function OpponentView({ id }: { id: string }) {
  const [topic, setTopic] = useState("");
  const opponent = useOpponent(id);
  const insights = useInsights({ opponent_id: id, limit: 200 });
  const shown = topic ? insights.data?.filter((insight) => insight.topic === topic) : insights.data;
  const next = useCalendar().data?.events.find((event) => event.opponent?.id === id && new Date(event.ends_at) > new Date());

  if (opponent.isSuccess && !opponent.data) return null; // the title says the opponent wasn't found
  return (
    <div className="grid grid-cols-1 gap-4 lg:gap-6 xl:grid-cols-[1fr_360px]">
      <Card title="Saved insights" className="self-start">
        <div className="mb-4 max-w-56">
          <Filter label="Topic" value={topic} options={TOPIC_OPTIONS} onChange={setTopic} />
        </div>
        <InsightList
          query={{ ...insights, data: shown }}
          empty={topic ? { label: "No insights on this topic" } : { label: "No insights yet", description: "Notes and VOD moments about this opponent appear here" }}
        />
      </Card>
      <Card title="Prep brief" className="self-start">
        {next && (
          <p className="mb-4 text-sm text-muted-foreground">
            Next up: {next.title}, {dayLabel(next.starts_at, localDate())}, {startTime(next.starts_at)}
          </p>
        )}
        {insights.isPending ? (
          <Skeleton className="h-32 rounded-inner" />
        ) : insights.isError ? (
          <LoadError what="the notes" retry={insights.refetch} />
        ) : (
          <PrepNotes insights={insights.data} empty="Approved notes about this opponent appear here by topic." />
        )}
      </Card>
    </div>
  );
}
