"use client";

import { Film, Lightbulb } from "lucide-react";
import Link from "next/link";

import { citationHref } from "@/components/shell/AskPanel";
import { HomeCard, Pill, SectionHeading } from "@/components/home/parts";
import { Skeleton } from "@/components/ui/skeleton";
import { useHomeStats, type Stat } from "@/lib/api";
import { changeBadge, formatNumber } from "@/lib/home";
import { APP_ROOT } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";

function StatTile({ label, stat, border, detail }: { label: string; stat: Stat; border: string; detail?: string }) {
  const badge = changeBadge(stat);
  return (
    <div
      className="flex flex-col gap-1 rounded-[20px] border-purple-soft bg-card p-4 shadow-card"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-heading text-4xl font-normal tabular-nums">{formatNumber(stat.value)}</p>
        <Pill
          colors={
            badge.negative
              ? { background: "--danger-tint", text: "--danger-text" }
              : { background: "--brain-light", text: "--purple-strong" }
          }
        >
          <span className="sr-only">Change: </span>
          {badge.text}
        </Pill>
      </div>
      <p className="text-sm">{label}</p>
      {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
    </div>
  );
}

/** Three numbers for coaches, each with a change badge against last week. */
export function DashboardSnapshot() {
  const stats = useHomeStats();
  const snapshot = stats.data?.snapshot;
  return (
    <section aria-labelledby="snapshot" className="flex flex-col gap-3">
      <SectionHeading id="snapshot">Dashboard snapshot</SectionHeading>
      {!snapshot ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} className="h-[116px] rounded-[20px]" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatTile label="VOD hours processed" stat={snapshot.vod_hours} border="--purple" />
          <StatTile label="Insights captured this week" stat={snapshot.insights_this_week} border="--blue" />
          <StatTile
            label="Patch changes"
            stat={snapshot.patch_changes}
            border="--purple-soft"
          />
        </div>
      )}
    </section>
  );
}

/** For players, in place of the snapshot: new insights and clips tagged to them. */
export function ForYou() {
  const stats = useHomeStats();
  const items = stats.data?.for_you;
  return (
    <section aria-labelledby="for-you" className="flex flex-col gap-3">
      <SectionHeading id="for-you">For you</SectionHeading>
      {!items ? (
        <Skeleton className="h-32 rounded-card" />
      ) : items.length === 0 ? (
        <HomeCard>
          <p className="text-sm text-muted-foreground">
            Nothing tagged to you yet. <Link href={`${APP_ROOT}/library`} className="text-purple underline-offset-4 hover:underline">Browse the library</Link>
          </p>
        </HomeCard>
      ) : (
        <HomeCard className="p-2">
          <ul className="flex flex-col divide-y divide-separator">
            {items.map((item) => {
              const clip = item.source_kind === "vod" && item.vod_seconds != null;
              const Icon = clip ? Film : Lightbulb;
              const row = (
                <>
                  <Icon className="size-4 shrink-0 text-purple" strokeWidth={1.75} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-sm" title={item.text}>
                    {item.summary}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{clip ? "Clip" : "Insight"}</span>
                </>
              );
              // Clips open the VOD at their moment; other insights have no page of their own yet.
              return (
                <li key={item.id}>
                  {clip ? (
                    <Link
                      href={citationHref(item)}
                      className="flex items-center gap-3 rounded-[16px] px-3 py-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      {row}
                    </Link>
                  ) : (
                    <div className="flex items-center gap-3 px-3 py-3">{row}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </HomeCard>
      )}
    </section>
  );
}

/** Staff see the dashboard snapshot; players see what's new for them. */
export function SnapshotForRole() {
  const { role, staffView } = useMemberRole();
  if (role === null) return null;
  return staffView ? <DashboardSnapshot /> : <ForYou />;
}
