"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ListVideo, PenTool } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { use, useRef, useState } from "react";
import { toast } from "sonner";

import { DrawingSurface } from "@/components/drawing/DrawingSurface";
import { DrawingToolbar, ToolDivider, useDrawingTools, type DrawingTools } from "@/components/drawing/DrawingToolbar";
import { useCanvas } from "@/components/drawing/useCanvas";
import { Pill } from "@/components/home/parts";
import { Placeholder } from "@/components/Placeholder";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useFullscreen } from "@/components/drawing/useFullscreen";
import { VodNotes } from "@/components/vod/VodNotes";
import { VodPlayer, type VodPlayerHandle } from "@/components/vod/VodPlayer";
import { api, localDate, queryKeys, useDrawings, useMe, useVods } from "@/lib/api";
import { videoTime, type CanvasSummary } from "@/lib/drawing";
import { shortDate } from "@/lib/home";
import { APP_ROOT } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";
import { cn } from "@/lib/utils";

const PHASES = [
  { value: "draft", label: "Draft" },
  { value: "early", label: "Early" },
  { value: "mid", label: "Mid" },
  { value: "late", label: "Late" },
];

/** Reads ?t=seconds, ?drawing=id and ?mode=draw. A new link starts the screen afresh. */
export function VodReview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const search = useSearchParams();
  const t = Number(search.get("t"));
  return (
    <Review
      key={`${id}?${search}`}
      vodId={id}
      startAt={Number.isFinite(t) && t > 0 ? Math.floor(t) : 0}
      startDrawing={search.get("mode") === "draw"}
      startWith={search.get("drawing")}
    />
  );
}

