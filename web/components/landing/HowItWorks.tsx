import { MessageCircleQuestionMark, Tags, Upload } from "lucide-react";

import { Reveal } from "@/components/landing/Reveal";

const STEPS = [
  {
    icon: Upload,
    title: "Drop it in",
    text: "VODs, debrief recordings, Notion pages, spreadsheets, notebook photos.",
  },
  {
    icon: Tags,
    title: "Ryze organises it",
    text: "Split into insights, tagged by player, opponent, game phase and topic.",
  },
  {
    icon: MessageCircleQuestionMark,
    title: "Ask anything",
    text: "Answers with sources that jump to the exact second of the VOD.",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="landing-section scroll-mt-10 sm:scroll-mt-4">
      <Reveal>
        <h2 className="text-3xl text-balance sm:text-4xl lg:text-5xl">How it works</h2>
      </Reveal>
      <ol className="mt-8 grid gap-4 sm:mt-12 md:grid-cols-3 lg:gap-6">
        {STEPS.map(({ icon: Icon, title, text }, index) => (
          <Reveal
            as="li"
            key={title}
            delay={index * 90}
            className="flex flex-col gap-8 rounded-card border border-separator bg-card p-6 shadow-card md:gap-14 lg:p-8"
          >
            <div className="flex items-start justify-between">
              <span className="flex size-12 items-center justify-center rounded-[14px] bg-purple-tint text-purple">
                <Icon className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <span className="font-mono text-sm text-muted-foreground" aria-hidden>
                {index + 1}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              <h3 className="text-xl">{title}</h3>
              <p className="leading-relaxed text-pretty text-muted-foreground">{text}</p>
            </div>
          </Reveal>
        ))}
      </ol>
    </section>
  );
}
