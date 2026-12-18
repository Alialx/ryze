"use client";

import { useEffect, useRef } from "react";

import { BRAIN_ASPECT, startBrain, startWave } from "@/components/landing/brain-renderer";
import { cn } from "@/lib/utils";

/**
 * Decorative ASCII art. "brain": characters assemble into a brain, then shimmer (landing page).
 * "wave": a compact, slow wave that fills its box (the Up next card on Home).
 */
export function AsciiBrain({ className, variant = "brain" }: { className?: string; variant?: "brain" | "wave" }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    return variant === "wave" ? startWave(canvasRef.current) : startBrain(canvasRef.current);
  }, [variant]);

  return (
    <div
      className={cn("w-full", className)}
      style={variant === "brain" ? { aspectRatio: BRAIN_ASPECT } : undefined}
      aria-hidden
    >
      <canvas ref={canvasRef} className="block size-full font-mono" />
    </div>
  );
}
