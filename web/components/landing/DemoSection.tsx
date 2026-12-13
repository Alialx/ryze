import { existsSync } from "node:fs";
import path from "node:path";

import { Play } from "lucide-react";

import { DemoVideo } from "@/components/landing/DemoVideo";
import { Reveal } from "@/components/landing/Reveal";

// Checked when the page is built, so rebuild after adding the video.
const hasVideo = existsSync(path.join(process.cwd(), "public", "landing", "demo.mp4"));

function VideoPlaceholder() {
  return (
    <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-card bg-secondary">
      <span className="flex size-14 items-center justify-center rounded-full bg-card shadow-card">
        <Play className="size-5 text-purple" strokeWidth={1.75} aria-hidden />
      </span>
      <p className="text-sm text-muted-foreground">Demo video coming soon</p>
    </div>
  );
}

export function DemoSection() {
  return (
    <section className="landing-section">
      <Reveal>
        <h2 className="max-w-3xl text-3xl text-balance sm:text-4xl lg:text-5xl">
          Stop asking whoever wrote it. Ask Ryze.
        </h2>
      </Reveal>
      {/* A soft frame around the video, like a device bezel */}
      <Reveal className="mt-8 rounded-[32px] border border-separator bg-card p-2 shadow-card sm:mt-12">
        {hasVideo ? <DemoVideo src="/landing/demo.mp4" /> : <VideoPlaceholder />}
      </Reveal>
    </section>
  );
}
