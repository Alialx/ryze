"use client";

import { FileText, Pencil, Play, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { InsightDialog } from "@/components/cards/InsightDialog";
import { Pill } from "@/components/home/parts";
import { Placeholder } from "@/components/Placeholder";
import { formatClock, useAsk } from "@/components/shell/AskPanel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useOpponents, usePlayers, type Insight, type InsightCard as InsightWithFile } from "@/lib/api";
import { citationHref } from "@/lib/ask-citations";
import { PHASE_LABELS, prepNotes, suggestQuestion, TOPIC_LABELS } from "@/lib/insights";
import { useMemberRole } from "@/lib/session";
import { cn } from "@/lib/utils";

const TAG = { background: "--purple-tint", text: "--purple-strong" };
const LINK_CLASS =
  "flex min-w-0 items-center gap-1.5 rounded-full text-xs text-purple-strong underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none";

/** The card people read. Coaches edit and approve it, or ask Ryze what to do about it. AI text stays muted until approved. */
export function InsightCard({ insight }: { insight: Insight & Partial<InsightWithFile> }) {
  const { manage } = useMemberRole();
  const players = usePlayers().data;
  const opponents = useOpponents().data;
  const { ask, pending } = useAsk();
  const [editing, setEditing] = useState(false);
  const suggested = insight.status === "suggested";
  const opponent = opponents?.find((o) => o.id === insight.opponent_id);
  const tags = [
    ...insight.player_ids.flatMap((id) => players?.find((p) => p.id === id)?.ign ?? []),
    ...(opponent ? [opponent.name] : []),
    ...(insight.topic ? [TOPIC_LABELS[insight.topic]] : []),
    ...(insight.phase ? [PHASE_LABELS[insight.phase]] : []),
  ];

  return (
    <article className="flex flex-col gap-3 rounded-inner border border-separator bg-card p-4">
      <div className={cn("flex flex-col gap-1", suggested && "text-muted-foreground")}>
        {insight.summary && <h3 className="font-sans text-sm font-medium tracking-normal">{insight.summary}</h3>}
        <p className="text-sm break-words">{insight.text}</p>
      </div>
      <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
        {suggested && (
          <li>
            <Pill colors={{ background: "--brain-light", text: "--purple-strong" }}>Suggested</Pill>
          </li>
        )}
        {insight.visibility === "staff_only" && (
          <li>
            <Pill colors={{ background: "--blue-tint", text: "--purple-strong" }}>Staff only</Pill>
          </li>
        )}
        {tags.map((tag, index) => (
          <li key={`${tag}-${index}`}>
            <Pill colors={TAG}>{tag}</Pill>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <SourceLink insight={insight} />
        {manage && (
          <div className="ml-auto flex gap-2">
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="size-3.5" strokeWidth={1.75} aria-hidden />
              Edit
            </Button>
            <Button onClick={() => ask(suggestQuestion(insight), insight.id)} disabled={pending} title="Ask Ryze what to do about this">
              <Sparkles className="size-4" strokeWidth={1.75} aria-hidden />
              Suggest
            </Button>
          </div>
        )}
      </div>
      {manage && <InsightDialog insight={insight} open={editing} onOpenChange={setEditing} />}
    </article>
  );
}

function SourceLink({ insight }: { insight: Insight & Partial<InsightWithFile> }) {
  const { source_kind: kind, source_name: name, vod_seconds: seconds } = insight;
  if (!kind || !name) return null;
  const Icon = kind === "vod" ? Play : FileText;
  return (
    <Link href={citationHref({ source_id: insight.source_id, source_kind: kind, vod_seconds: seconds })} className={LINK_CLASS}>
      <Icon className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
      <span className="truncate">{name}</span>
      {seconds != null && <span className="shrink-0 font-mono">{formatClock(seconds)}</span>}
    </Link>
  );
}

/** A list of cards with its loading, error and empty states. */
export function InsightList({
  query,
  empty,
}: {
  query: { data?: (Insight & Partial<InsightWithFile>)[]; isPending: boolean; isError: boolean; refetch: () => unknown };
  empty: { label: string; description?: string };
}) {
  if (query.isPending) {
    return (
      <div role="status" className="flex flex-col gap-3">
        <span className="sr-only">Loading insights</span>
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="h-32 rounded-inner" />
        ))}
      </div>
    );
  }
  if (query.isError) return <LoadError what="the insights" retry={query.refetch} />;
  if (!query.data?.length) return <Placeholder {...empty} />;
  return (
    <ul className="flex flex-col gap-3">
      {query.data.map((insight) => (
        <li key={insight.id}>
          <InsightCard insight={insight} />
        </li>
      ))}
    </ul>
  );
}

export function LoadError({ what, retry }: { what: string; retry: () => unknown }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
      <p>Ryze couldn&apos;t load {what}</p>
      <Button variant="outline" onClick={() => void retry()}>
        Try again
      </Button>
    </div>
  );
}

/** Approved notes grouped by topic, for the 1:1 prep view and the prep brief. */
export function PrepNotes({ insights, empty }: { insights: InsightWithFile[]; empty: string }) {
  const groups = prepNotes(insights);
  if (!groups.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="flex flex-col gap-4">
      {groups.map(({ label, total, notes }) => (
        <section key={label} className="flex flex-col gap-1">
          <h4 className="font-sans text-sm font-medium tracking-normal">
            {label} <span className="font-normal text-muted-foreground tabular-nums">{total}</span>
          </h4>
          <ul className="flex flex-col">
            {notes.map((note) => (
              <li key={note.id}>
                <Link
                  href={citationHref(note)}
                  className="-mx-2 flex items-start justify-between gap-3 rounded-[12px] px-2 py-1.5 text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="min-w-0 break-words">{note.summary ?? note.text}</span>
                  {note.vod_seconds != null && (
                    <span className="shrink-0 font-mono text-xs leading-5 text-muted-foreground">{formatClock(note.vod_seconds)}</span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
