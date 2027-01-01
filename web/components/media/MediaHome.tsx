"use client";

import { Plus, Presentation } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { PeopleStack } from "@/components/drawing/people";
import { Card, Placeholder } from "@/components/Placeholder";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { FileList } from "@/components/media/FileList";
import { FilePanel } from "@/components/media/FilePanel";
import { VodTiles } from "@/components/media/VodTiles";
import { ApiError, localDate, useBoards, useCreateBoard, useSource } from "@/lib/api";
import type { CanvasSummary } from "@/lib/drawing";
import { shortDate } from "@/lib/home";
import { APP_ROOT } from "@/lib/nav";
import { cn } from "@/lib/utils";

const TABS = [
  { value: "vods", label: "VODs" },
  { value: "boards", label: "Boards" },
  { value: "audio", label: "Audio" },
  { value: "files", label: "Files" },
] as const;

function LoadError({ what }: { what: string }) {
  return (
    <p role="alert" className="text-sm text-muted-foreground">
      Ryze couldn&apos;t load the {what}. Try again in a moment.
    </p>
  );
}

function BoardCard({ board }: { board: CanvasSummary }) {
  return (
    <Link
      href={`${APP_ROOT}/media/boards/${board.id}`}
      className="flex h-full flex-col justify-between gap-6 rounded-card border border-separator bg-card p-5 shadow-card transition-colors hover:border-purple-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
    >
      <span className="font-heading text-lg break-words">{board.name}</span>
      <span className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate text-xs text-muted-foreground">
          {[board.created_by_name, shortDate(localDate(new Date(board.created_at)))].filter(Boolean).join(" · ")}
        </span>
        <PeopleStack people={board.people} />
      </span>
    </Link>
  );
}

function Boards() {
  const boards = useBoards();
  const create = useCreateBoard();
  const router = useRouter();
  const newBoard = () =>
    create.mutate(undefined, {
      onSuccess: (board) => router.push(`${APP_ROOT}/media/boards/${board.id}`),
      onError: (error) =>
        toast(error instanceof ApiError && error.detail ? error.detail : "Ryze couldn't make a board. Try again."),
    });
  return (
    <div className="flex flex-col gap-4">
      <Button size="lg" className="self-start px-4" onClick={newBoard} disabled={create.isPending}>
        <Plus strokeWidth={1.75} aria-hidden />
        New board
      </Button>
      {boards.isPending ? (
        <Skeleton className="h-32 rounded-card" />
      ) : boards.isError ? (
        <LoadError what="boards" />
      ) : boards.data.length === 0 ? (
        <Card>
          <Placeholder icon={Presentation} label="No boards yet" description="Start one to sketch ideas with your team" />
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6">
          {boards.data.map((board) => (
            <li key={board.id}>
              <BoardCard board={board} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Everything the team has saved, in four tabs. ?tab= opens one; ?file= opens a file's details,
 * in the tab its kind belongs to when no tab is named.
 */
export function MediaHome() {
  const params = useSearchParams();
  const file = params.get("file");
  const named = params.get("tab");
  const opened = useSource(named ? "" : (file ?? ""));
  const tab = TABS.find(({ value }) => value === named)?.value ?? (!file ? "vods" : opened.data?.kind === "audio" ? "audio" : "files");

  return (
    <div className="flex flex-col gap-6">
      <SegmentedControl
        label="Media"
        options={TABS}
        value={tab}
        // Kept in the address, without loading the page again, so links and the back button work
        onValueChange={(next) => window.history.pushState(null, "", `?tab=${next}`)}
        className="w-full sm:max-w-lg"
      />
      {opened.isLoading ? (
        <Skeleton className="h-64 rounded-card" />
      ) : tab === "vods" ? (
        <VodTiles />
      ) : tab === "boards" ? (
        <Boards />
      ) : (
        <div className={cn("grid grid-cols-1 gap-4 lg:gap-6", file && "xl:grid-cols-[1fr_400px]")}>
          <FileList key={tab} tab={tab} />
          {file && <FilePanel key={file} id={file} tab={tab} />}
        </div>
      )}
    </div>
  );
}
