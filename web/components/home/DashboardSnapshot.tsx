"use client";

import { Film, Lightbulb } from "lucide-react";
import Link from "next/link";
import { lazy, Suspense } from "react";

import { citationHref } from "@/components/shell/AskPanel";
import { HomeCard, SectionHeading } from "@/components/home/parts";
import { Skeleton } from "@/components/ui/skeleton";
import { useHomeStats, type Stat } from "@/lib/api";
import { changeBadge, formatNumber } from "@/lib/home";
import { APP_ROOT, PATCHES_PATH } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";

// Loaded apart from the page, so Home doesn't wait for its animation library
const MetricCard = lazy(() => import("@/components/arc/metric-card/metric-card").then((module) => ({ default: module.MetricCard })));

function StatCard({ label, stat, context }: { label: string; stat: Stat; context: string }) {
  return (
    <MetricCard label={label} value={stat.value} decimals={Number.isInteger(stat.value) ? 0 : 1} context={context} change={changeBadge(stat).text} />
  );
}

const SNAPSHOT_GRID = "grid grid-cols-1 gap-3 sm:grid-cols-3";

function SnapshotSkeleton() {
  return (
    <div className={SNAPSHOT_GRID}>
      {[0, 1, 2].map((n) => (
        <Skeleton key={n} className="h-36 rounded-[20px] sm:h-[162px]" />
      ))}
    </div>
  );
}

/** Three numbers for coaches, each with a change badge and what it is compared with. */
export function DashboardSnapshot() {
  const stats = useHomeStats();
  const snapshot = stats.data?.snapshot;
  return (
    <section aria-labelledby="snapshot" className="flex flex-col gap-3">
      <SectionHeading id="snapshot">Dashboard snapshot</SectionHeading>
      {!snapshot ? (
        <SnapshotSkeleton />
      ) : (
        <Suspense fallback={<SnapshotSkeleton />}>
          <div className={SNAPSHOT_GRID}>
            <StatCard label="VOD hours processed" stat={snapshot.vod_hours} context={`${formatNumber(snapshot.vod_hours.previous)} a week ago`} />
            <StatCard
              label="Insights captured this week"
              stat={snapshot.insights_this_week}
              context={`${formatNumber(snapshot.insights_this_week.previous)} the week before`}
            />
            <Link
              href={PATCHES_PATH}
              className="rounded-[20px] transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <StatCard
                label="Patch changes"
                stat={snapshot.patch_changes ?? { value: 0, previous: 0 }}
                context={snapshot.patch_changes ? `Champions changed in ${snapshot.patch_changes.label}` : "No patch notes yet"}
              />
            </Link>
          </div>
        </Suspense>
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
