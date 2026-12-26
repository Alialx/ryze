"use client";

import { Clock, Mic, NotebookText, Square, Users, Video } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { AddEventDialog } from "@/components/home/AddEventDialog";
import { MeetingBriefPanel } from "@/components/home/MeetingBriefPanel";
import { AvatarStack } from "@/components/home/parts";
import { formatDuration, useRecorder } from "@/components/home/useRecorder";
import { AsciiBrain } from "@/components/landing/AsciiBrain";
import { Skeleton } from "@/components/ui/skeleton";
import { useCalendar, type CalendarEvent } from "@/lib/api";
import { EVENT_TYPES, timeRange } from "@/lib/home";
import { useMemberRole } from "@/lib/session";
import { cn } from "@/lib/utils";

// Buttons on the dark card: white only on --purple-strong, and --purple-strong on white.
const OUTLINE_BUTTON =
  "inline-flex h-10 items-center gap-2 rounded-full border border-white bg-purple-strong px-4 text-sm font-medium text-white transition-colors hover:bg-purple focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-purple-strong focus-visible:outline-none";
const WHITE_BUTTON =
  "inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-sm font-medium text-purple-strong transition-colors hover:bg-brain-light focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-purple-strong focus-visible:outline-none";

export function connectGoogleCalendar() {
  toast("Google Calendar sync is coming in a later step", { description: "Add events by hand until then." });
}

/** The main focus of Home: the next event of any type, on a solid dark purple card. */
export function UpNextCard() {
  const calendar = useCalendar();
  const isCoach = useMemberRole().manage;
  const [briefFor, setBriefFor] = useState<CalendarEvent | null>(null);
  const [adding, setAdding] = useState(false);
  const event = calendar.data?.up_next ?? null;

  if (calendar.isPending) return <Skeleton className="h-60 rounded-card" />;

  return (
    <section
      aria-labelledby="up-next-title"
      className="relative isolate overflow-hidden rounded-card bg-purple-strong p-6 text-white"
    >
      <AsciiBrain variant="wave" className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-[40%] sm:block" />

      {event ? (
        <EventDetails event={event} onBrief={() => setBriefFor(event)} />
      ) : (
        <div className="flex min-h-40 flex-col justify-between gap-6">
          <div className="flex flex-col gap-1">
            <p className="text-sm text-brain-light">Up next</p>
            <h2 id="up-next-title" className="text-3xl">
              Nothing scheduled
            </h2>
          </div>
          {isCoach && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={WHITE_BUTTON} onClick={() => setAdding(true)}>
                Add event
              </button>
              <button type="button" className={OUTLINE_BUTTON} onClick={connectGoogleCalendar}>
                Connect Google Calendar
              </button>
            </div>
          )}
        </div>
      )}

      <MeetingBriefPanel event={briefFor} onClose={() => setBriefFor(null)} />
      {isCoach && <AddEventDialog open={adding} onOpenChange={setAdding} />}
    </section>
  );
}

function EventDetails({ event, onBrief }: { event: CalendarEvent; onBrief: () => void }) {
  const recorder = useRecorder(event.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "recording");
  const [now] = useState(() => Date.now());
  const live = new Date(event.starts_at).getTime() <= now && now < new Date(event.ends_at).getTime();
  const count = event.participants.length;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <p className="text-sm text-brain-light">
          {live ? "Happening now" : "Up next"} · {EVENT_TYPES[event.type].label}
        </p>
        <h2 id="up-next-title" className="max-w-[16ch] text-4xl leading-tight sm:text-5xl">
          {event.title}
        </h2>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <span className="flex items-center gap-1.5">
            <Clock className="size-4" strokeWidth={1.75} aria-hidden />
            {timeRange(event.starts_at, event.ends_at)}
          </span>
          {count > 0 && (
            <span className="flex items-center gap-1.5">
              <Users className="size-4" strokeWidth={1.75} aria-hidden />
              {count} {count === 1 ? "participant" : "participants"}
            </span>
          )}
          {event.opponent && <span>vs {event.opponent.name}</span>}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4">
        {count > 0 ? <AvatarStack players={event.participants} ringClass="ring-white" /> : <span />}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={OUTLINE_BUTTON} onClick={onBrief}>
            <NotebookText className="size-4" strokeWidth={1.75} aria-hidden />
            Meeting brief
          </button>
          {event.meeting_url ? (
            <a href={event.meeting_url} target="_blank" rel="noopener noreferrer" className={WHITE_BUTTON}>
              <Video className="size-4" strokeWidth={1.75} aria-hidden />
              Join now
            </a>
          ) : (
            <button
              type="button"
              className={cn(WHITE_BUTTON, "tabular-nums")}
              aria-pressed={recorder.recording}
              onClick={recorder.toggle}
            >
              {recorder.recording ? (
                <>
                  <Square className="size-3.5 fill-current" strokeWidth={1.75} aria-hidden />
                  Stop recording {formatDuration(recorder.seconds)}
                </>
              ) : (
                <>
                  <Mic className="size-4" strokeWidth={1.75} aria-hidden />
                  Record now
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
