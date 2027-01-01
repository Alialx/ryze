"use client";

import { Play, X } from "lucide-react";
import Link from "next/link";

import { InsightList, LoadError } from "@/components/cards/InsightCard";
import { Pill } from "@/components/home/parts";
import { Card } from "@/components/Placeholder";
import { formatClock } from "@/components/shell/AskPanel";
import { KIND_ICONS } from "@/components/shell/ProcessingTray";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, localDate, useInsights, usePlayer, useSource, type Source, type SourceDetail } from "@/lib/api";
import { shortDate } from "@/lib/home";
import { APP_ROOT, fileHref } from "@/lib/nav";
import { STAGE_LABELS, stageFor } from "@/lib/uploads";
import { cn } from "@/lib/utils";

const HEADING = "font-sans text-sm font-medium tracking-normal";
const TAG = { background: "--brain-light", text: "--purple-strong" };

export const fileName = (source: Pick<Source, "title" | "filename">) => source.title || source.filename;

/** One file's details, beside the list it was opened from. */
export function FilePanel({ id, tab }: { id: string; tab: string }) {
  return (
    // Stacked under a list on small screens, an opened file would be out of sight, so it goes first
    <Card className="order-first self-start xl:order-none">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg">File details</h2>
        <Link
          href={`?tab=${tab}`}
          scroll={false}
          aria-label="Close file details"
          title="Close"
          className="flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <X className="size-4" strokeWidth={1.75} aria-hidden />
        </Link>
      </div>
      <FileDetails id={id} />
    </Card>
  );
}

function FileDetails({ id }: { id: string }) {
  const source = useSource(id);
  if (source.isPending) return <PanelSkeleton />;
  if (source.isError) {
    const hidden = source.error instanceof ApiError && [404, 422].includes(source.error.status);
    return hidden ? <HiddenFile id={id} /> : <LoadError what="this file" retry={source.refetch} />;
  }
  return <Details source={source.data} refetch={source.refetch} />;
}

function PanelSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">Loading</span>
      <Skeleton className="h-6 w-3/4 rounded-full" />
      <Skeleton className="h-4 w-1/2 rounded-full" />
      <Skeleton className="h-32 rounded-inner" />
    </div>
  );
}

/** Players can't open staff files, but may read the approved cards that came from them. */
function HiddenFile({ id }: { id: string }) {
  const insights = useInsights({ source_id: id });
  if (insights.isPending) return <PanelSkeleton />;
  if (!insights.data?.length) return <p className="text-sm text-muted-foreground">This file isn&apos;t here, or isn&apos;t shared with you.</p>;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">The file itself is for staff. These are the insights shared with the team.</p>
      <InsightList query={insights} empty={{ label: "No insights yet" }} />
    </div>
  );
}

function Details({ source, refetch }: { source: SourceDetail; refetch: () => unknown }) {
  const player = usePlayer(source.player_id ?? "").data;
  const Icon = KIND_ICONS[source.kind];
  const tags = [...(player ? [player.ign] : []), ...source.tags];
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <h3 className="flex items-start gap-2 text-lg">
          <Icon className="mt-1 size-5 shrink-0 text-purple" strokeWidth={1.75} aria-hidden />
          <span className="min-w-0 break-words">{fileName(source)}</span>
        </h3>
        <p className="text-sm text-muted-foreground">
          {STAGE_LABELS[stageFor(source.status, source.stage)]} · {shortDate(localDate(new Date(source.created_at)))}
          {source.event && ` · ${source.event.title}`}
        </p>
        {source.error && <p className="text-sm text-danger-text">{source.error}</p>}
        {source.description && <p className="text-sm break-words">{source.description}</p>}
        {tags.length > 0 && <TagList tags={tags} />}
        {source.kind === "vod" && (
          <Link
            href={`${APP_ROOT}/vods/${source.id}`}
            className="flex w-fit items-center gap-1.5 text-sm font-medium text-purple-strong underline-offset-4 hover:underline"
          >
            <Play className="size-4" strokeWidth={1.75} aria-hidden />
            Open VOD
          </Link>
        )}
      </div>

      <section className="flex flex-col gap-3">
        <h4 className={HEADING}>Insights</h4>
        <InsightList
          query={{
            data: source.insights.map((insight) =>
              // Only VOD cards link anywhere new: their moment in the video
              source.kind === "vod" ? { ...insight, source_kind: source.kind, source_name: fileName(source) } : insight,
            ),
            isPending: false,
            isError: false,
            refetch,
          }}
          empty={{ label: "No insights yet", description: source.status === "stored" ? "This file is stored without processing" : undefined }}
        />
      </section>

      {source.transcript && (
        <details className="group">
          <summary className={cn(HEADING, "cursor-pointer rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none")}>
            Transcript
          </summary>
          <ol className="mt-3 flex max-h-96 flex-col gap-2 overflow-y-auto text-sm" tabIndex={0} aria-label="Transcript">
            {source.transcript.segments.length === 0 && <li className="whitespace-pre-wrap">{source.transcript.text}</li>}
            {source.transcript.segments.map((segment, index) => (
              <li key={index} className="flex gap-3">
                <span className="w-12 shrink-0 font-mono text-xs leading-5 text-muted-foreground">{formatClock(Math.floor(segment.start))}</span>
                <span className="min-w-0 break-words">{segment.text}</span>
              </li>
            ))}
          </ol>
        </details>
      )}

      {source.linked.length > 0 && (
        <section className="flex flex-col gap-1">
          <h4 className={HEADING}>Linked files</h4>
          <FileLinks files={source.linked} />
        </section>
      )}
    </div>
  );
}

function TagList({ tags }: { tags: string[] }) {
  return (
    <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
      {[...new Set(tags)].map((tag) => (
        <li key={tag} className="max-w-full">
          <Pill colors={TAG} className="max-w-full">
            <span className="truncate">{tag}</span>
          </Pill>
        </li>
      ))}
    </ul>
  );
}

function FileLinks({ files }: { files: Source[] }) {
  return (
    <ul className="flex flex-col">
      {files.map((file) => {
        const Icon = KIND_ICONS[file.kind];
        return (
          <li key={file.id}>
            <Link
              href={file.kind === "vod" ? `${APP_ROOT}/vods/${file.id}` : fileHref(file.id)}
              scroll={file.kind === "vod"}
              className="-mx-2 flex items-center gap-2.5 rounded-[12px] px-2 py-2 text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Icon className="size-4 shrink-0 text-purple" strokeWidth={1.75} aria-hidden />
              <span className="truncate">{fileName(file)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
