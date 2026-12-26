"use client";

import { LoaderCircle, UserMinus } from "lucide-react";
import { useState } from "react";

import { InviteLinks } from "@/components/onboarding/InviteLinks";
import { Card } from "@/components/Placeholder";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, useMe, useMembers, useRemoveMember, type TeamMember } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/roles";
import { useMemberRole } from "@/lib/session";

/** Settings → Members: who is in the team, and the invite links. Coaches look and copy; head coaches also remove and reset. */
export function MembersSection() {
  const me = useMe();
  const { manageTeam, inviteMembers } = useMemberRole();
  const teamId = inviteMembers ? me.data?.team.id : undefined;
  const members = useMembers(teamId);
  const remove = useRemoveMember(teamId);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!teamId) return null;

  function confirmRemove() {
    if (!removing) return;
    setError(null);
    remove.mutate(removing.user_id, {
      onSuccess: () => setRemoving(null),
      onError: (caught) =>
        setError(caught instanceof ApiError && caught.detail ? caught.detail : "Ryze couldn't remove them. Try again."),
    });
  }

  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-5 font-sans text-sm font-medium tracking-normal text-muted-foreground">Members</h2>
      <ul
        aria-label="Team members"
        className="overflow-hidden rounded-card border border-separator bg-card text-card-foreground shadow-card"
      >
        {members.isPending &&
          [0, 1].map((i) => (
            <li key={i} className="flex min-h-14 items-center gap-4 px-5 py-3">
              <Skeleton className="size-9 rounded-full" />
              <Skeleton className="h-4 w-32 rounded-full" />
            </li>
          ))}
        {members.isError && (
          <li role="alert" className="px-5 py-4 text-sm text-purple-strong">
            Ryze couldn&apos;t load the members. Try again in a moment.
          </li>
        )}
        {members.data?.map((member) => {
          const isYou = member.user_id === me.data?.user_id;
          return (
            <li key={member.user_id} className="group/row flex min-h-14 items-center gap-4 pl-5">
              <Avatar src={member.avatar_url} name={member.display_name} className="size-9" />
              <span className="flex min-w-0 flex-1 items-center gap-3 border-b border-separator py-3 pr-3 group-last/row:border-transparent">
                <span className="min-w-0 flex-1 truncate">
                  {member.display_name}
                  {isYou && <span className="text-muted-foreground"> (you)</span>}
                </span>
                {member.is_demo && <Badge>Demo</Badge>}
                <Badge>{ROLE_LABELS[member.role]}</Badge>
                {!manageTeam ? null : isYou || member.is_demo ? (
                  <span className="size-9 shrink-0" aria-hidden />
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove ${member.display_name}`}
                    onClick={() => {
                      setError(null);
                      setRemoving(member);
                    }}
                  >
                    <UserMinus strokeWidth={1.75} />
                  </Button>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      <h2 className="mt-6 px-5 font-sans text-sm font-medium tracking-normal text-muted-foreground">Invite links</h2>
      <Card>
        <InviteLinks
          teamId={teamId}
          canReset={manageTeam}
          footnote={manageTeam ? undefined : "Links work for 14 days. A head coach can reset them."}
        />
      </Card>

      <Dialog open={removing !== null} onOpenChange={(open) => !open && !remove.isPending && setRemoving(null)}>
        <DialogContent className="rounded-card border border-separator bg-card p-6 text-foreground shadow-card ring-0">
          {removing && (
            <>
              <DialogHeader className="gap-2 pr-8">
                <DialogTitle className="text-lg">Remove {removing.display_name}?</DialogTitle>
                <DialogDescription>
                  They lose access to the team straight away. To bring them back, send them an invite link again.
                </DialogDescription>
              </DialogHeader>
              {error && (
                <p role="alert" className="text-sm text-purple-strong">
                  {error}
                </p>
              )}
              <DialogFooter className="-mx-6 -mb-6 mt-1 border-separator bg-card px-6 py-4">
                <Button variant="outline" onClick={() => setRemoving(null)} disabled={remove.isPending}>
                  Cancel
                </Button>
                <Button onClick={confirmRemove} aria-disabled={remove.isPending}>
                  {remove.isPending && <LoaderCircle className="animate-spin" aria-hidden />}
                  Remove
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
