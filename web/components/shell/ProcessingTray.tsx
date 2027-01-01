"use client";

import {
  AudioLines,
  Check,
  ChevronDown,
  Clapperboard,
  File,
  FileText,
  Image as ImageIcon,
  NotebookPen,
  Play,
  Sheet,
  X,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { useUploads, type UploadRow } from "@/components/shell/UploadProvider";
import { Button } from "@/components/ui/button";
import { isFinalStage, STAGE_LABELS, type SourceKind } from "@/lib/uploads";
import { cn } from "@/lib/utils";

export const KIND_ICONS: Record<SourceKind, LucideIcon> = {
  vod: Clapperboard,
  audio: AudioLines,
  pdf: FileText,
  image: ImageIcon,
  note: NotebookPen,
  sheet: Sheet,
};

function stageText(row: UploadRow): string {
  if (row.duplicate && row.stage === "ready") return "Already in Ryze";
  if (row.stage === "uploading") return `${STAGE_LABELS.uploading} ${row.percent}%`;
  return row.duplicate ? `Already in Ryze · ${STAGE_LABELS[row.stage]}` : STAGE_LABELS[row.stage];
}

function Row({ row }: { row: UploadRow }) {
  const { cancel, dismiss, processStored } = useUploads();
  const Icon = row.kind ? KIND_ICONS[row.kind] : File;
  const working = !isFinalStage(row.stage) && row.stage !== "uploading";
  const removable = row.stage === "ready" || row.stage === "failed";

  return (
    <li className="flex gap-3 rounded-inner px-2 py-2.5">
      <span className="relative flex size-9 shrink-0 items-center justify-center rounded-[12px] bg-muted">
        <Icon className="size-4" strokeWidth={1.75} aria-hidden />
        {row.stage === "ready" && (
          <span className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full bg-purple text-white ring-2 ring-card">
            <Check className="size-2.5" strokeWidth={3} aria-hidden />
          </span>
        )}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="truncate text-sm font-medium" title={row.filename}>
          {row.filename}
        </p>
        <p className={cn("flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums", working && "text-purple-strong")}>
          {working && <span className="size-1.5 animate-pulse rounded-full bg-purple motion-reduce:animate-none" aria-hidden />}
          {stageText(row)}
        </p>
        {row.stage === "uploading" && (
          <div
            role="progressbar"
            aria-label={`Uploading ${row.filename}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={row.percent}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div
              className="h-full rounded-full bg-purple transition-[width] duration-300 ease-glide motion-reduce:transition-none"
              style={{ width: `${row.percent}%` }}
            />
          </div>
        )}
        {row.error && <p className="text-xs text-foreground">{row.error}</p>}
      </div>
      {row.stage === "stored" && (
        <Button
          variant="outline"
          size="sm"
          aria-label={`Process ${row.filename}`}
          onClick={() => void processStored(row.key)}
        >
          <Play aria-hidden />
          Process
        </Button>
      )}
      {(row.stage === "uploading" || removable) && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={removable ? `Remove ${row.filename} from the list` : `Cancel uploading ${row.filename}`}
          onClick={() => (removable ? dismiss(row.key) : cancel(row.key))}
        >
          <X className="size-4" strokeWidth={1.75} aria-hidden />
        </Button>
      )}
    </li>
  );
}

function summary(rows: UploadRow[]): string {
  const active = rows.filter((row) => !isFinalStage(row.stage)).length;
  if (active > 0) return `${active} ${active === 1 ? "file" : "files"} in progress`;
  const stored = rows.filter((row) => row.stage === "stored").length;
  if (stored > 0) return `${stored} ${stored === 1 ? "file stored" : "files stored"}`;
  const failed = rows.filter((row) => row.stage === "failed").length;
  return failed > 0 ? `${failed} failed` : "All done";
}

/** One row per dropped file, with its upload percentage and processing stage. */
export function ProcessingTray() {
  const { rows, clearFinished } = useUploads();
  const [collapsed, setCollapsed] = useState(false);
  const [lastCount, setLastCount] = useState(rows.length);

  // Opens again when new files arrive.
  if (rows.length !== lastCount) {
    setLastCount(rows.length);
    if (rows.length > lastCount) setCollapsed(false);
  }

  if (rows.length === 0) return null;
  const anyFinished = rows.some((row) => row.stage === "ready" || row.stage === "failed");

  return (
    <section
      aria-label="Uploads"
      data-shell
      className="fixed right-4 bottom-24 z-40 flex w-[min(360px,calc(100vw-2rem))] flex-col rounded-card border border-separator bg-card p-2 shadow-card md:right-8 md:bottom-6"
    >
      <header className="flex items-center gap-2 py-1 pr-1 pl-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-medium">Uploads</h2>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {summary(rows)}
          </p>
        </div>
        {anyFinished && !collapsed && (
          <Button variant="ghost" size="sm" className="px-3" onClick={clearFinished}>
            Clear finished
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Show uploads" : "Hide uploads"}
          onClick={() => setCollapsed((value) => !value)}
        >
          <ChevronDown
            className={cn("size-4 transition-transform duration-200 ease-glide", collapsed && "rotate-180")}
            strokeWidth={1.75}
            aria-hidden
          />
        </Button>
      </header>
      {!collapsed && (
        <ul className="mt-1 flex max-h-80 flex-col overflow-y-auto border-t border-separator pt-1">
          {rows.map((row) => (
            <Row key={row.key} row={row} />
          ))}
        </ul>
      )}
    </section>
  );
}
