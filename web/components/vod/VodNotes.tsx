"use client";

import { MoreHorizontal } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { DeleteCanvasDialog } from "@/components/drawing/DeleteCanvas";
import { PeopleStack } from "@/components/drawing/people";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useDrawings, useRenameCanvas } from "@/lib/api";
import { videoTime, type CanvasSummary } from "@/lib/drawing";
import { cn } from "@/lib/utils";

/** One saved drawing. Double-click its name, or use the menu, to rename it in place. */
function NoteRow({
  drawing,
  active,
  canDelete,
  onOpen,
  onDeleted,
}: {
  drawing: CanvasSummary;
  active: boolean;
  canDelete: boolean;
  onOpen: () => void;
  onDeleted: () => void;
}) {
  const rename = useRenameCanvas("drawings");
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const row = useRef<HTMLButtonElement>(null);
  const cancelled = useRef(false);
  // The new name shows while it saves
  const name = (rename.isPending ? rename.variables.name : drawing.name) || null;
  const label = name ?? "Untitled drawing";
  const time = <span className="font-mono text-purple tabular-nums">{videoTime(drawing.seconds ?? 0)}</span>;

  function edit() {
    cancelled.current = false;
    setEditing(true);
  }

  function finish(value: string) {
    setEditing(false);
    const next = value.trim();
    if (cancelled.current || next === (name ?? "")) return;
    rename.mutate({ id: drawing.id, name: next }, { onError: () => toast("Ryze couldn't save the name. Try again.") });
  }

  return (
    <li className={cn("flex items-center gap-1 rounded-[12px] pr-1 transition-colors hover:bg-accent", active && "bg-accent")}>
      {editing ? (
        <div className="flex min-w-0 flex-1 items-center gap-3 py-1.5 pl-3 text-sm">
          {time}
          <input
            ref={field}
            autoFocus
            aria-label="Drawing name"
            placeholder="Untitled drawing"
            defaultValue={name ?? ""}
            maxLength={120}
            onFocus={(event) => event.target.select()}
            onBlur={(event) => finish(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
              cancelled.current = event.key === "Escape";
              event.currentTarget.blur();
              requestAnimationFrame(() => row.current?.focus());
            }}
            className="h-9 min-w-0 flex-1 rounded-[10px] border border-input bg-card px-2.5 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      ) : (
        <button
          ref={row}
          type="button"
          aria-current={active ? "true" : undefined}
          title="Double-click to rename"
          onClick={onOpen}
          onDoubleClick={edit}
          className="flex min-w-0 flex-1 touch-manipulation items-center gap-3 rounded-[12px] py-2.5 pl-3 text-left text-sm select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
        >
          {time}
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 break-words">{label}</span>
            {drawing.created_by_name && (
              <span className="block truncate text-xs text-muted-foreground">Started by {drawing.created_by_name}</span>
            )}
          </span>
          <PeopleStack people={drawing.people} />
        </button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`More for "${label}"`} />}>
          <MoreHorizontal className="size-4" strokeWidth={1.75} />
        </DropdownMenuTrigger>
        {/* Rename puts the cursor in the name; otherwise focus goes back to the menu button */}
        <DropdownMenuContent align="end" finalFocus={() => field.current ?? true}>
          <DropdownMenuItem onClick={edit}>Rename</DropdownMenuItem>
          {canDelete && <DropdownMenuItem onClick={() => setDeleting(true)}>Delete</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteCanvasDialog kind="drawings" id={drawing.id} open={deleting} onOpenChange={setDeleting} onDeleted={onDeleted} />
    </li>
  );
}

/** This VOD's saved drawings in time order. Teammates' new ones appear within about 15 seconds. */
export function VodNotes({
  vodId,
  activeId,
  full,
  canDelete,
  onOpen,
  onDeleted,
}: {
  vodId: string;
  activeId: string | null;
  /** In full screen the list fills the panel and scrolls inside it */
  full: boolean;
  canDelete: (drawing: CanvasSummary) => boolean;
  onOpen: (drawing: CanvasSummary) => void;
  onDeleted: (id: string) => void;
}) {
  const drawings = useDrawings(vodId);
  return (
    <section
      aria-labelledby="vod-notes"
      className={cn(
        "flex flex-col gap-3 rounded-card border border-separator bg-card p-4 text-card-foreground shadow-card",
        full && "min-h-0 flex-1",
      )}
    >
      <h2 id="vod-notes" className="px-1 text-lg">
        Notes
      </h2>
      {drawings.isPending ? (
        <Skeleton className="h-12 rounded-[12px]" />
      ) : drawings.isError ? (
        <p role="alert" className="px-1 text-sm text-muted-foreground">
          Ryze couldn&apos;t load the notes. Try again in a moment.
        </p>
      ) : drawings.data.length === 0 ? (
        <p className="px-1 text-sm text-muted-foreground">No notes yet. Pause the video and draw on it to add one</p>
      ) : (
        <ul className={cn("flex flex-col gap-1 overflow-y-auto overscroll-contain", full ? "min-h-0 flex-1" : "max-h-[28rem]")}>
          {drawings.data.map((drawing) => (
            <NoteRow
              key={drawing.id}
              drawing={drawing}
              active={drawing.id === activeId}
              canDelete={canDelete(drawing)}
              onOpen={() => onOpen(drawing)}
              onDeleted={() => onDeleted(drawing.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
