import { ClipboardList, UserRound } from "lucide-react";

import { Reveal } from "@/components/landing/Reveal";

const ROLES = [
  {
    icon: ClipboardList,
    title: "Coaches",
    text: "Capture VODs, debriefs and notes, and review AI insights.",
  },
  {
    icon: UserRound,
    title: "Players",
    text: "A personal feed of clips, insights and action items.",
  },
];

export function RolesSection() {
  return (
    <section className="landing-section grid gap-4 md:grid-cols-2 lg:gap-6">
      {ROLES.map(({ icon: Icon, title, text }, index) => (
        <Reveal
          key={title}
          delay={index * 90}
          className="flex flex-col gap-10 rounded-card border border-separator bg-card p-6 shadow-card sm:p-8 lg:gap-20 lg:p-10"
        >
          <span className="flex size-12 items-center justify-center rounded-[14px] bg-purple-tint text-purple">
            <Icon className="size-5" strokeWidth={1.75} aria-hidden />
          </span>
          <div className="flex flex-col gap-2">
            <h2 className="text-2xl lg:text-3xl">{title}</h2>
            <p className="max-w-md text-base leading-relaxed text-pretty text-muted-foreground lg:text-lg">{text}</p>
          </div>
        </Reveal>
      ))}
    </section>
  );
}
