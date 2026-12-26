"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import { Avatar } from "@/components/ui/avatar";
import { queryKeys, useMe, useMembers, type TeamMember } from "@/lib/api";
import type { CanvasPerson } from "@/lib/drawing";
import { cn } from "@/lib/utils";

export interface Person {
  name: string;
  avatar: string | null;
}

/**
 * Finds a member's current name and picture. Someone who has left the team keeps the name
 * saved with their shape, with initials for a picture.
 */
export function usePeople(): (userId: string | null, savedName: string) => Person {
  const members = useMembers(useMe().data?.team.id).data;
  return (userId, savedName) => {
    const member = userId ? members?.find((m) => m.user_id === userId) : undefined;
    return { name: member?.display_name ?? savedName, avatar: member?.avatar_url ?? null };
  };
}

/** Loads the members again when someone who joined since then draws, so their picture shows. */
export function useNoticeNewcomer(): (userId: string) => void {
  const queryClient = useQueryClient();
  return useCallback(
    (userId) => {
      const members = queryClient.getQueriesData<TeamMember[]>({ queryKey: queryKeys.allMembers });
      if (members.some(([, list]) => list && !list.some((m) => m.user_id === userId))) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.allMembers });
      }
    },
    [queryClient],
  );
}

/** Whose drawing it is: a small picture and name. */
export function NameTag({ person, className }: { person: Person; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-44 items-center gap-1.5 rounded-full border border-purple-soft bg-white py-0.5 pr-2.5 pl-0.5 text-xs font-medium whitespace-nowrap text-purple-strong",
        className,
      )}
    >
      <Avatar src={person.avatar} name={person.name} className="size-5 text-[9px]" />
      <span className="truncate">{person.name}</span>
    </span>
  );
}

/** The pictures of everyone who drew on something, up to four. */
export function PeopleStack({ people }: { people: CanvasPerson[] }) {
  const find = usePeople();
  if (people.length === 0) return null;
  const known = people.map((p) => find(p.user_id, p.name));
  return (
    <span className="flex shrink-0 items-center" title={known.map((p) => p.name).join(", ")}>
      <span className="sr-only">Drawn by {known.map((p) => p.name).join(", ")}</span>
      {known.slice(0, 4).map((person, n) => (
        <span key={n} aria-hidden className={cn("rounded-full ring-2 ring-card", n > 0 && "-ml-2")}>
          <Avatar src={person.avatar} name={person.name} className="size-6 text-[10px]" />
        </span>
      ))}
      {known.length > 4 && (
        <span aria-hidden className="ml-1 text-xs text-muted-foreground">
          +{known.length - 4}
        </span>
      )}
    </span>
  );
}
