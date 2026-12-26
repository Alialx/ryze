"use client";

import { toast } from "sonner";

import { useRenameCanvas, type CanvasKind } from "@/lib/api";
import type { Canvas } from "@/lib/drawing";
import { cn } from "@/lib/utils";

/** A drawing's label or a board's title, saved when you leave the field or press Enter. */
export function CanvasName({
  kind,
  canvas,
  label,
  placeholder,
  className,
}: {
  kind: CanvasKind;
  canvas: Canvas;
  label: string;
  placeholder: string;
  className?: string;
}) {
  const rename = useRenameCanvas(kind);
  return (
    <input
      // A teammate's new name replaces the text
      key={`${canvas.id}:${canvas.name}`}
      aria-label={label}
      placeholder={placeholder}
      defaultValue={canvas.name ?? ""}
      maxLength={120}
      onBlur={(event) => {
        const name = event.target.value.trim();
        if (name === (canvas.name ?? "")) return;
        rename.mutate({ id: canvas.id, name }, { onError: () => toast("Ryze couldn't save the name. Try again.") });
      }}
      onKeyDown={(event) => event.key === "Enter" && !event.nativeEvent.isComposing && event.currentTarget.blur()}
      className={cn(
        "min-w-0 rounded-[12px] bg-transparent outline-none placeholder:text-muted-foreground hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    />
  );
}
