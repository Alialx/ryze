"use client";

import { useSyncExternalStore } from "react";

import { useMe } from "@/lib/api";
import { useActiveRole } from "@/lib/session";

function timeOfDay(hour: number | null): string {
  if (hour === null) return "Hello";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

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

/** "Good evening, Coach", or the player's name in the player role. Uses the viewer's clock. */
export function HomeGreeting() {
  const role = useActiveRole();
  const me = useMe();
  const hour = useHour();
  const player = me.data?.roles.find((r) => r.role === "player")?.player;
  const name = role === "player" ? (player?.ign ?? "there") : "Coach";
  return (
    <>
      {timeOfDay(hour)}, {name}
    </>
  );
}
