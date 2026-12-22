"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Lightbulb, ListChecks, MessageCircleQuestionMark, NotebookPen, Rss, Sparkles, Upload, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { api, queryKeys, useMe } from "@/lib/api";
import { useMemberRole } from "@/lib/session";
import { cn } from "@/lib/utils";

type TourCards = "coach" | "analyst" | "player";

const CARDS: Record<TourCards, { icon: LucideIcon; title: string; text: string }[]> = {
  coach: [
    {
      icon: Upload,
      title: "Drop anything in",
      text: "VODs, debrief recordings, notebook photos and spreadsheets. Ryze turns each one into insights.",
    },
    {
      icon: Sparkles,
      title: "Review what Ryze finds",
      text: "AI suggestions stay grey until you approve them. Mark sensitive notes as staff only.",
    },
    {
      icon: MessageCircleQuestionMark,
      title: "Ask Ryze",
      text: "Ask from the bar at the bottom. Answers link to their sources, down to the second of a VOD.",
    },
  ],
  analyst: [
    {
      icon: Lightbulb,
      title: "See what Ryze finds",
      text: "Every insight from VODs, debriefs and notes, including the ones still waiting for a coach.",
    },
    {
      icon: NotebookPen,
      title: "Add your notes",
      text: "Upload voice memos, photos and notes. Coaches review what Ryze finds in them.",
    },
    {
      icon: MessageCircleQuestionMark,
      title: "Ask Ryze",
      text: "Ask from the bar at the bottom. Answers link to their sources, down to the second of a VOD.",
    },
  ],
  player: [
    {
      icon: Rss,
      title: "Your feed",
      text: "Clips and insights your coaches have approved for you, all in one place.",
    },
    {
      icon: ListChecks,
      title: "Your action items",
      text: "To-dos from debriefs. Tick them off as you go.",
    },
    {
      icon: NotebookPen,
      title: "Add your own notes",
      text: "Upload voice memos and photos about your games, and ask Ryze about anything you can see.",
    },
  ],
};

/** Three cards on the first visit, for the member's role. Dismissing them is remembered by the API. */
export function Tour() {
  const queryClient = useQueryClient();
  const me = useMe();
  const { role, manage } = useMemberRole();
  const [step, setStep] = useState(0);
  const [closed, setClosed] = useState(false);
  const open = !closed && me.data !== undefined && !me.data.tour_done;

  function finish() {
    setClosed(true);
    api.finishTour().then(
      (next) => queryClient.setQueryData(queryKeys.me, next),
      (error) => console.error("[ryze] Could not save the tour:", error),
    );
  }

  const cards = CARDS[manage ? "coach" : role === "analyst" ? "analyst" : "player"];
  const card = cards[step];
  const Icon = card.icon;
  const last = step === cards.length - 1;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && finish()}>
      <DialogContent className="gap-6 p-6 sm:max-w-sm" showCloseButton>
        <span className="flex size-12 items-center justify-center rounded-[14px] bg-purple-tint text-purple">
          <Icon className="size-6" strokeWidth={1.75} aria-hidden />
        </span>
        <div className="flex flex-col gap-2" aria-live="polite">
          <p className="text-sm text-muted-foreground">
            {step + 1} of {cards.length}
          </p>
          <DialogTitle className="text-2xl font-normal">{card.title}</DialogTitle>
          <DialogDescription className="text-base leading-relaxed">{card.text}</DialogDescription>
        </div>
        <div className="flex items-center justify-between">
          <div className="flex gap-1.5" aria-hidden>
            {cards.map((c, n) => (
              <span
                key={c.title}
                className={cn("h-1.5 rounded-full bg-accent transition-all duration-300 ease-glide", n === step ? "w-5 bg-purple" : "w-1.5")}
              />
            ))}
          </div>
          <div className="flex gap-2">
            {!last && (
              <Button variant="ghost" onClick={finish}>
                Skip
              </Button>
            )}
            <Button onClick={() => (last ? finish() : setStep(step + 1))}>{last ? "Get started" : "Next"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
