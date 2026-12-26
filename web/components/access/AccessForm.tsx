"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CodeInput } from "@/components/access/CodeInput";
import { CreateTeamForm } from "@/components/onboarding/CreateTeamForm";
import { InviteLinks } from "@/components/onboarding/InviteLinks";
import { CARD_BUTTON, CARD_PRIMARY, CardActions, FormError, OnboardingCard } from "@/components/onboarding/OnboardingCard";
import { ProfileForm } from "@/components/onboarding/ProfileForm";
import { TeamAvatar } from "@/components/onboarding/TeamAvatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { isCompleteAccessCode } from "@/lib/access-code";
import { api, ApiError, queryKeys, type Me } from "@/lib/api";
import { APP_ROOT } from "@/lib/nav";
import {
  AccessError,
  type CodeResult,
  hasJoinedTeam,
  markJoined,
  redeemAccessCode,
  takeSignedOutNotice,
} from "@/lib/session";
import { cn } from "@/lib/utils";

const TICK_MS = 650;

type Step = "code" | "create" | "profile" | "invite";

/**
 * The access-code gate, then team, profile and invite setup. A shared code creates
 * a separate team for each distinct signed-in account.
 */
export function AccessForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>("code");
  const [me, setMe] = useState<Me | null>(null);
  const [codeNotice, setCodeNotice] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [finishError, setFinishError] = useState<string | null>(null);

  function saveMe(next: Me) {
    queryClient.setQueryData(queryKeys.me, next);
    setMe(next);
  }

  function openApp() {
    router.push(APP_ROOT);
  }

  async function finishSetup() {
    if (!me || finishing) return;
    setFinishing(true);
    setFinishError(null);
    try {
      await api.finishTeamSetup(me.team.id);
      openApp();
    } catch (caught) {
      setFinishError(caught instanceof ApiError && caught.detail ? caught.detail : "Ryze couldn't finish setup. Try again.");
      setFinishing(false);
    }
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
        subtitle="Enter your name and picture."
        rolePill="Head Coach"
        initialName={me.display_name === "Head coach" ? "" : me.display_name}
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
        top={<TeamAvatar name={me.team.name} logoUrl={me.team.logo_url} className="mx-auto size-32 text-3xl ring-0" />}
        title="Invite your team"
        subtitle="Members have different links to join, each role has different access to Ryze's features. Just looking around? Skip this and try every role from your picture, top right."
      >
        <InviteLinks teamId={me.team.id} footnote="Links can also be accessed in the dashboard settings." />
        <FormError>{finishError}</FormError>
        <CardActions>
          <Button className={CARD_PRIMARY} onClick={() => void finishSetup()} disabled={finishing}>
            {finishing && <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />}
            {finishing ? "Finishing setup" : "Continue to dashboard"}
          </Button>
          <Button variant="outline" className={CARD_BUTTON} onClick={() => void finishSetup()} disabled={finishing}>
            Skip for now
          </Button>
        </CardActions>
      </OnboardingCard>
    );
  }

  return (
    <CodeStep
      initialNotice={codeNotice}
      onResult={(result) => {
        setCodeNotice(null);
        if (result === "member") openApp();
        else if (result === "setup") {
          void api.me().then((next) => {
            saveMe(next);
            setStep("profile");
          }).catch((error) => {
            console.error("[ryze] Could not resume team setup:", error);
            setCodeNotice("Ryze couldn't reopen your setup. Enter the code again.");
            setStep("code");
          });
        } else setStep("create");
      }}
    />
  );
}

function delay(ms: number) {
  return { "--delay": `${ms}ms` } as React.CSSProperties;
}

/** Enter the access code. Signs in anonymously and checks it. */
function CodeStep({ onResult, initialNotice }: { onResult: (result: CodeResult) => void; initialNotice: string | null }) {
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
      setNotice(takeSignedOutNotice() ?? initialNotice);
    });
    return () => {
      cancelled = true;
    };
  }, [initialNotice]);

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
          className={CARD_PRIMARY}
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
