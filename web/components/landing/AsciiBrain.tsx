"use client";

import { useEffect, useRef } from "react";

import { BRAIN_ASPECT, startBrain } from "@/components/landing/brain-renderer";
import { cn } from "@/lib/utils";

/** Decorative: characters assemble into a brain, then shimmer. */
export function AsciiBrain({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (canvasRef.current) return startBrain(canvasRef.current);
  }, []);

  return (
    <div className={cn("w-full", className)} style={{ aspectRatio: BRAIN_ASPECT }} aria-hidden>
      <canvas ref={canvasRef} className="block size-full font-mono" />
    </div>
  );
}
