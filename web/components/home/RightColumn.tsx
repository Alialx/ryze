"use client";

import { ArrowRight, CalendarDays, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useSyncExternalStore } from "react";

import { connectGoogleCalendar } from "@/components/home/UpNextCard";
import { HomeCard, Pill, SectionHeading } from "@/components/home/parts";
import { useAsk, useAskSuggestions } from "@/components/shell/AskPanel";
import { AskPill } from "@/components/shell/AskPill";
import { Skeleton } from "@/components/ui/skeleton";
import { localDate, useCalendar, useHomeStats } from "@/lib/api";
import { EVENT_TYPES, groupByDay, shortDate, startTime } from "@/lib/home";
import { APP_ROOT } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";

/** Key takeaways from the latest debrief. */
export function HighlightsCard() {
  const stats = useHomeStats();
  const { staffView } = useMemberRole();
  const highlights = stats.data?.highlights;

  return (
    <section aria-labelledby="highlights" className="flex flex-col gap-3">
      <SectionHeading
        id="highlights"
        aside={
          highlights && (
            <Pill colors={{ background: "--brain-light", text: "--purple-strong" }} className="tabular-nums">
              {shortDate(highlights.date)}
            </Pill>
          )
        }
      >
        Highlights
      </SectionHeading>
      {stats.isPending ? (
        <Skeleton className="h-52 rounded-card" />
      ) : !highlights ? (
        <HomeCard>
          <p className="text-sm text-muted-foreground">Record or upload a debrief to see highlights</p>
        </HomeCard>
      ) : (
        <HomeCard className="flex flex-col gap-3">
          <h3 className="text-lg">{highlights.title}</h3>
          <ul className="flex flex-col divide-y divide-separator">
            {highlights.takeaways.map((takeaway) => (
              <li key={takeaway} className="flex items-start gap-2.5 py-2.5 text-sm first:pt-0">
                <CircleCheck className="mt-px size-[18px] shrink-0 text-purple" strokeWidth={1.75} aria-hidden />
                {takeaway}
              </li>
            ))}
          </ul>
          {staffView && (
            <Link
              href={`${APP_ROOT}/insights?source=${highlights.source_id}`}
              className="flex w-fit items-center gap-1.5 text-sm font-medium text-purple-strong underline-offset-4 hover:underline"
            >
              View full recap
              <ArrowRight className="size-4" strokeWidth={1.75} aria-hidden />
            </Link>
          )}
        </HomeCard>
      )}
    </section>
  );
}

function useToday(): string | null {
  return useSyncExternalStore(
    () => () => {},
    () => localDate(),
    () => null,
  );
}

/** This week's events, today first. Each has a solid bar by type, and the type written beside the time. */
export function ScheduleCard() {
  const calendar = useCalendar();
  const today = useToday();
  const isCoach = useMemberRole().manage;

  return (
    <section aria-labelledby="schedule" className="flex flex-col gap-3">
      <SectionHeading id="schedule">Schedule</SectionHeading>
      {calendar.isPending || today === null ? (
        <Skeleton className="h-40 rounded-card" />
      ) : !calendar.data?.connected ? (
        <HomeCard className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-sm">
            <CalendarDays className="size-4 text-purple" strokeWidth={1.75} aria-hidden />
            {isCoach ? (
              <button type="button" className="font-medium text-purple-strong underline-offset-4 hover:underline" onClick={connectGoogleCalendar}>
                Connect Google Calendar
              </button>
            ) : (
              <span className="text-muted-foreground">Your coach hasn&apos;t added any events yet</span>
            )}
          </div>
          {isCoach && <p className="text-xs text-muted-foreground">Apple Calendar: coming soon</p>}
        </HomeCard>
      ) : calendar.data.events.length === 0 ? (
        <HomeCard>
          <p className="text-sm text-muted-foreground">Nothing scheduled this week</p>
        </HomeCard>
      ) : (
        <HomeCard className="flex flex-col gap-3">
          {groupByDay(calendar.data.events, today).map((group) => (
            <div key={group.label} className="flex flex-col gap-1.5">
              <h3 className="font-sans text-xs font-medium tracking-normal text-muted-foreground">{group.label}</h3>
              <ul className="flex flex-col gap-1.5">
                {group.events.map((event) => (
                  <li
                    key={event.id}
                    className="flex flex-col gap-0.5 border-l-[3px] py-0.5 pl-3"
                    style={{ borderLeftColor: `var(${EVENT_TYPES[event.type].bar})` }}
                  >
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {startTime(event.starts_at)} · {EVENT_TYPES[event.type].label}
                    </span>
                    <span className="truncate text-sm font-medium">{event.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </HomeCard>
      )}
    </section>
  );
}

/** Ask Ryze, kept at the bottom of the right column. Its results open upward. */
export function AskRyzeCard() {
  const { ask } = useAsk();
  const suggestions = useAskSuggestions();
  return (
    <section aria-label="Ask Ryze" className="flex flex-col gap-3 rounded-card border border-separator bg-card p-4 shadow-card">
      <div className="flex flex-wrap gap-2">
        {suggestions.map((question) => (
          <button
            key={question}
            type="button"
            onClick={() => ask(question)}
            className="rounded-full bg-brain-light px-3 py-1.5 text-left text-xs text-purple-strong transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none"
          >
            {question}
          </button>
        ))}
      </div>
      <AskPill placement="up" suggestions={false} borderClass="border-purple-soft" />
    </section>
  );
}