function Review({
  vodId,
  startAt,
  startDrawing,
  startWith,
}: {
  vodId: string;
  startAt: number;
  startDrawing: boolean;
  startWith: string | null;
}) {
  const player = useRef<VodPlayerHandle>(null);
  const time = useRef(startAt);
  const queryClient = useQueryClient();
  const me = useMe().data;
  const { manage } = useMemberRole();
  const vod = useVods().data?.find((v) => v.id === vodId);
  const [tools, setTools] = useDrawingTools("vod");
  const [drawing, setDrawing] = useState(startDrawing);
  const [full, toggleFull] = useFullscreen();
  // Drawings are saved by whole second, so the video is moved to one while drawing.
  const [second, setSecond] = useState(startAt);
  const [picked, setPicked] = useState<string | null>(startWith);
  const drawings = useDrawings(vodId, drawing && !picked ? second : null).data;

  // While drawing, a teammate's drawing of this same second is joined instead of starting another.
  const activeId = picked ?? (drawing ? (drawings?.find((d) => d.seconds === second)?.id ?? null) : null);

  const refresh = () =>
    Promise.all([queryKeys.allDrawings, queryKeys.vods].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  const canvas = useCanvas({
    kind: "drawings",
    id: activeId,
    newKey: `${vodId}@${second}`,
    create: (shape) => api.createDrawing(vodId, second, shape),
    onCreated: (made, key) => {
      if (key === `${vodId}@${second}`) setPicked(made.id);
      void refresh();
    },
    onDeleted: (id) => {
      forget(id);
      toast("That drawing was deleted");
    },
  });

  function forget(id: string) {
    queryClient.setQueryData<CanvasSummary[]>(queryKeys.drawings(vodId), (list) => list?.filter((d) => d.id !== id));
    setPicked((current) => (current === id ? null : current));
    void refresh();
  }

  function moveTo(seconds: number) {
    const whole = Math.max(0, Math.floor(seconds + 0.05)); // videos can stop just short of the second
    player.current?.seek(whole);
    time.current = whole;
    setSecond(whole);
  }

  function startDraw() {
    player.current?.pause();
    if (!picked) moveTo(time.current);
    setDrawing(true);
  }

  function open(saved: CanvasSummary) {
    player.current?.pause();
    moveTo(saved.seconds ?? 0);
    setPicked(saved.id);
  }

  const stopDraw = () => setDrawing(false);

  // Full screen always shows the tools; picking one that draws starts drawing.
  function changeTools(changes: Partial<DrawingTools>) {
    setTools(changes);
    if (!drawing && changes.tool && changes.tool !== "select") startDraw();
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="mt-2 flex items-start gap-2">
        <Link
          href={`${APP_ROOT}/whiteboard`}
          aria-label="Back to VODs"
          title="Back to VODs"
          className="-ml-2 flex size-9 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:size-10"
        >
          <ArrowLeft className="size-5" strokeWidth={1.75} aria-hidden />
        </Link>
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="text-2xl break-words sm:text-3xl">{vod ? (vod.title ?? vod.filename) : "VOD review"}</h1>
          {vod && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
              <p>Uploaded {shortDate(localDate(new Date(vod.created_at)))}</p>
              {!!vod.tags?.length && (
                <ul aria-label="Tags" className="flex min-w-0 flex-wrap gap-1.5">
                  {vod.tags.map((tag) => (
                    <li key={tag} className="max-w-full">
                      <Pill colors={{ background: "--brain-light", text: "--purple-strong" }} className="max-w-full">
                        <span className="truncate">{tag}</span>
                      </Pill>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </header>

      {/* The same elements in both layouts, so the video keeps playing when it goes full screen */}
      <div
        data-fullscreen={full || undefined}
        className={
          full
            ? "fixed inset-0 z-[45] grid grid-cols-[minmax(0,1fr)_auto] grid-rows-[auto_minmax(0,1fr)] gap-3 bg-background p-3 landscape:grid-cols-[minmax(0,1fr)_auto_clamp(200px,28vw,360px)] landscape:grid-rows-[minmax(0,1fr)]"
            : "grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]"
        }
      >
        <div className={cn("flex min-w-0 flex-col gap-4", full && "col-span-2 landscape:col-span-1 landscape:min-h-0")}>
          <div
            className={cn(
              "flex flex-col gap-3 rounded-card border border-separator bg-card p-3 text-card-foreground shadow-card",
              full ? "landscape:min-h-0 landscape:flex-1" : "sm:p-4",
            )}
          >
            <VodPlayer
              ref={player}
              vodId={vodId}
              startAt={startAt}
              knownDuration={vod?.duration_seconds ?? null}
              full={full}
              onToggleFull={toggleFull}
              onTime={(seconds) => (time.current = seconds)}
              onSeek={(seconds) => {
                time.current = seconds;
                setPicked(null);
                if (drawing) moveTo(seconds);
              }}
              // A drawing belongs to one still frame, so playing puts it away.
              onPlay={() => {
                setPicked(null);
                stopDraw();
              }}
            >
              {({ aspect, ready }) => (
                <>
                  {(activeId || (drawing && ready)) && (
                    <DrawingSurface
                      surface="vod"
                      aspect={aspect}
                      shapes={canvas.shapes}
                      tools={tools}
                      enabled={drawing}
                      arrived={canvas.arrived}
                      canErase={(shape) => manage || (!!me && shape.author_id === me.user_id)}
                      onAdd={(shape) => canvas.add(shape)}
                      onMove={canvas.move}
                      onErase={canvas.erase}
                    />
                  )}
                  {canvas.failed && (
                    <p role="alert" className="absolute inset-x-0 top-0 bg-card p-3 text-center text-sm">
                      Ryze couldn&apos;t open this drawing. Reload the page to try again
                    </p>
                  )}
                </>
              )}
            </VodPlayer>

            {full ? null : drawing ? (
              <DrawingToolbar surface="vod" tools={tools} onChange={changeTools} undo={canvas.undo}>
                <span className="ml-auto flex items-center gap-3 pl-2">
                  <span className="font-mono text-sm text-muted-foreground tabular-nums">{videoTime(second)}</span>
                  <Button size="lg" className="px-4" onClick={stopDraw}>
                    Done
                  </Button>
                </span>
              </DrawingToolbar>
            ) : (
              <Button size="lg" className="self-start px-4" onClick={startDraw}>
                <PenTool strokeWidth={1.75} aria-hidden />
                Draw
              </Button>
            )}
          </div>

          <div className={full ? "hidden" : "flex flex-col gap-4"}>
            <SegmentedControl label="Game phase" options={PHASES} defaultValue="draft" className="sm:max-w-md" />
            <Placeholder label="Timeline" description="Event and note markers" className="min-h-24 py-5" />
          </div>
        </div>
        {/* On the right: beside the video, or beside Notes on an upright screen */}
        {full && (
          <div className="order-last flex min-h-0 items-center landscape:order-none">
            <DrawingToolbar
              surface="vod"
              vertical
              className="portrait:grid-cols-2"
              tools={drawing ? tools : { ...tools, tool: "select" }}
              onChange={changeTools}
              undo={canvas.undo}
            >
              {drawing && (
                <>
                  <ToolDivider />
                  <span className="col-span-full font-mono text-xs text-muted-foreground tabular-nums">{videoTime(second)}</span>
                  <Button size="lg" className="col-span-full px-3" onClick={stopDraw}>
                    Done
                  </Button>
                </>
              )}
            </DrawingToolbar>
          </div>
        )}
        <div className={cn("flex min-w-0 flex-col gap-4", full && "min-h-0")}>
          <VodNotes
            vodId={vodId}
            activeId={activeId}
            full={full}
            open={canvas.canvas}
            canManage={(saved) => manage || (!!me && saved.created_by === me.user_id)}
            onOpen={open}
            onSaveDetails={async (changes) => {
              await canvas.saveDetails(changes);
              void refresh();
            }}
            onDeleted={forget}
          />
          {!full && <Placeholder icon={ListVideo} label="Events" description="Game events in order" />}
        </div>
      </div>
    </div>
  );
}
