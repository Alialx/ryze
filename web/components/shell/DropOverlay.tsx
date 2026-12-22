"use client";

import { Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useUploads } from "@/components/shell/UploadProvider";
import { useMemberRole } from "@/lib/session";

function hasFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes("Files") ?? false;
}

/** Files in a drop, leaving out folders, which can't be uploaded. */
function droppedFiles(data: DataTransfer): { files: File[]; folders: number } {
  const files: File[] = [];
  let folders = 0;
  for (const item of Array.from(data.items)) {
    if (item.kind !== "file") continue;
    if (item.webkitGetAsEntry?.()?.isDirectory) {
      folders++;
      continue;
    }
    const file = item.getAsFile();
    if (file) files.push(file);
  }
  return { files, folders };
}

/** Dragging files anywhere in the app shows a full-page target; dropping uploads them. */
export function DropOverlay() {
  const { addFiles } = useUploads();
  const role = useMemberRole().uploads;
  const [active, setActive] = useState(false);
  const depth = useRef(0);

  useEffect(() => {
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth.current++;
      setActive(true);
    };
    const over = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault(); // allows the drop
      if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
    };
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setActive(false);
    };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event) || !event.dataTransfer) return;
      event.preventDefault(); // stops the browser opening the file
      depth.current = 0;
      setActive(false);
      const { files, folders } = droppedFiles(event.dataTransfer);
      if (folders > 0) toast("Folders can't be uploaded", { description: "Drop the files inside instead" });
      addFiles(files);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [addFiles]);

  if (!active) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center bg-bg/80 p-6 backdrop-blur-sm">
      <div className="flex w-full max-w-lg flex-col items-center gap-3 rounded-card border-2 border-dashed border-purple bg-card px-8 py-12 text-center shadow-card">
        <span className="flex size-12 items-center justify-center rounded-full bg-purple-tint text-purple-strong">
          <Upload className="size-5" strokeWidth={1.75} aria-hidden />
        </span>
        <p className="font-heading text-2xl font-medium">Drop files to add them to Ryze</p>
        <p className="text-sm text-muted-foreground">
          {role === "coach"
            ? "VODs, audio, PDFs, images, notes and spreadsheets"
            : "Audio, images and notes about you"}
        </p>
      </div>
    </div>
  );
}
