"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useOpponent, usePlayer } from "@/lib/api";

export function PlayerTitle({ id }: { id: string }) {
  const { data, isLoading } = usePlayer(id);
  if (isLoading) return <Skeleton className="h-9 w-48 rounded-full" />;
  return <>{data?.ign ?? "Player not found"}</>;
}

export function OpponentTitle({ id }: { id: string }) {
  const { data, isLoading } = useOpponent(id);
  if (isLoading) return <Skeleton className="h-9 w-48 rounded-full" />;
  return <>{data?.name ?? "Opponent not found"}</>;
}
