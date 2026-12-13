"use client";

import { RoleIcon, ROLE_LABELS } from "@/components/RoleIcon";
import { Skeleton } from "@/components/ui/skeleton";
import { useOpponent, usePlayer } from "@/lib/api";

export function PlayerTitle({ id }: { id: string }) {
  const { data, isLoading } = usePlayer(id);
  if (isLoading) return <Skeleton className="h-9 w-48 rounded-full" />;
  if (!data) return <>Player not found</>;
  return (
    <span className="flex items-center gap-3">
      <RoleIcon role={data.role} className="size-9" title={ROLE_LABELS[data.role]} />
      {data.ign}
    </span>
  );
}

export function OpponentTitle({ id }: { id: string }) {
  const { data, isLoading } = useOpponent(id);
  if (isLoading) return <Skeleton className="h-9 w-48 rounded-full" />;
  return <>{data?.name ?? "Opponent not found"}</>;
}
