"use client";

import { LoadError } from "@/components/cards/InsightCard";
import { Card } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";
import { useInsights } from "@/lib/api";
import { topicCounts } from "@/lib/insights";

/** The topics the newest insights are about, the most common first. */
export function RecurringTopics() {
  const insights = useInsights({ limit: 200 });
  const topics = topicCounts(insights.data ?? []);
  return (
    <Card title="Recurring topics">
      {insights.isPending ? (
        <Skeleton className="h-24 rounded-inner" />
      ) : insights.isError ? (
        <LoadError what="the topics" retry={insights.refetch} />
      ) : !topics.length ? (
        <p className="text-sm text-muted-foreground">No topics came up yet</p>
      ) : (
        <ul className="flex flex-col divide-y divide-separator">
          {topics.map(({ label, count }) => (
            <li key={label} className="flex items-center justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
              <span className="font-medium">{label}</span>
              <span className="text-muted-foreground tabular-nums">
                {count} {count === 1 ? "insight" : "insights"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
