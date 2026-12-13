"use client";

import { ChevronRight, ClipboardList, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { RoleIcon } from "@/components/RoleIcon";
import { api, type Me, type MeRole } from "@/lib/api";
import { setActiveRole, type MemberRole } from "@/lib/session";

/** After a code is accepted: choose to enter as the coach or as your player. */
export function RolePicker({ onChosen }: { onChosen: (role: MemberRole) => void }) {
  const [me, setMe] = useState<Me | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api.me().then(setMe, () => setFailed(true));
  }, []);

  if (failed) {
    return (
      <p role="alert" className="text-center text-sm text-purple-strong">
        Couldn&apos;t load your roles. Reload the page to try again.
      </p>
    );
  }
  if (!me) {
    return (
      <p role="status" className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" strokeWidth={1.75} aria-hidden />
        Loading your roles
      </p>
    );
  }

  function choose(role: MemberRole) {
    setActiveRole(role);
    onChosen(role);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-center text-sm text-muted-foreground">You&apos;re in {me.team_name}. How do you want to enter?</p>
      <ul className="overflow-hidden rounded-card border border-separator bg-card">
        {me.roles.map((role) => (
          <li key={role.role} className="group/row">
            <RoleButton role={role} onClick={() => choose(role.role)} />
          </li>
        ))}
      </ul>
      <p className="text-center text-xs text-muted-foreground">You can switch any time from the avatar menu.</p>
    </div>
  );
}

function RoleButton({ role, onClick }: { role: MeRole; onClick: () => void }) {
  const isCoach = role.role === "coach";
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-16 w-full items-center gap-4 pl-4 text-left transition-colors duration-200 hover:bg-secondary active:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-purple-tint text-purple">
        {isCoach || !role.player ? (
          <ClipboardList className="size-5" strokeWidth={1.75} aria-hidden />
        ) : (
          <RoleIcon role={role.player.role} className="size-6" />
        )}
      </span>
      <span className="flex min-w-0 flex-1 items-center gap-3 border-b border-separator py-3 pr-4 group-last/row:border-transparent">
        <span className="flex flex-1 flex-col">
          <span className="font-medium">
            {isCoach ? "Enter as coach" : `Enter as player${role.player ? ` (${role.player.ign})` : ""}`}
          </span>
          <span className="text-sm text-muted-foreground">
            {isCoach ? "Upload anything, review insights, see everything" : "Your feed, your action items and your notes"}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
      </span>
    </button>
  );
}
