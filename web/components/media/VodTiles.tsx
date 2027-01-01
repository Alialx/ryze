"use client";

import { Clapperboard } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Pill } from "@/components/home/parts";
import { Placeholder } from "@/components/Placeholder";
import { Skeleton } from "@/components/ui/skeleton";
import { localDate, usePlayback, useVods, type Vod } from "@/lib/api";
import { videoTime } from "@/lib/drawing";
import { shortDate } from "@/lib/home";
import { APP_ROOT } from "@/lib/nav";
import { cn } from "@/lib/utils";

const GRID = "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-6 xl:grid-cols-4";

/** For a VOD whose thumbnail isn't saved yet: the browser takes the same still from the video itself, which is slower. */
function Still({ vodId }: { vodId: string }) {
  const playback = usePlayback(vodId);
  const [shown, setShown] = useState(false);
  if (!playback.data) return null;
  return (
    <video
      src={playback.data.url}
      muted
      playsInline
      disablePictureInPicture
      preload="metadata"
      tabIndex={-1}
      aria-hidden
      className={cn("pointer-events-none absolute inset-0 size-full object-cover transition-opacity duration-300", !shown && "opacity-0")}
      onLoadedMetadata={(event) => {
        const { duration } = event.currentTarget;
        event.currentTarget.currentTime = Number.isFinite(duration) ? duration / 5 : 0;
      }}
      onSeeked={() => setShown(true)}
      onError={() => setShown(false)}
    />
  );
}

/** The tile's picture: the saved thumbnail, or a still from the video. With neither, an icon shows. */
function Thumbnail({ vod }: { vod: Vod }) {
  const frame = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [broken, setBroken] = useState(false);
  const saved = broken ? null : vod.thumbnail_url;
  useEffect(() => {
    if (saved) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: "200px" },
    );
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, [saved]);
  return (
    <div ref={frame} className="relative flex aspect-video items-center justify-center overflow-hidden bg-brain-light">
      <Clapperboard className="size-8 text-purple" strokeWidth={1.5} aria-hidden />
      {saved ? (
        <Image src={saved} alt="" fill unoptimized className="object-cover" onError={() => setBroken(true)} />
      ) : (
        near && <Still vodId={vod.id} />
      )}
      {vod.duration_seconds !== null && (
        <span className="absolute right-2 bottom-2 rounded-full bg-black px-2 py-0.5 font-mono text-xs text-white tabular-nums">
          <span className="sr-only">Length </span>
          {videoTime(vod.duration_seconds)}
        </span>
      )}
    </div>
  );
}

function VodTile({ vod }: { vod: Vod }) {
  const count = vod.drawing_count ?? 0;
  return (
    <li className="relative flex flex-col overflow-hidden rounded-card border border-separator bg-card text-card-foreground shadow-card transition-colors focus-within:border-purple-soft hover:border-purple-soft">
      <Thumbnail vod={vod} />
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <h2 className="font-sans text-sm font-medium tracking-normal">
          {/* The link covers the whole tile */}
          <Link
            href={`${APP_ROOT}/vods/${vod.id}?mode=draw`}
            title={vod.title ?? vod.filename}
            className="line-clamp-2 break-words outline-none after:absolute after:inset-0 after:rounded-card focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
          >
            {vod.title ?? vod.filename}
          </Link>
        </h2>
        <p className="text-xs text-muted-foreground">
          {shortDate(localDate(new Date(vod.created_at)))}
          {count > 0 && ` · ${count} ${count === 1 ? "note" : "notes"}`}
        </p>
        {vod.description && <p className="line-clamp-2 text-sm break-words text-muted-foreground">{vod.description}</p>}
        {!!vod.tags?.length && (
          <ul aria-label="Tags" className="mt-auto flex flex-wrap gap-1.5 pt-1.5">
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
    </li>
  );
}

/** Every uploaded VOD as a tile with a still from it. A VOD's drawings are inside it, under Notes. */
export function VodTiles() {
  const vods = useVods();
  if (vods.isPending) {
    return (
      <div className={GRID}>
        {[0, 1, 2].map((n) => (
          <Skeleton key={n} className="h-64 rounded-card" />
        ))}
      </div>
    );
  }
  if (vods.isError) {
    return (
      <p role="alert" className="text-sm text-muted-foreground">
        Ryze couldn&apos;t load the VODs. Try again in a moment.
      </p>
    );
  }
  if (vods.data.length === 0) {
    return <Placeholder icon={Clapperboard} label="No VODs yet" description="Once a coach uploads one, you can draw on it here" />;
  }
  return (
    <ul aria-label="VODs" className={GRID}>
      {vods.data.map((vod) => (
        <VodTile key={vod.id} vod={vod} />
      ))}
    </ul>
  );
}
