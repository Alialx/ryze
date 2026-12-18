"use client";

import { useSyncExternalStore } from "react";

import { useHomeStats, useMe } from "@/lib/api";
import { summaryLine, timeOfDay } from "@/lib/home";
import { useActiveRole } from "@/lib/session";

/**
 * The viewer's hour, read only in the browser. The prerendered page can't know the
 * viewer's clock, so it says "Hello" and the browser fills in the time of day.
 */
function useHour(): number | null {
  return useSyncExternalStore(
    () => () => {},
    () => new Date().getHours(),
    () => null,
  );
}

/** "Good morning, Coach" (or the player's name), and a line of real counts. */
export function HomeGreeting() {
  const role = useActiveRole();
  const me = useMe();
  const stats = useHomeStats();
  const hour = useHour();
  const player = me.data?.roles.find((r) => r.role === "player")?.player;
  const name = role === "player" ? (player?.ign ?? "there") : "Coach";
  const summary = stats.data ? summaryLine(stats.data.counts) : "";

  return (
    <div className="flex min-h-8 flex-col gap-1">
      <h1 className="text-3xl leading-8 sm:text-4xl sm:leading-10">
        {timeOfDay(hour)}, {name}
      </h1>
      <p className="min-h-6 text-purple">{stats.data ? summary || "Nothing due. You're all caught up" : null}</p>
    </div>
  );
}
