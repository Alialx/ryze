"use client";

import { FileText, LoaderCircle, Plus, X } from "lucide-react";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { UploadMetadata } from "@/lib/api";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface UploadDetailsDialogProps {
  file: File | null;
  onSave: (metadata: UploadMetadata) => Promise<void>;
  onClose: () => void;
}

/** Adds a title and optional context before a selected file is saved. */
export function UploadDetailsDialog({ file, onSave, onClose }: UploadDetailsDialogProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const canSave = title.trim().length > 0 && !saving;

  function addTag() {
    const tag = tagInput.trim().slice(0, 50);
    if (!tag) return;
    setTags((current) =>
      current.length >= 20 || current.some((existing) => existing.toLowerCase() === tag.toLowerCase())
        ? current
        : [...current, tag],
    );
    setTagInput("");
  }

  function onTagKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      addTag();
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !canSave || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    try {
      await onSave({ title: title.trim(), description: description.trim() || null, tags });
      setTitle("");
      setDescription("");
      setTags([]);
      setTagInput("");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog
      open={file !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
          setTitle("");
          setDescription("");
          setTags([]);
          setTagInput("");
        }
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-card border border-separator bg-card p-6 text-foreground shadow-card ring-0 sm:max-w-lg">
        {file && (
          <form onSubmit={submit} className="flex min-w-0 flex-col gap-5">
            <DialogHeader className="gap-2 pr-8">
              <DialogTitle className="text-lg">Add file details</DialogTitle>
              <DialogDescription>Give this file a title and add any context or tags before saving.</DialogDescription>
            </DialogHeader>

            <div className="flex min-w-0 items-center gap-3 rounded-xl border border-separator bg-muted/40 p-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-card text-purple">
                <FileText className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" title={file.name}>{file.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {file.type || file.name.split(".").pop()?.toUpperCase() || "File"} · {formatSize(file.size)}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="upload-title" className="text-sm font-medium">Title</label>
              <Input
                id="upload-title"
                autoFocus
                maxLength={200}
                placeholder="Give this file a title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={saving}
                required
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="upload-description" className="text-sm font-medium">Description <span className="font-normal text-muted-foreground">(optional)</span></label>
              <Textarea
                id="upload-description"
                rows={3}
                maxLength={2000}
                placeholder="Add some context about this file..."
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                disabled={saving}
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="upload-tag" className="text-sm font-medium">Tags <span className="font-normal text-muted-foreground">(optional)</span></label>
              <div className="flex gap-2">
                <Input
                  id="upload-tag"
                  maxLength={50}
                  placeholder="Type a tag and press Enter"
                  value={tagInput}
                  onChange={(event) => setTagInput(event.target.value)}
                  onKeyDown={onTagKeyDown}
                  disabled={saving || tags.length >= 20}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-10"
                  aria-label="Add tag"
                  onClick={addTag}
                  disabled={saving || !tagInput.trim() || tags.length >= 20}
                >
                  <Plus aria-hidden />
                </Button>
              </div>
              {tags.length > 0 && (
                <ul className="flex flex-wrap gap-2 pt-1" aria-label="Added tags">
                  {tags.map((tag) => (
                    <li key={tag}>
                      <span className="inline-flex items-center gap-1 rounded-full border border-separator bg-muted px-2.5 py-1 text-xs text-foreground">
                        {tag}
                        <button
                          type="button"
                          className="rounded-full text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                          aria-label={`Remove ${tag} tag`}
                          onClick={() => setTags((current) => current.filter((value) => value !== tag))}
                          disabled={saving}
                        >
                          <X className="size-3" aria-hidden />
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <DialogFooter className="-mx-6 -mb-6 mt-1 border-separator bg-card px-6 py-4 sm:flex-row sm:justify-end">
              <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={!canSave}>
                {saving && <LoaderCircle className="animate-spin" aria-hidden />}
                Save
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
