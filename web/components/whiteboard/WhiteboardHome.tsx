"use client";

import { Plus, Presentation } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { PeopleStack } from "@/components/drawing/people";
import { Card, Placeholder } from "@/components/Placeholder";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { VodTiles } from "@/components/whiteboard/VodTiles";
import { ApiError, localDate, useBoards, useCreateBoard } from "@/lib/api";
import type { CanvasSummary } from "@/lib/drawing";
import { shortDate } from "@/lib/home";
import { APP_ROOT } from "@/lib/nav";

const TABS = [
  { value: "vods", label: "VODs" },
  { value: "boards", label: "Boards" },
];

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
      href={`${APP_ROOT}/whiteboard/boards/${board.id}`}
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
      onSuccess: (board) => router.push(`${APP_ROOT}/whiteboard/boards/${board.id}`),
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

/** Two tabs: the VODs to draw on, and blank boards. ?tab=boards opens the second. */
export function WhiteboardHome() {
  const [tab, setTab] = useState(useSearchParams().get("tab") === "boards" ? "boards" : "vods");
  return (
    <div className="flex flex-col gap-6">
      <SegmentedControl label="Whiteboard" options={TABS} defaultValue={tab} onValueChange={setTab} className="w-full sm:max-w-sm" />
      {tab === "vods" ? <VodTiles /> : <Boards />}
    </div>
  );
}
