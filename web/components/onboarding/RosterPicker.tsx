"use client";

import { useId } from "react";

import { RoleIcon, ROLE_LABELS as LANE_LABELS } from "@/components/RoleIcon";
import type { InvitePreview } from "@/lib/api";
import { cn } from "@/lib/utils";

type RosterEntry = NonNullable<InvitePreview["players"]>[number];

/**
 * A player's own roster entry, as a radio group. Entries someone has already joined as
 * are shown but can't be chosen.
 */
export function RosterPicker({
  players,
  value,
  onChange,
}: {
  players: RosterEntry[];
  value: string | null;
  onChange: (playerId: string) => void;
}) {
  const name = useId();
  const free = players.filter((p) => !p.taken).length;

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">Your roster entry</legend>
      {free === 0 && (
        <p className="text-sm text-muted-foreground">Everyone on the roster has joined. Ask your head coach to check the roster.</p>
      )}
      <div className="flex flex-col gap-2">
        {players.map((player) => {
          const checked = value === player.id;
          return (
            <label
              key={player.id}
              className={cn(
                "flex min-h-12 items-center gap-3 rounded-[14px] border border-separator px-3 transition-colors duration-200 has-focus-visible:ring-2 has-focus-visible:ring-ring",
                checked && "border-purple bg-purple-tint",
                player.taken ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-secondary",
              )}
            >
              <input
                type="radio"
                name={name}
                value={player.id}
                checked={checked}
                disabled={player.taken}
                onChange={() => onChange(player.id)}
                className="sr-only"
              />
              <RoleIcon role={player.role} className="size-6" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{player.ign}</span>
                <span className="text-xs text-muted-foreground">
                  {LANE_LABELS[player.role]}
                  {player.taken && " · Already joined"}
                </span>
              </span>
              <span
                aria-hidden
                className={cn(
                  "size-4 shrink-0 rounded-full border border-separator",
                  checked && "border-[5px] border-purple",
                )}
              />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
