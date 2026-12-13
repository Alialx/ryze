"use client";

import { useEffect, useRef } from "react";

/** Plays only while on screen. With reduced motion it waits for the viewer to press play. */
export function DemoVideo({ src }: { src: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        // play() rejects if the browser blocks it; the controls still work.
        if (entry.isIntersecting) void video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0.25 },
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return (
    <video
      ref={videoRef}
      src={src}
      className="aspect-video w-full rounded-card bg-secondary object-cover"
      aria-label="Ryze product demo"
      preload="none"
      controls
      loop
      muted
      playsInline
    />
  );
}
