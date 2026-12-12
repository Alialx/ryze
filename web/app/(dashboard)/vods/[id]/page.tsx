import { Placeholder } from "@/components/Placeholder";

const PHASES = ["Draft", "Early", "Mid", "Late"];

// The one dark screen in Ryze. Player, timeline and notes are built in Step 7.
export default function VodReviewPage() {
  return (
    <div className="theme-vod flex min-h-[calc(100vh-7.5rem)] flex-col gap-6 rounded-card bg-bg p-6 text-text">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl">VOD review</h1>
        <span className="font-mono text-sm text-muted-foreground">G2 · 14:20</span>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-6 xl:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-4">
          <Placeholder label="Video player" description="The VOD file from the API" className="aspect-video bg-card" />
          <div className="flex gap-2" role="tablist" aria-label="Game phase">
            {PHASES.map((phase, n) => (
              <span
                key={phase}
                role="tab"
                aria-selected={n === 0}
                className={
                  n === 0
                    ? "rounded-full bg-primary px-4 py-1.5 text-sm text-primary-foreground"
                    : "rounded-full bg-card px-4 py-1.5 text-sm text-muted-foreground"
                }
              >
                {phase}
              </span>
            ))}
          </div>
          <Placeholder label="Timeline" description="Event and note markers with a playhead" className="min-h-20 bg-card" />
          <Placeholder label="Notes" description="Insights for this VOD, sorted by time, with add note" className="bg-card" />
        </div>
        <Placeholder label="Events" description="Game events in order, coloured by win or loss" className="bg-card" />
      </div>
    </div>
  );
}
