"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { InsightList } from "@/components/cards/InsightCard";
import { Card } from "@/components/Placeholder";
import { useInsights } from "@/lib/api";
import { APP_ROOT } from "@/lib/nav";

const LIMIT = 200;

/** Suggested cards waiting for a coach, from every file or the one in ?source=. */
export function ReviewQueue() {
  const source = useSearchParams().get("source");
  const queue = useInsights({ status: "suggested", source_id: source ?? undefined, limit: LIMIT });
  const count = queue.data?.length ?? 0;
  return (
    <Card
      title={
        <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <span className="flex items-baseline gap-3">
            Review queue
            {count > 0 && <span className="text-muted-foreground tabular-nums">{count === LIMIT ? `${LIMIT}+` : count}</span>}
          </span>
          {source && (
            <Link href={`${APP_ROOT}/insights`} className="font-sans text-sm font-medium tracking-normal text-purple-strong underline-offset-4 hover:underline">
              Show every file
            </Link>
          )}
        </span>
      }
    >
      <InsightList
        query={queue}
        empty={{
          label: "Nothing to review",
          description: source ? "Every card from this file has been reviewed" : "New AI cards appear here after a file is processed",
        }}
      />
    </Card>
  );
}
