"use client";

import { Upload } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { Avatar } from "@/components/ui/avatar";
import type { AvatarChoice } from "@/lib/api";
import { IMAGE_ACCEPT, imageProblem, PLACEHOLDER_AVATARS } from "@/lib/avatars";
import { cn } from "@/lib/utils";

/** A local preview URL for a picked file, released when the file changes. */
export function useObjectUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) return;
    const next = URL.createObjectURL(file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL must be made and revoked together
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return file ? url : null;
}

/** Where the chosen picture shows: the preview for an upload, else the placeholder's path. */
export function avatarSrc(choice: AvatarChoice, preview: string | null): string | null {
  return "file" in choice ? preview : choice.path;
}

const TILE =
  "relative flex size-12 items-center justify-center rounded-full outline-none transition-shadow duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card";

/**
 * Upload a picture or choose a placeholder. A radio group: arrow keys move and choose,
 * and the chosen circle gets a --purple ring.
 */
export function AvatarPicker({
  value,
  onChange,
  preview,
  name,
}: {
  value: AvatarChoice;
  onChange: (choice: AvatarChoice) => void;
  /** The preview URL of an uploaded file, from useObjectUrl */
  preview: string | null;
  /** For the initials on the upload tile once a file is chosen */
  name: string;
}) {
  const labelId = useId();
  const errorId = useId();
  const input = useRef<HTMLInputElement>(null);
  const tiles = useRef<(HTMLButtonElement | null)[]>([]);
  const [file, setFile] = useState<File | null>("file" in value ? value.file : null);
  const [error, setError] = useState<string | null>(null);

  const options: ("upload" | string)[] = ["upload", ...PLACEHOLDER_AVATARS];
  const selected = "file" in value ? 0 : Math.max(0, options.indexOf(value.path));

  function choose(index: number) {
    const option = options[index];
    if (option === "upload") {
      if (file) onChange({ file });
      else input.current?.click();
    } else {
      onChange({ path: option });
    }
  }

  function keyDown(event: React.KeyboardEvent, index: number) {
    const moves: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };
    let next: number | null = null;
    if (event.key in moves) next = (index + moves[event.key] + options.length) % options.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = options.length - 1;
    if (next === null) return;
    event.preventDefault();
    tiles.current[next]?.focus();
    // Moving onto Upload doesn't open the file picker; Enter or Space does.
    if (options[next] !== "upload" || file) choose(next);
  }

  function picked(event: React.ChangeEvent<HTMLInputElement>) {
    const next = event.target.files?.[0];
    event.target.value = ""; // so picking the same file again still fires
    if (!next) return;
    const problem = imageProblem(next);
    setError(problem);
    if (problem) return;
    setFile(next);
    onChange({ file: next });
  }

  return (
    <div className="flex flex-col gap-2">
      <p id={labelId} className="text-sm font-medium">
        Profile picture
      </p>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={error ? errorId : undefined}
        className="grid grid-cols-5 justify-items-center gap-2"
      >
        {options.map((option, index) => {
          const isSelected = index === selected;
          return (
            <button
              key={option}
              ref={(element) => {
                tiles.current[index] = element;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={option === "upload" ? (file ? "Your uploaded picture" : "Upload a picture") : `Placeholder ${index}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => (option === "upload" && isSelected ? input.current?.click() : choose(index))}
              onKeyDown={(event) => keyDown(event, index)}
              className={cn(TILE, isSelected && "ring-[3px] ring-purple ring-offset-2 ring-offset-card")}
            >
              {option === "upload" ? (
                file ? (
                  <Avatar src={preview} name={name} className="size-12" />
                ) : (
                  <span className="flex size-12 items-center justify-center rounded-full border border-dashed border-border bg-surface-subtle text-purple-strong">
                    <Upload className="size-5" strokeWidth={1.75} aria-hidden />
                  </span>
                )
              ) : (
                <Avatar src={option} name="" className="size-12" />
              )}
            </button>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">PNG, JPEG or WebP, up to 2 MB.</p>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-purple-strong">
          {error}
        </p>
      )}
      <input ref={input} type="file" accept={IMAGE_ACCEPT} hidden onChange={picked} />
    </div>
  );
}
