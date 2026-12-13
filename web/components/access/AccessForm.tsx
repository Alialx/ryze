"use client";

import { Check, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { CodeInput } from "@/components/access/CodeInput";
import { RolePicker } from "@/components/access/RolePicker";
import { Button, buttonVariants } from "@/components/ui/button";
import { isCompleteAccessCode } from "@/lib/access-code";
import { APP_ROOT } from "@/lib/nav";
import {
  AccessError,
  hasJoinedTeam,
  redeemAccessCode,
  takeSignedOutNotice,
} from "@/lib/session";
import { cn } from "@/lib/utils";

const TICK_MS = 650;

export function AccessForm() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [status, setStatus] = useState<
    "idle" | "checking" | "accepted" | "choosing"
  >("idle");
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
      await redeemAccessCode(value);
      setStatus("accepted");
      router.prefetch(APP_ROOT);
      setTimeout(() => setStatus("choosing"), TICK_MS);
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

  const heading = (title: string, text: string) => (
    <div className="flex flex-col gap-2 text-center">
      <h1 className="text-2xl sm:text-3xl">{title}</h1>
      <p className="text-muted-foreground">{text}</p>
    </div>
  );

  if (status === "choosing") {
    return (
      <>
        {heading(
          "Choose your role",
          "Coaches and players see different things.",
        )}
        <RolePicker onChosen={() => router.push(APP_ROOT)} />
      </>
    );
  }

  return (
    <>
      {heading(
        "Enter your access code",
        "It opens your team's own copy of Ryze.",
      )}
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
                {notice ?? "You can paste the whole code."}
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
                ? "You're in"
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
    </>
  );
}
