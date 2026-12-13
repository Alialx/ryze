import { ArrowDown } from "lucide-react";
import Link from "next/link";

import { AsciiBrain } from "@/components/landing/AsciiBrain";
import { LogoReveal } from "@/components/landing/LogoReveal";
import { buttonVariants } from "@/components/ui/button";
import { ACCESS_PATH } from "@/lib/nav";
import { cn } from "@/lib/utils";

function delay(ms: number) {
  return { "--delay": `${ms}ms` } as React.CSSProperties;
}

export function Hero() {
  return (
    <section
      id="hero"
      className="mx-auto grid w-full max-w-7xl items-center gap-12 px-5 pt-10 pb-8 sm:px-8 sm:pt-16 lg:min-h-[min(100svh,880px)] lg:grid-cols-2 lg:gap-16 lg:px-12 lg:py-16"
    >
      <div className="flex flex-col items-start gap-8">
        <LogoReveal />
        <div className="rise flex flex-col gap-5" style={delay(120)}>
          <h1 className="text-4xl leading-[1.08] font-normal text-balance sm:text-5xl xl:text-6xl">
            One mastermind for your whole team.
          </h1>
          <p className="max-w-lg text-lg leading-relaxed text-pretty text-muted-foreground">
            Your League of Legends team&apos;s shared memory of every VOD, note and debrief. Built for coaches, analysts and players.
          </p>
        </div>
        <div className="rise flex flex-wrap items-center gap-x-6 gap-y-4" style={delay(240)}>
          <Link href={ACCESS_PATH} className={cn(buttonVariants(), "h-12 px-7 text-base")}>
            Try it now
          </Link>
          <a href="#how-it-works" className={cn(buttonVariants({ variant: "link" }), "h-12 px-0 text-base")}>
            How it works
            <ArrowDown strokeWidth={1.75} />
          </a>
        </div>
      </div>
      <AsciiBrain className="mx-auto max-w-xs sm:max-w-md lg:max-w-none" />
    </section>
  );
}
