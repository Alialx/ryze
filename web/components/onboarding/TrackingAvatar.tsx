"use client";

import { useEffect, useRef } from "react";

import { AvatarArt } from "@/components/avatars/AvatarArt";
import { Avatar } from "@/components/ui/avatar";
import { avatarArt } from "@/lib/avatarArt";
import { eyeOffset, lerpPoint, type Point, settled } from "@/lib/eyeTracking";
import { cn } from "@/lib/utils";

/** Share of the remaining distance the eyes cover each frame: higher follows faster */
const SMOOTHING = 0.18;
/** How long the eyes look at a tap before recentring */
const TAP_HOLD_MS = 1200;
const CENTER: Point = { x: 0, y: 0 };

/**
 * The chosen picture, large. A placeholder avatar's eyes follow the pointer anywhere on
 * the screen (or the last tap on touch screens); an uploaded picture just shows.
 */
export function TrackingAvatar({
  src,
  name,
  badge,
  className,
}: {
  /** A placeholder's static path, or the preview URL of an uploaded file */
  src: string | null;
  /** For the initials fallback */
  name: string;
  /** A small circle on the lower right, such as the team being joined */
  badge?: React.ReactNode;
  className?: string;
}) {
  const art = avatarArt(src);
  const frame = useRef<HTMLSpanElement>(null);
  const eyes = useRef<SVGGElement>(null);
  const current = useRef<Point>(CENTER);

  useEffect(() => {
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let target: Point = CENTER;
    let raf = 0;
    let tapTimer: number | undefined;
    let listening = false;

    // Screen pixels to viewBox units, since the art is drawn in a 200 x 200 box.
    function draw(point: Point) {
      const element = eyes.current;
      const box = frame.current?.getBoundingClientRect();
      if (!element || !box?.width) return;
      const scale = 200 / box.width;
      element.setAttribute("transform", `translate(${(point.x * scale).toFixed(2)} ${(point.y * scale).toFixed(2)})`);
    }

    function step() {
      current.current = lerpPoint(current.current, target, SMOOTHING);
      if (settled(current.current, target)) current.current = target;
      draw(current.current);
      raf = current.current === target ? 0 : requestAnimationFrame(step);
    }

    function lookAt(next: Point) {
      target = next;
      if (!raf) raf = requestAnimationFrame(step);
    }

    function toward(x: number, y: number) {
      const box = frame.current?.getBoundingClientRect();
      if (!box) return;
      lookAt(eyeOffset({ x: box.left + box.width / 2, y: box.top + box.height / 2 }, { x, y }));
    }

    function moved(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      toward(event.clientX, event.clientY);
    }

    function tapped(event: PointerEvent) {
      if (event.pointerType !== "touch") return;
      toward(event.clientX, event.clientY);
      window.clearTimeout(tapTimer);
      tapTimer = window.setTimeout(() => lookAt(CENTER), TAP_HOLD_MS);
    }

    function left(event: MouseEvent) {
      if (!event.relatedTarget) lookAt(CENTER);
    }

    function recenter() {
      lookAt(CENTER);
    }

    function start() {
      if (listening) return;
      listening = true;
      window.addEventListener("pointermove", moved, { passive: true });
      window.addEventListener("pointerdown", tapped, { passive: true });
      document.addEventListener("mouseout", left);
      window.addEventListener("blur", recenter);
    }

    function stop() {
      if (!listening) return;
      listening = false;
      window.removeEventListener("pointermove", moved);
      window.removeEventListener("pointerdown", tapped);
      document.removeEventListener("mouseout", left);
      window.removeEventListener("blur", recenter);
    }

    function sync() {
      if (motion.matches) {
        stop();
        cancelAnimationFrame(raf);
        raf = 0;
        window.clearTimeout(tapTimer);
        target = CENTER;
        current.current = CENTER;
        draw(CENTER);
      } else {
        start();
      }
    }

    sync();
    motion.addEventListener("change", sync);
    return () => {
      motion.removeEventListener("change", sync);
      stop();
      cancelAnimationFrame(raf);
      window.clearTimeout(tapTimer);
    };
  }, []);

  // A newly chosen avatar starts where the last one was looking.
  useEffect(() => {
    const element = eyes.current;
    const box = frame.current?.getBoundingClientRect();
    if (!element || !box?.width) return;
    const scale = 200 / box.width;
    element.setAttribute(
      "transform",
      `translate(${(current.current.x * scale).toFixed(2)} ${(current.current.y * scale).toFixed(2)})`,
    );
  }, [art]);

  return (
    <div className={cn("flex justify-center", className)} aria-hidden>
      <span className="relative">
        <span
          ref={frame}
          className="flex size-32 items-center justify-center overflow-hidden rounded-full"
        >
          {art ? <AvatarArt key={art.path} art={art} eyesRef={eyes} /> : <Avatar src={src} name={name || "?"} className="size-32 text-3xl" />}
        </span>
        {badge && <span className="absolute -right-1 -bottom-1">{badge}</span>}
      </span>
    </div>
  );
}
