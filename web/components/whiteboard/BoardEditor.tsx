"use client";

import { ArrowLeft, ClipboardPaste, Maximize, Minimize } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";

import { CanvasName } from "@/components/drawing/CanvasName";
import { DeleteCanvas } from "@/components/drawing/DeleteCanvas";
import { DrawingSurface } from "@/components/drawing/DrawingSurface";
import { DrawingToolbar, ToolButton, ToolDivider, useDrawingTools } from "@/components/drawing/DrawingToolbar";
import { useCanvas } from "@/components/drawing/useCanvas";
import { useFullscreen } from "@/components/drawing/useFullscreen";
import { Skeleton } from "@/components/ui/skeleton";
import { BoardImage } from "@/components/whiteboard/BoardImage";
import { api, useMe } from "@/lib/api";
import { pasteContent, prepareImage, readClipboard } from "@/lib/clipboard";
import { MAX_TEXT, placeImage, toFraction, type Point } from "@/lib/drawing";
import { APP_ROOT } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";
import { cn } from "@/lib/utils";

const BOARDS_PATH = `${APP_ROOT}/whiteboard?tab=boards`;
const ASPECT = 16 / 9;

/** A blank board: the whole team draws on it and sees each other's shapes live. */
export function BoardEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const me = useMe().data;
  const { manage } = useMemberRole();
  const [tools, setTools] = useDrawingTools("board");
  const board = useCanvas({
    kind: "boards",
    id,
    onDeleted: () => {
      toast("That board was deleted, or isn't in your team");
      router.replace(BOARDS_PATH);
    },
  });

  const [full, toggleFull] = useFullscreen();
  const pointer = useRef<Point | null>(null);
  // Your own pictures show from this browser, straight away and without loading them back.
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const urls = useRef<string[]>([]);
  useEffect(
    () => () => {
      urls.current.forEach((url) => URL.revokeObjectURL(url));
      urls.current = [];
      setPreviews({});
    },
    [],
  );

  /** Pasted things go where the pointer is, or in the middle. */
  async function paste({ images, text }: { images: File[]; text: string }) {
    const at: Point = pointer.current ?? [0.5, 0.5];
    setTools({ tool: "move" }); // so it can be dragged into place
    if (text) {
      if (text.length > MAX_TEXT) toast(`Only the first ${MAX_TEXT} characters fit in a note`);
      board.add({ id: crypto.randomUUID(), type: "text", color: tools.color, x: at[0], y: at[1], text: text.slice(0, MAX_TEXT) });
    }
    for (const [n, file] of images.entries()) {
      let picture;
      try {
        picture = await prepareImage(file);
      } catch {
        toast("Ryze couldn't read that picture");
        continue;
      }
      const id = crypto.randomUUID();
      const url = URL.createObjectURL(picture.blob);
      urls.current.push(url);
      setPreviews((current) => ({ ...current, [id]: url }));
      const place = placeImage(picture.width, picture.height, [at[0] + n * 0.03, at[1] + n * 0.03], ASPECT);
      const shape = { id, type: "image" as const, color: "black" as const, ...place };
      const { blob } = picture;
      board.add(shape, (boardId) => api.addBoardImage(boardId, shape, blob));
    }
  }

  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    const typing = event.target instanceof HTMLElement && event.target.closest("input, textarea, [contenteditable]");
    if (typing || !event.clipboardData || !board.canvas || document.querySelector("[role=dialog]")) return;
    const content = pasteContent(Array.from(event.clipboardData.files), event.clipboardData.getData("text/plain"));
    if (!content.text && content.images.length === 0) return;
    event.preventDefault();
    void paste(content);
  });
  useEffect(() => {
    const listener = (event: ClipboardEvent) => onPaste(event);
    window.addEventListener("paste", listener);
    return () => window.removeEventListener("paste", listener);
  }, []);

  async function pasteButton() {
    let content;
    try {
      content = await readClipboard();
    } catch {
      toast("Your browser didn't allow that. Press Ctrl V or ⌘V to paste");
      return;
    }
    if (content.text || content.images.length > 0) void paste(content);
    else toast("Copy a picture or some text first");
  }

  return (
    <div
      data-fullscreen={full || undefined}
      className={full ? "fixed inset-0 z-[45] flex flex-row-reverse gap-3 bg-background p-3" : "flex flex-col gap-4"}
    >
      <div className={cn("mt-4 flex min-h-14 items-center gap-2", full && "hidden")}>
        <Link
          href={BOARDS_PATH}
          aria-label="Back to boards"
          className="flex size-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ArrowLeft className="size-5" strokeWidth={1.75} aria-hidden />
        </Link>
        {board.canvas ? (
          <>
            <h1 className="sr-only">{board.canvas.name}</h1>
            <CanvasName
              kind="boards"
              canvas={board.canvas}
              label="Board title"
              placeholder="Untitled board"
              className="h-14 flex-1 scroll-mt-28 px-4 font-heading text-2xl font-medium tracking-tight focus-visible:ring-inset sm:text-3xl"
            />
            {(manage || board.canvas.created_by === me?.user_id) && (
              <DeleteCanvas kind="boards" id={id} onDeleted={() => router.replace(BOARDS_PATH)} />
            )}
          </>
        ) : (
          <h1 className="text-2xl sm:text-3xl">Board</h1>
        )}
      </div>
      <div className={full ? "flex max-h-full self-center" : "self-start"}>
        <DrawingToolbar surface="board" vertical={full} tools={tools} onChange={setTools} undo={board.undo}>
          <ToolDivider />
          <ToolButton label="Paste" disabled={!board.canvas} onClick={() => void pasteButton()}>
            <ClipboardPaste className="size-[18px]" strokeWidth={1.75} aria-hidden />
          </ToolButton>
          <ToolButton label={full ? "Exit full screen" : "Full screen"} onClick={toggleFull}>
            {full ? (
              <Minimize className="size-[18px]" strokeWidth={1.75} aria-hidden />
            ) : (
              <Maximize className="size-[18px]" strokeWidth={1.75} aria-hidden />
            )}
          </ToolButton>
        </DrawingToolbar>
      </div>
      {board.failed ? (
        <p role="alert" className="flex-1 text-sm text-purple-strong">
          Ryze couldn&apos;t open this board. Reload the page to try again.
        </p>
      ) : board.loading ? (
        <Skeleton className={cn("aspect-video rounded-inner", full && "flex-1 self-center")} />
      ) : (
        <div className={cn("grid place-items-center", full && "min-w-0 flex-1 [container-type:size]")}>
          <div
            className="relative aspect-video rounded-inner border border-separator bg-white shadow-card"
            style={{ width: full ? `min(100%, 100cqh * ${ASPECT})` : "100%" }}
            onPointerMove={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              pointer.current = [toFraction(event.clientX, rect.left, rect.width), toFraction(event.clientY, rect.top, rect.height)];
            }}
            onPointerLeave={() => (pointer.current = null)}
          >
            <DrawingSurface
              surface="board"
              aspect={ASPECT}
              shapes={board.shapes}
              tools={tools}
              enabled
              arrived={board.arrived}
              canErase={(shape) => manage || (!!me && shape.author_id === me.user_id)}
              onAdd={(shape) => board.add(shape)}
              onMove={board.move}
              onErase={board.erase}
              renderImage={(shapeId) => <BoardImage boardId={id} shapeId={shapeId} preview={previews[shapeId]} />}
            />
          </div>
        </div>
      )}
    </div>
  );
}
