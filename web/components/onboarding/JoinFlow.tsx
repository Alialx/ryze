"use client";

import { useQueryClient } from "@tanstack/react-query";
import { LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { CARD_BUTTON, CARD_PRIMARY, CardActions, OnboardingCard } from "@/components/onboarding/OnboardingCard";
import { ProfileForm } from "@/components/onboarding/ProfileForm";
import { RosterPicker } from "@/components/onboarding/RosterPicker";
import { TeamAvatar } from "@/components/onboarding/TeamAvatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { api, ApiError, queryKeys, type InvitePreview, type Me } from "@/lib/api";
import { ACCESS_PATH, APP_ROOT } from "@/lib/nav";
import { ROLE_LABELS, type InviteRole } from "@/lib/roles";
import { ensureSession, markJoined, switchView } from "@/lib/session";
import { cn } from "@/lib/utils";

type State =
  | { step: "loading" }
  | { step: "invalid"; title: string; subtitle: string }
  | { step: "other_team"; team: string }
  | { step: "other_role"; me: Me; role: InviteRole }
  | { step: "profile"; invite: InvitePreview };

const INVALID = {
  title: "This invite link isn't valid",
  subtitle: "Check you copied the whole link, or ask your head coach for a new one.",
};
const EXPIRED = {
  title: "This invite link has expired",
  subtitle: "Links last 14 days and stop working when they're reset. Ask your head coach for a new one.",
};
const FAILED = {
  title: "Ryze couldn't open this invite",
  subtitle: "Check your connection and open the link again.",
};

/**
 * Joining through an invite link: signs in anonymously if needed, checks the link, then
 * asks for a profile (and a player's roster entry). The role comes from the link.
 */
export function JoinFlow({ token }: { token: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [state, setState] = useState<State>({ step: "loading" });
  const [playerId, setPlayerId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        await ensureSession();
        const [invite, me] = await Promise.all([api.previewInvite(token), api.membership()]);
        if (cancelled) return;
        // Each browser has one account with one role, so a link for another role needs another browser.
        if (invite.already_member && me && me.role !== invite.role) {
          setState({ step: "other_role", me, role: invite.role });
        } else if (invite.already_member) {
          markJoined();
          router.replace(APP_ROOT);
        } else if (me) {
          setState({ step: "other_team", team: me.team.name });
        } else {
          setState({ step: "profile", invite });
        }
      } catch (error) {
        if (cancelled) return;
        console.error("[ryze] Could not open the invite:", error);
        const status = error instanceof ApiError ? error.status : 0;
        setState({ step: "invalid", ...(status === 404 ? INVALID : status === 410 ? EXPIRED : FAILED) });
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token, router]);

  function joined(me: Me) {
    markJoined();
    queryClient.setQueryData(queryKeys.me, me);
    router.replace(APP_ROOT);
  }

  if (state.step === "loading") {
    return (
      <p role="status" className="flex items-center gap-2 text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" strokeWidth={1.75} aria-hidden />
        Checking your invite
      </p>
    );
  }

  if (state.step === "invalid") {
    return (
      <OnboardingCard title={state.title} subtitle={state.subtitle}>
        <CardActions>
          <Link href="/" className={cn(buttonVariants({ variant: "outline" }), CARD_BUTTON)}>
            Back to Ryze
          </Link>
        </CardActions>
      </OnboardingCard>
    );
  }

  if (state.step === "other_role") {
    const { me, role: invited } = state;
    const invitedLabel = ROLE_LABELS[invited].toLowerCase();
    return (
      <OnboardingCard
        title={`You're already in ${me.team.name}`}
        subtitle={
          <>
            This link is for someone joining as <strong className="font-semibold text-foreground">{invitedLabel}</strong>, but this
            browser is signed in as {me.display_name}. Send them the link, or open it in a private window to join as a second person.
          </>
        }
      >
        <CardActions>
          {me.can_view_as && (
            <Button className={CARD_PRIMARY} onClick={() => switchView(invited)}>
              View as {invitedLabel}
            </Button>
          )}
          <Link
            href={APP_ROOT}
            className={cn(buttonVariants({ variant: me.can_view_as ? "outline" : "default" }), me.can_view_as ? CARD_BUTTON : CARD_PRIMARY)}
          >
            Open {me.team.name}
          </Link>
        </CardActions>
      </OnboardingCard>
    );
  }

  if (state.step === "other_team") {
    return (
      <OnboardingCard
        title={`You're already in ${state.team}`}
        subtitle="You can be in one team at a time. Ask your head coach to remove you before joining another team."
      >
        <CardActions>
          <Link href={APP_ROOT} className={cn(buttonVariants(), CARD_PRIMARY)}>
            Open {state.team}
          </Link>
        </CardActions>
      </OnboardingCard>
    );
  }

  const { invite } = state;
  const role = ROLE_LABELS[invite.role];
  const isPlayer = invite.role === "player";
  return (
    <ProfileForm
      badge={<TeamAvatar name={invite.team_name} logoUrl={invite.logo_url} className="size-10 text-xs" />}
      title={`Join ${invite.team_name}`}
      subtitle={
        <>
          You&apos;re joining {invite.team_name} as <strong className="font-semibold text-foreground">{role.toLowerCase()}</strong>.{" "}
          {isPlayer ? "Add your name and picture, then pick yourself on the roster." : "Add your name and picture so your team knows you."}
        </>
      }
      submitLabel={`Join as ${role.toLowerCase()}`}
      extra={isPlayer && invite.players ? <RosterPicker players={invite.players} value={playerId} onChange={setPlayerId} /> : undefined}
      extraValid={!isPlayer || playerId !== null}
      onSubmit={async (profile) => joined(await api.redeemInvite(token, profile, isPlayer ? playerId : null))}
      secondary={
        <Link href={ACCESS_PATH} className={cn(buttonVariants({ variant: "outline" }), CARD_BUTTON)}>
          I have an access code instead
        </Link>
      }
    />
  );
}
