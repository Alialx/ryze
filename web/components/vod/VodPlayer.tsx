"use client";

import { Maximize, Minimize, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, usePlayback } from "@/lib/api";
import { videoTime } from "@/lib/drawing";
import { cn } from "@/lib/utils";

export interface VodPlayerHandle {
  seek: (seconds: number) => void;
  pause: () => void;
}

/**
 * The VOD's video with its own controls, so a drawing can cover the picture without
 * covering them. The frame takes the video's exact shape: no black bars to draw on.
 */
export function VodPlayer({
  ref,
  vodId,
  startAt,
  knownDuration,
  full,
  onToggleFull,
  onSeek,
  onPlay,
  onTime,
  children,
}: {
  ref: React.Ref<VodPlayerHandle>;
  vodId: string;
  startAt: number;
  /** From the file's details, until the video itself loads */
  knownDuration: number | null;
  /** In full screen the picture is as big as fits without cutting anything off */
  full: boolean;
  onToggleFull: () => void;
  /** Someone moved the video with these controls */
  onSeek: (seconds: number) => void;
  onPlay: () => void;
  onTime: (seconds: number) => void;
  /** Drawn over the picture. ready is false when there is no video to draw on. */
  children: (stage: { aspect: number; ready: boolean }) => React.ReactNode;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const playback = usePlayback(vodId);
  const [time, setTime] = useState(startAt);
  const [duration, setDuration] = useState<number | null>(null);
  const [aspect, setAspect] = useState(16 / 9);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [broken, setBroken] = useState(false);
  // The place to return to when the link expires and a new one loads.
  const resume = useRef(startAt);
  const lastRetry = useRef(0);

  function seek(seconds: number) {
    const target = Math.max(0, Math.min(seconds, duration ?? seconds));
    resume.current = target;
    setTime(target);
    if (video.current) video.current.currentTime = target;
  }

  useImperativeHandle(ref, () => ({ seek, pause: () => video.current?.pause() }));

  // Leaving the page can keep it in memory, so stop the sound.
  useEffect(() => {
    const element = video.current;
    return () => element?.pause();
  }, [playback.data?.url]);

  function userSeek(seconds: number) {
    const target = Math.max(0, Math.min(seconds, duration ?? 0));
    seek(target);
    onSeek(target);
  }

  // A link lasts an hour. Try a new one, once a minute at most, before giving up.
  async function onError() {
    if (Date.now() - lastRetry.current < 60_000) {
      setBroken(true);
      return;
    }
    lastRetry.current = Date.now();
    const old = playback.data?.url;
    const next = await playback.refetch();
    // The same link again won't reload by itself, and it has already failed.
    if (next.data?.url === old) setBroken(true);
  }

  const missing = playback.error instanceof ApiError && playback.error.status === 404;
  const problem = missing
    ? "This VOD has no video file. You can still open its saved drawings"
    : playback.isError || broken
      ? "Ryze couldn't play this VOD"
      : null;
  const ready = !problem && duration !== null;
  const length = duration ?? knownDuration ?? 0;

  return (
    <div className={cn("flex flex-col gap-3", full && "landscape:min-h-0 landscape:flex-1")}>
      <div className={cn("grid place-items-center", full && "landscape:min-h-0 landscape:flex-1 landscape:[container-type:size]")}>
        <div
          className="relative overflow-hidden rounded-inner bg-secondary"
          style={{ aspectRatio: aspect, width: full ? `min(100%, 100cqh * ${aspect})` : "100%" }}
        >
          {playback.data && !broken && (
            <video
              ref={video}
              src={playback.data.url}
              muted={muted}
              playsInline
              preload="metadata"
              className="size-full"
              onLoadedMetadata={(event) => {
                const element = event.currentTarget;
                setDuration(element.duration);
                if (element.videoWidth && element.videoHeight) setAspect(element.videoWidth / element.videoHeight);
                element.currentTime = Math.min(resume.current, element.duration);
              }}
              onPlay={() => {
                setPlaying(true);
                onPlay();
              }}
              onPause={() => setPlaying(false)}
              onTimeUpdate={(event) => {
                const element = event.currentTarget;
                // Before the first seek lands, the video reports 0.
                if (element.seeking) return;
                resume.current = element.currentTime;
                setTime(element.currentTime);
                onTime(element.currentTime);
              }}
              onError={() => void onError()}
            />
          )}
          {problem && (
            <div role="alert" className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 p-6 text-center text-sm text-muted-foreground">
              <p>{problem}</p>
              {!missing && (
                <Button
                  variant="outline"
                  size="lg"
                  className="px-4"
                  onClick={() => {
                    setBroken(false);
                    lastRetry.current = Date.now();
                    void playback.refetch();
                  }}
                >
                  Try again
                </Button>
              )}
            </div>
          )}
          {playback.isPending && (
            <p role="status" className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
              Loading the video
            </p>
          )}
          {children({ aspect, ready })}
        </div>
      </div>

      {/* Where the controls are narrow, the position bar gets its own row */}
      <div className="@container">
        <div className="flex flex-wrap items-center gap-1">
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label={playing ? "Pause" : "Play"}
            disabled={!ready}
            onClick={() => (playing ? video.current?.pause() : void video.current?.play().catch(() => {}))}
          >
            {playing ? <Pause strokeWidth={1.75} /> : <Play strokeWidth={1.75} />}
          </Button>
          <Button variant="ghost" size="icon-lg" aria-label="Back 5 seconds" disabled={!ready} onClick={() => userSeek(time - 5)}>
            <RotateCcw strokeWidth={1.75} />
          </Button>
          <Button variant="ghost" size="icon-lg" aria-label="Forward 5 seconds" disabled={!ready} onClick={() => userSeek(time + 5)}>
            <RotateCw strokeWidth={1.75} />
          </Button>
          <input
            type="range"
            aria-label="Position in the video"
            aria-valuetext={`${videoTime(time)} of ${videoTime(length)}`}
            min={0}
            max={Math.max(length, 1)}
            step={1}
            value={Math.min(time, Math.max(length, 1))}
            disabled={!ready}
            onChange={(event) => userSeek(Number(event.target.value))}
            className="order-first mx-2 h-9 min-w-0 basis-full cursor-pointer @lg:order-none @lg:flex-1 accent-purple focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:cursor-default"
          />
          <span className="ml-auto shrink-0 font-mono text-sm text-muted-foreground tabular-nums">
            {videoTime(time)} / {videoTime(length)}
          </span>
          <Button variant="ghost" size="icon-lg" aria-label={muted ? "Unmute" : "Mute"} disabled={!ready} onClick={() => setMuted(!muted)}>
            {muted ? <VolumeX strokeWidth={1.75} /> : <Volume2 strokeWidth={1.75} />}
          </Button>
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label={full ? "Exit full screen" : "Full screen"}
            title={full ? "Exit full screen" : "Full screen"}
            onClick={onToggleFull}
          >
            {full ? <Minimize strokeWidth={1.75} /> : <Maximize strokeWidth={1.75} />}
          </Button>
        </div>
      </div>
    </div>
  );
}
