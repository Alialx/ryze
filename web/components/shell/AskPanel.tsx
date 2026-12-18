"use client";

import { useMutation } from "@tanstack/react-query";
import { FileText, Play, Sparkles } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useMemo, useState } from "react";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { api, type Citation } from "@/lib/api";
import { APP_ROOT } from "@/lib/nav";

interface AskContextValue {
  ask: (question: string) => void;
}

const AskContext = createContext<AskContextValue | null>(null);

/** Opens the Ask Ryze panel from anywhere in the app. */
export function useAsk(): AskContextValue {
  const context = useContext(AskContext);
  if (!context) throw new Error("useAsk needs AskProvider");
  return context;
}

export function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

/** Where a citation leads: a VOD opens at its second; other sources open the library for now. */
export function citationHref(citation: Pick<Citation, "source_id" | "source_kind" | "vod_seconds">): string {
  if (citation.source_kind === "vod") {
    const time = citation.vod_seconds != null ? `?t=${citation.vod_seconds}` : "";
    return `${APP_ROOT}/vods/${citation.source_id}${time}`;
  }
  return `${APP_ROOT}/library`;
}

/** A full-height panel that slides in from the right, for Dialog content. */
export const SLIDE_OVER_CLASS =
  "top-0 right-0 left-auto flex h-svh max-h-none w-full max-w-md translate-x-0 translate-y-0 flex-col gap-6 overflow-y-auto rounded-none rounded-l-card bg-card p-6 duration-400 ease-glide data-closed:zoom-out-100 data-closed:slide-out-to-right data-open:zoom-in-100 data-open:slide-in-from-right sm:max-w-md";

export function AskProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const answer = useMutation({ mutationFn: api.ask });
  const { mutate } = answer;

  const ask = useCallback(
    (next: string) => {
      const trimmed = next.trim();
      if (!trimmed) return;
      setQuestion(trimmed);
      setOpen(true);
      mutate(trimmed);
    },
    [mutate],
  );
  const value = useMemo(() => ({ ask }), [ask]);

  return (
    <AskContext.Provider value={value}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className={SLIDE_OVER_CLASS}>
          <div className="flex flex-col gap-1 pr-8">
            <p className="flex items-center gap-1.5 text-sm text-purple">
              <Sparkles className="size-4" strokeWidth={1.75} aria-hidden />
              Ask Ryze
            </p>
            <DialogTitle className="text-2xl font-normal">{question}</DialogTitle>
          </div>

          {answer.isPending && (
            <div role="status" className="flex flex-col gap-2">
              <span className="sr-only">Ryze is answering</span>
              <Skeleton className="h-4 w-full rounded-full" />
              <Skeleton className="h-4 w-11/12 rounded-full" />
              <Skeleton className="h-4 w-2/3 rounded-full" />
            </div>
          )}
          {answer.isError && (
            <DialogDescription role="alert" className="text-purple-strong">
              Ryze couldn&apos;t answer that. Try again in a moment.
            </DialogDescription>
          )}
          {answer.data && (
            <>
              {/* AI-written text stays muted until a coach approves it */}
              <DialogDescription className="text-base leading-relaxed text-muted-foreground">
                {answer.data.answer}
              </DialogDescription>
              {answer.data.citations.length > 0 && (
                <div className="flex flex-col gap-2">
                  <h3 className="font-sans text-sm font-medium tracking-normal text-muted-foreground">Sources</h3>
                  <ul className="flex flex-wrap gap-2">
                    {answer.data.citations.map((citation) => (
                      <li key={citation.insight_id}>
                        <Link
                          href={citationHref(citation)}
                          onClick={() => setOpen(false)}
                          className="flex min-h-9 items-center gap-2 rounded-full bg-purple-tint px-3.5 py-1.5 text-sm text-purple-strong transition-colors hover:bg-brain-light focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none"
                        >
                          {citation.source_kind === "vod" ? (
                            <Play className="size-3.5 shrink-0" strokeWidth={2} aria-hidden />
                          ) : (
                            <FileText className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                          )}
                          <span>{citation.label}</span>
                          {citation.vod_seconds != null && (
                            <span className="font-mono text-xs">{formatClock(citation.vod_seconds)}</span>
                          )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </AskContext.Provider>
  );
}
