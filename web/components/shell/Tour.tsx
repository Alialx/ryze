"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ListChecks, MessageCircleQuestionMark, NotebookPen, Rss, Sparkles, Upload, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { api, queryKeys, useMe } from "@/lib/api";
import { useActiveRole, type MemberRole } from "@/lib/session";
import { cn } from "@/lib/utils";

const CARDS: Record<MemberRole, { icon: LucideIcon; title: string; text: string }[]> = {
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

/** Three cards on the first visit in each role. Dismissing them is remembered by the API. */
export function Tour() {
  const queryClient = useQueryClient();
  const me = useMe();
  const role = useActiveRole();
  // Remembered per role, so switching roles still shows the other role's tour once.
  const [progress, setProgress] = useState<{ role: MemberRole; step: number; closed: boolean }>({
    role,
    step: 0,
    closed: false,
  });
  const current = progress.role === role ? progress : { role, step: 0, closed: false };
  const step = current.step;
  const setStep = (next: number) => setProgress({ ...current, step: next });
  const membership = me.data?.roles.find((r) => r.role === role);
  const open = !current.closed && membership !== undefined && !membership.tour_done;

  function finish() {
    setProgress({ ...current, closed: true });
    api.finishTour(role).then(
      (next) => queryClient.setQueryData(queryKeys.me, next),
      (error) => console.error("[ryze] Could not save the tour:", error),
    );
  }

  const cards = CARDS[role];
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
