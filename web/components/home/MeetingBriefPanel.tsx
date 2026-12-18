"use client";

import { FileText, NotebookText, Play } from "lucide-react";
import Link from "next/link";

import { citationHref, formatClock, SLIDE_OVER_CLASS } from "@/components/shell/AskPanel";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useEventBrief, type CalendarEvent } from "@/lib/api";
import { EVENT_TYPES, timeRange } from "@/lib/home";

/** A prep brief for an event, built from the team's notes about its opponent or players. */
export function MeetingBriefPanel({ event, onClose }: { event: CalendarEvent | null; onClose: () => void }) {
  const brief = useEventBrief(event?.id ?? null);

  return (
    <Dialog open={event !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={SLIDE_OVER_CLASS}>
        {event && (
          <>
            <div className="flex flex-col gap-1 pr-8">
              <p className="flex items-center gap-1.5 text-sm text-purple">
                <NotebookText className="size-4" strokeWidth={1.75} aria-hidden />
                Meeting brief
              </p>
              <DialogTitle className="text-2xl font-normal">{event.title}</DialogTitle>
              <p className="text-sm text-muted-foreground">
                {EVENT_TYPES[event.type].label} · {timeRange(event.starts_at, event.ends_at)}
              </p>
            </div>

            {brief.isPending && (
              <div role="status" className="flex flex-col gap-2">
                <span className="sr-only">Loading the brief</span>
                <Skeleton className="h-4 w-full rounded-full" />
                <Skeleton className="h-4 w-11/12 rounded-full" />
                <Skeleton className="h-4 w-2/3 rounded-full" />
              </div>
            )}
            {brief.isError && (
              <DialogDescription role="alert" className="text-purple-strong">
                Ryze couldn&apos;t load this brief. Try again in a moment.
              </DialogDescription>
            )}
            {brief.data && (
              <div className="flex flex-col gap-3">
                <DialogDescription className="text-sm font-medium text-text">{brief.data.about}</DialogDescription>
                {brief.data.insights.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No notes yet. Upload a debrief or a VOD to build one.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-separator">
                    {brief.data.insights.map((insight) => (
                      <li key={insight.id}>
                        <Link
                          href={citationHref(insight)}
                          onClick={onClose}
                          className="-mx-2 flex gap-3 rounded-[12px] px-2 py-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          {insight.source_kind === "vod" ? (
                            <Play className="mt-0.5 size-4 shrink-0 text-purple" strokeWidth={2} aria-hidden />
                          ) : (
                            <FileText className="mt-0.5 size-4 shrink-0 text-purple" strokeWidth={1.75} aria-hidden />
                          )}
                          <span className="flex min-w-0 flex-col gap-0.5">
                            <span className="text-sm font-medium">{insight.summary}</span>
                            <span className="text-sm text-muted-foreground">{insight.text}</span>
                          </span>
                          {insight.vod_seconds != null && (
                            <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
                              {formatClock(insight.vod_seconds)}
                            </span>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
