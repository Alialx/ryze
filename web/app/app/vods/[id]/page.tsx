import { ListVideo, NotebookPen, Play } from "lucide-react";

import { Placeholder } from "@/components/Placeholder";
import { SegmentedControl } from "@/components/ui/segmented-control";

const PHASES = [
  { value: "draft", label: "Draft" },
  { value: "early", label: "Early" },
  { value: "mid", label: "Mid" },
  { value: "late", label: "Late" },
];

// The one dark screen in Ryze. Player, timeline and notes are built in Step 7.
export default function VodReviewPage() {
  return (
    <div className="theme-vod flex flex-col gap-5 rounded-card bg-bg p-4 text-text sm:p-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl sm:text-3xl">VOD review</h1>
        <span className="font-mono text-sm text-muted-foreground">G2 · 14:20</span>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Placeholder icon={Play} label="Video player" description="The VOD plays here" className="aspect-video bg-card" />
          <SegmentedControl label="Game phase" options={PHASES} defaultValue="draft" className="sm:max-w-md" />
          <Placeholder label="Timeline" description="Event and note markers" className="min-h-24 bg-card py-5" />
          <Placeholder icon={NotebookPen} label="Notes" description="Insights for this VOD, sorted by time" className="bg-card" />
        </div>
        <Placeholder icon={ListVideo} label="Events" description="Game events in order" className="bg-card" />
      </div>
    </div>
  );
}
