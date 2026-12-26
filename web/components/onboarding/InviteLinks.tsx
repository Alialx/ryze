"use client";

import { Check, ClipboardList, Copy, Gamepad2, LineChart, LoaderCircle, RotateCcw, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useInvites, useResetInvite, type Invite } from "@/lib/api";
import { INVITE_ROLES, ROLE_LABELS, type InviteRole } from "@/lib/roles";

const ROWS: Record<InviteRole, { icon: LucideIcon; text: string }> = {
  coach: { icon: ClipboardList, text: "Can upload anything and review insights" },
  analyst: { icon: LineChart, text: "Can read every insight and add notes" },
  player: { icon: Gamepad2, text: "Sees approved insights and their own tasks" },
};

/** The link without its scheme, for the muted line under each role. */
function shortLink(url: string): string {
  return url.replace(/^https?:\/\//, "");
}

/**
 * One invite link per role, with copy and, for head coaches, reset. Shown after creating a
 * team and in Settings, where coaches can copy the links too. The link sets the role; whoever opens it can't change it.
 */
export function InviteLinks({
  teamId,
  canReset = true,
  footnote = "Links work for 14 days. Reset one to stop the old link working.",
}: {
  teamId: string;
  canReset?: boolean;
  footnote?: string;
}) {
  const invites = useInvites(teamId);
  const reset = useResetInvite(teamId);
  const [notice, setNotice] = useState<{ role: InviteRole; text: string } | null>(null);

  async function copy(invite: Invite) {
    try {
      await navigator.clipboard.writeText(invite.url);
      setNotice({ role: invite.role, text: "Link copied" });
    } catch {
      setNotice({ role: invite.role, text: "Couldn't copy. Select the link and copy it yourself." });
    }
  }

  function resetLink(role: InviteRole) {
    reset.mutate(role, {
      onSuccess: () => setNotice({ role, text: "New link ready. The old one no longer works." }),
      onError: () => setNotice({ role, text: "Couldn't reset the link. Try again." }),
    });
  }

  if (invites.isPending) {
    return (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">Loading invite links</span>
        {INVITE_ROLES.map((role) => (
          <Skeleton key={role} className="h-16 rounded-[16px]" />
        ))}
      </div>
    );
  }
  if (invites.isError) {
    return (
      <p role="alert" className="text-center text-sm text-purple-strong">
        Ryze couldn&apos;t load the invite links. Try again in a moment.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col" aria-label="Invite links">
        {INVITE_ROLES.map((role) => {
          const invite = invites.data.find((i) => i.role === role);
          const { icon: Icon, text } = ROWS[role];
          const label = ROLE_LABELS[role];
          const resetting = reset.isPending && reset.variables === role;
          const copied = notice?.role === role && notice.text === "Link copied";
          return (
            <li key={role} className="flex min-h-16 items-center gap-3 border-b border-separator py-3 last:border-b-0">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-purple-tint text-purple">
                <Icon className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold">{label}</span>
                <span className="truncate text-sm text-muted-foreground" title={invite?.url}>
                  {invite ? shortLink(invite.url) : text}
                </span>
                <span className="sr-only">{text}</span>
                {notice?.role === role && (
                  <span role="status" className="text-xs text-purple-strong">
                    {notice.text}
                  </span>
                )}
              </span>
              <span className="flex shrink-0 items-center gap-1">
                {canReset && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Reset the ${label.toLowerCase()} link`}
                    disabled={!invite || resetting}
                    onClick={() => resetLink(role)}
                  >
                    {resetting ? (
                      <LoaderCircle className="animate-spin" strokeWidth={1.75} />
                    ) : (
                      <RotateCcw strokeWidth={1.75} />
                    )}
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 px-3"
                  aria-label={`Copy the ${label.toLowerCase()} link`}
                  disabled={!invite}
                  onClick={() => invite && void copy(invite)}
                >
                  {copied ? <Check strokeWidth={2} aria-hidden /> : <Copy strokeWidth={1.75} aria-hidden />}
                  {copied ? "Copied" : "Copy"}
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-center text-xs text-muted-foreground">
        {footnote}
      </p>
    </div>
  );
}
