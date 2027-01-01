"use client";

import { Files, Mic } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useId, useState } from "react";

import { LoadError } from "@/components/cards/InsightCard";
import { Field, Pill } from "@/components/home/parts";
import { fileName } from "@/components/media/FilePanel";
import { Card, Placeholder } from "@/components/Placeholder";
import { KIND_ICONS } from "@/components/shell/ProcessingTray";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { localDate, useOpponents, usePlayers, useSources, type Source } from "@/lib/api";
import { shortDate } from "@/lib/home";
import { STAGE_LABELS, stageFor, type SourceKind } from "@/lib/uploads";
import { cn } from "@/lib/utils";

const KIND_OPTIONS: { value: SourceKind; label: string }[] = [
  { value: "pdf", label: "PDFs" },
  { value: "image", label: "Images" },
  { value: "note", label: "Notes" },
  { value: "sheet", label: "Spreadsheets" },
];
const NO_FILTERS = { kind: "", player_id: "", opponent_id: "" };

export type FileTab = "audio" | "files";
const KINDS: Record<FileTab, SourceKind[]> = { audio: ["audio"], files: KIND_OPTIONS.map(({ value }) => value) };

/** Recordings, or every other file that isn't a VOD, newest first. Choosing one opens its details. */
export function FileList({ tab }: { tab: FileTab }) {
  const [filters, setFilters] = useState(NO_FILTERS);
  const players = usePlayers().data ?? [];
  const opponents = useOpponents().data ?? [];
  const { kind, ...tagged } = filters;
  const sources = useSources({ kind: kind ? [kind as SourceKind] : KINDS[tab], ...tagged });
  const filtered = Object.values(filters).some(Boolean);

  return (
    <Card className="flex flex-col gap-5 self-start">
      <div className={cn("grid grid-cols-2 gap-3", tab === "files" && "md:grid-cols-3")}>
        {tab === "files" && <Filter label="Type" value={kind} options={KIND_OPTIONS} onChange={(next) => setFilters({ ...filters, kind: next })} />}
        <Filter label="Player" value={filters.player_id} options={players.map((p) => ({ value: p.id, label: p.ign }))} onChange={(player_id) => setFilters({ ...filters, player_id })} />
        <Filter label="Opponent" value={filters.opponent_id} options={opponents.map((o) => ({ value: o.id, label: o.name }))} onChange={(opponent_id) => setFilters({ ...filters, opponent_id })} />
      </div>
      {sources.isPending ? (
        <div role="status" className="flex flex-col gap-2">
          <span className="sr-only">Loading files</span>
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} className="h-14 rounded-inner" />
          ))}
        </div>
      ) : sources.isError ? (
        <LoadError what="the files" retry={sources.refetch} />
      ) : !sources.data.length ? (
        <Placeholder
          icon={tab === "audio" ? Mic : Files}
          label={filtered ? "No files match" : tab === "audio" ? "No recordings yet" : "No files yet"}
          description={filtered ? "Try fewer filters" : tab === "audio" ? "Debriefs and voice notes appear here" : "Drop one anywhere to add it"}
        />
      ) : (
        <ul className={cn("flex flex-col divide-y divide-separator transition-opacity", sources.isPlaceholderData && "opacity-60")}>
          {sources.data.map((source) => (
            <FileRow key={source.id} source={source} tab={tab} />
          ))}
        </ul>
      )}
    </Card>
  );
}

/** A labelled drop-down with "All" first. */
export function Filter({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <Select id={id} value={value} options={[{ value: "", label: "All" }, ...options]} onChange={onChange} />
    </Field>
  );
}

const STATUS_COLORS = {
  ready: { background: "--success-tint", text: "--success-text" },
  failed: { background: "--danger-tint", text: "--danger-text" },
  stored: { background: "--blue-tint", text: "--purple-strong" },
};
const WORKING = { background: "--blue-soft", text: "--purple-strong" };

function FileRow({ source, tab }: { source: Source; tab: FileTab }) {
  const open = useSearchParams().get("file") === source.id;
  const stage = stageFor(source.status, source.stage);
  const Icon = KIND_ICONS[source.kind];
  return (
    <li>
      <Link
        href={`?tab=${tab}&file=${source.id}`}
        scroll={false}
        aria-current={open || undefined}
        className={cn(
          "-mx-2 flex items-center gap-3 rounded-[12px] px-2 py-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
          open && "bg-accent",
        )}
      >
        <Icon className="size-5 shrink-0 text-purple" strokeWidth={1.75} aria-hidden />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-medium">{fileName(source)}</span>
          <span className="text-xs text-muted-foreground">{shortDate(localDate(new Date(source.created_at)))}</span>
        </span>
        <Pill colors={STATUS_COLORS[stage as keyof typeof STATUS_COLORS] ?? WORKING}>{STAGE_LABELS[stage]}</Pill>
      </Link>
    </li>
  );
}
