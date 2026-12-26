"use client";

import { ClipboardList, Film, Lightbulb, ListChecks, Mic, PenTool, Repeat2, Square, Upload, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { IconTile, SectionHeading } from "@/components/home/parts";
import { TaskDialog } from "@/components/home/TaskDialog";
import { formatDuration, useRecorder } from "@/components/home/useRecorder";
import { useAsk } from "@/components/shell/AskPanel";
import { useUploads } from "@/components/shell/UploadProvider";
import { useHomeStats } from "@/lib/api";
import { APP_ROOT } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";

interface Action {
  title: string;
  subtitle: string;
  icon: LucideIcon;
  tile: { background: string; color: string };
  href?: string;
  onClick?: () => void;
  pressed?: boolean;
}

// Solid tiles: white icons only on --purple and --purple-strong, --purple-strong or --purple on lighter ones.
const TILES = {
  purple: { background: "--purple", color: "--white" },
  strong: { background: "--purple-strong", color: "--white" },
  blue: { background: "--blue-tint", color: "--purple-strong" },
  light: { background: "--brain-light", color: "--purple" },
};

const CARD =
  "flex min-h-[76px] items-center gap-3 rounded-[20px] bg-card p-4 text-left shadow-card transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none xl:flex-col xl:items-start";

function ActionCard({ action }: { action: Action }) {
  const body = (
    <>
      <IconTile icon={action.icon} {...action.tile} />
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-medium">{action.title}</span>
        <span className="text-xs text-purple tabular-nums">{action.subtitle}</span>
      </span>
    </>
  );
  if (action.href) {
    return (
      <Link href={action.href} className={CARD}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" className={CARD} onClick={action.onClick} aria-pressed={action.pressed}>
      {body}
    </button>
  );
}

/** Four quick actions: the coach's, the analyst's or the player's. */
export function GetStarted() {
  const { role, manage: isCoach } = useMemberRole();
  const stats = useHomeStats();
  const { openPicker } = useUploads();
  const { ask } = useAsk();
  const recorder = useRecorder("voice-note");
  const [addingTask, setAddingTask] = useState(false);
  const debrief = stats.data?.highlights?.source_id;

  const coachActions: Action[] = [
    { title: "Upload media", subtitle: "PDF, MP4, MP3, PNG, JPG", icon: Upload, tile: TILES.purple, onClick: openPicker },
    { title: "Add action item", subtitle: "Assign tasks", icon: ClipboardList, tile: TILES.strong, onClick: () => setAddingTask(true) },
    {
      title: "Recap",
      subtitle: "Summarise",
      icon: Repeat2,
      tile: TILES.blue,
      ...(debrief
        ? { href: `${APP_ROOT}/insights?source=${debrief}` }
        : { onClick: () => toast("Record or upload a debrief first") }),
    },
    {
      title: "Whiteboard",
      subtitle: "VODs and blank boards",
      icon: PenTool,
      tile: TILES.light,
      href: `${APP_ROOT}/whiteboard`,
    },
  ];

  const voiceNote: Action = {
    title: recorder.recording ? "Stop voice note" : "Voice note",
    subtitle: recorder.recording ? `Recording ${formatDuration(recorder.seconds)}` : "Record a quick note",
    icon: recorder.recording ? Square : Mic,
    tile: TILES.purple,
    onClick: recorder.toggle,
    pressed: recorder.recording,
  };
  const watchVods: Action = {
    title: "Watch VODs",
    subtitle: "View your team's games",
    icon: Film,
    tile: TILES.light,
    href: `${APP_ROOT}/whiteboard`,
  };

  // Analysts read everything staff see, and upload audio, images and notes.
  const insights: Action = {
    title: "Insights",
    subtitle: "Read what Ryze found",
    icon: Lightbulb,
    tile: TILES.light,
    href: `${APP_ROOT}/insights`,
  };
  const analystActions: Action[] = [voiceNote, coachActions[2], { ...coachActions[3], tile: TILES.strong }, insights];

  const playerActions: Action[] = [
    voiceNote,
    {
      title: "My action items",
      subtitle: "What your coach assigned",
      icon: ListChecks,
      tile: TILES.strong,
      onClick: () => document.getElementById("tasks")?.scrollIntoView({ behavior: "smooth", block: "start" }),
    },
    { title: "Recap", subtitle: "Summarise your last session", icon: Repeat2, tile: TILES.blue, onClick: () => ask("Summarise last debrief") },
    watchVods,
  ];
  const actions = isCoach ? coachActions : role === "analyst" ? analystActions : playerActions;

  return (
    <section aria-labelledby="get-started" className="flex flex-col gap-3">
      <SectionHeading id="get-started">Get started</SectionHeading>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {actions.map((action) => (
          <ActionCard key={action.title} action={action} />
        ))}
      </div>
      {isCoach && <TaskDialog open={addingTask} onOpenChange={setAddingTask} />}
    </section>
  );
}
