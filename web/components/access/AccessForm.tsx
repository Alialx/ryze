"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CodeInput } from "@/components/access/CodeInput";
import { AvatarStack } from "@/components/onboarding/AvatarStack";
import { CreateTeamForm } from "@/components/onboarding/CreateTeamForm";
import { InviteLinks } from "@/components/onboarding/InviteLinks";
import { CARD_BUTTON, CardActions, OnboardingCard } from "@/components/onboarding/OnboardingCard";
import { ProfileForm } from "@/components/onboarding/ProfileForm";
import { TeamAvatar } from "@/components/onboarding/TeamAvatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { isCompleteAccessCode } from "@/lib/access-code";
import { api, queryKeys, type Me } from "@/lib/api";
import { APP_ROOT } from "@/lib/nav";
import {
  AccessError,
  hasJoinedTeam,
  markJoined,
  redeemAccessCode,
  takeSignedOutNotice,
} from "@/lib/session";
import { cn } from "@/lib/utils";

const TICK_MS = 650;

type Step = "code" | "taken" | "create" | "profile" | "invite";

/**
 * The access code gate, then for a new code: create the team, set up your profile and
 * invite your team. Codes whose team exists send members in and everyone else to the head coach.
 */
export function AccessForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>("code");
  const [me, setMe] = useState<Me | null>(null);

  function saveMe(next: Me) {
    queryClient.setQueryData(queryKeys.me, next);
    setMe(next);
  }

  function openApp() {
    router.push(APP_ROOT);
  }

  if (step === "taken") {
    return (
      <OnboardingCard
        title="This code's team is set up"
        subtitle="Ask the head coach for an invite link. It opens Ryze with your role."
      >
        <CardActions>
          <Button className={CARD_BUTTON} onClick={() => setStep("code")}>
            Try another code
          </Button>
        </CardActions>
      </OnboardingCard>
    );
  }

  if (step === "create") {
    return (
      <CreateTeamForm
        onCreated={(next) => {
          markJoined();
          saveMe(next);
          router.prefetch(APP_ROOT);
          setStep("profile");
        }}
        onBack={() => setStep("code")}
      />
    );
  }

  if (step === "profile" && me) {
    return (
      <ProfileForm
        title="Set up your profile"
        subtitle={`You're the head coach of ${me.team.name}. Add a name and picture so your team knows who you are.`}
        submitLabel="Continue"
        onSubmit={async (profile) => {
          saveMe(await api.updateProfile(profile));
          setStep("invite");
        }}
      />
    );
  }

  if (step === "invite" && me) {
    return (
      <OnboardingCard
        top={
          <AvatarStack
            center={<TeamAvatar name={me.team.name} logoUrl={me.team.logo_url} />}
            left={me.avatar_url}
          />
        }
        title="Invite your team"
        subtitle="Send each person the link for their role. They join with that role and can't change it."
      >
        <InviteLinks teamId={me.team.id} />
        <CardActions>
          <Button className={CARD_BUTTON} onClick={openApp}>
            Continue to dashboard
          </Button>
          <Button variant="outline" className={CARD_BUTTON} onClick={openApp}>
            Skip for now
          </Button>
        </CardActions>
      </OnboardingCard>
    );
  }

  return (
    <CodeStep
      onResult={(result) => {
        if (result === "member") openApp();
        else setStep(result);
      }}
    />
  );
}

function delay(ms: number) {
  return { "--delay": `${ms}ms` } as React.CSSProperties;
}

/** Enter the access code. Signs in anonymously and checks it. */
function CodeStep({ onResult }: { onResult: (result: "create" | "member" | "taken") => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "checking" | "accepted">("idle");
  const [canContinue, setCanContinue] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void hasJoinedTeam().then((joined) => {
      if (cancelled) return;
      setCanContinue(joined);
      setNotice(takeSignedOutNotice());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function reject(message: string) {
    setStatus("idle");
    setError(message);
    // Restart the shake even when the last one has just played.
    const row = rowRef.current;
    if (row) {
      row.classList.remove("shake");
      void row.offsetWidth;
      row.classList.add("shake");
    }
    inputRef.current?.focus();
  }

  async function submit(value: string) {
    if (status !== "idle") return;
    if (!isCompleteAccessCode(value)) {
      reject(
        value
          ? "That code looks incomplete. It should look like RYZE-J07-K4QX9."
          : "Enter your access code.",
      );
      return;
    }
    setError(null);
    setNotice(null);
    setStatus("checking");
    try {
      const result = await redeemAccessCode(value);
      setStatus("accepted");
      setTimeout(() => onResult(result), TICK_MS);
    } catch (caught) {
      reject(
        caught instanceof AccessError
          ? caught.message
          : "Something went wrong. Try again.",
      );
    }
  }

  function change(next: string) {
    setCode(next);
    setError(null);
    if (isCompleteAccessCode(next) && next !== code) void submit(next);
  }

  return (
    <section
      className="rise flex w-full flex-col gap-8 rounded-[32px] border border-separator bg-card px-4 py-8 shadow-card sm:px-8 sm:py-10"
      style={delay(100)}
    >
      <div className="flex flex-col gap-2 text-center">
        <h1 className="text-2xl sm:text-3xl">Enter your access code</h1>
        <p className="text-muted-foreground">It lets you create your team&apos;s own copy of Ryze.</p>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit(code);
        }}
        noValidate
        className="flex flex-col gap-6"
      >
        <div className="flex flex-col gap-3">
          <label htmlFor="access-code" className="sr-only">
            Access code
          </label>
          <div ref={rowRef}>
            <CodeInput
              id="access-code"
              inputRef={inputRef}
              value={code}
              onChange={change}
              readOnly={status !== "idle"}
              invalid={error !== null}
              describedBy="access-code-message"
            />
          </div>
          {/* Keeps its height, so messages never move the button */}
          <div
            id="access-code-message"
            className="min-h-10 text-center text-sm"
          >
            {error ? (
              <p role="alert" className="text-purple-strong">
                {error}
              </p>
            ) : (
              <p className="text-muted-foreground">
                {notice ?? "You can paste the whole code. Joining a team? Use your invite link instead."}
              </p>
            )}
          </div>
        </div>

        <Button
          type="submit"
          aria-disabled={status !== "idle"}
          className="h-12 text-base"
        >
          {status === "checking" && (
            <LoaderCircle
              className="animate-spin"
              strokeWidth={1.75}
              aria-hidden
            />
          )}
          {status === "accepted" && (
            <Check className="pop size-5!" strokeWidth={2.5} aria-hidden />
          )}
          <span role="status">
            {status === "checking"
              ? "Checking your code"
              : status === "accepted"
                ? "Code accepted"
                : "Open Ryze"}
          </span>
        </Button>

        {canContinue && status === "idle" && (
          <Link
            href={APP_ROOT}
            className={cn(buttonVariants({ variant: "link" }), "self-center")}
          >
            Continue to Ryze without a code
          </Link>
        )}
      </form>
    </section>
  );
}
