"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { UploadDetailsDialog } from "@/components/shell/ProcessChoiceDialog";
import { api, ApiError, openProgressStream, type Source, type UploadMetadata } from "@/lib/api";
import { APP_ROOT } from "@/lib/nav";
import { useMemberRole } from "@/lib/session";
import {
  acceptFor,
  followProgress,
  isFinalStage,
  kindFromName,
  quickHash,
  stageFor,
  UploadAbortedError,
  uploadParts,
  xhrPutPart,
  type ProgressEvent,
  type SourceKind,
  type TrayStage,
} from "@/lib/uploads";

export interface UploadRow {
  key: string;
  filename: string;
  kind: SourceKind | null;
  stage: TrayStage;
  /** Upload progress, 0 to 100 */
  percent: number;
  error: string | null;
  sourceId: string | null;
  /** The file was already in Ryze, so nothing was uploaded */
  duplicate: boolean;
}

interface UploadContextValue {
  rows: UploadRow[];
  addFiles: (files: File[]) => void;
  openPicker: () => void;
  processStored: (key: string) => Promise<void>;
  cancel: (key: string) => void;
  dismiss: (key: string) => void;
  clearFinished: () => void;
}

const UploadContext = createContext<UploadContextValue | null>(null);

export function useUploads(): UploadContextValue {
  const context = useContext(UploadContext);
  if (!context) throw new Error("useUploads needs UploadProvider");
  return context;
}

const CANCELLED = "Upload cancelled";
const FALLBACK_ERROR = "The upload failed. Check your connection and try again.";

function errorMessage(error: unknown): string {
  if (error instanceof UploadAbortedError) return CANCELLED;
  if (error instanceof ApiError && error.detail) return error.detail;
  if (error instanceof Error && error.message.startsWith("Storage didn't")) return error.message;
  return FALLBACK_ERROR;
}

/**
 * Uploads dropped, picked or recorded files one at a time, then follows processing
 * until stored or complete. Stored files can be processed later from the tray.
 */
export function UploadProvider({ children }: { children: React.ReactNode }) {
  const role = useMemberRole().uploads;
  const router = useRouter();
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<UploadRow[]>([]);
  const [pending, setPending] = useState<File[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  const processing = useRef(new Set<string>());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const picker = useRef<HTMLInputElement>(null);

  const update = useCallback((key: string, changes: Partial<UploadRow>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...changes } : row)));
  }, []);

  const finished = useCallback(
    (row: Pick<UploadRow, "filename" | "kind" | "sourceId">, stage: TrayStage) => {
      if (stage !== "ready" && stage !== "stored") return;
      // New insights, sources and storage use show up without a reload.
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== "me" });
      if (stage !== "ready") return;
      if (role !== "coach") {
        toast(`${row.filename} is ready`, { description: "A coach reviews its insights before the team sees them" });
        return;
      }
      const href = row.kind === "vod" ? `${APP_ROOT}/vods/${row.sourceId}` : `${APP_ROOT}/insights?source=${row.sourceId}`;
      toast(`${row.filename} is ready`, {
        description: "Its insight cards are waiting for review",
        action: { label: row.kind === "vod" ? "Open VOD" : "View insights", onClick: () => router.push(href) },
      });
    },
    [queryClient, role, router],
  );

  /** Shows a source's status on its row, following progress until it's done. */
  const follow = useCallback(
    (
      key: string,
      source: Pick<Source, "id" | "kind" | "status" | "stage" | "error" | "filename" | "title">,
      signal: AbortSignal,
      duplicate = false,
    ) => {
      const filename = source.title || source.filename;
      const row = { filename, kind: source.kind, sourceId: source.id };
      update(key, { filename });
      const apply = (event: ProgressEvent) => {
        const stage = stageFor(event.status, event.stage);
        update(key, { stage, error: stage === "failed" ? event.error : null, percent: 100 });
        // A duplicate that was already done gets no toast; it was announced the first time.
        if (isFinalStage(stage) && !(duplicate && isFinalStage(stageFor(source.status, source.stage)))) {
          finished(row, stage);
        }
      };
      apply(source);
      if (isFinalStage(stageFor(source.status, source.stage))) return;
      followProgress({
        open: (streamSignal) => openProgressStream(source.id, streamSignal),
        onEvent: apply,
        signal,
        // 401, 403 and 404 won't change by trying again.
        shouldRetry: (error) => !(error instanceof ApiError && error.status < 500),
      }).catch((error) => update(key, { stage: "failed", error: errorMessage(error) }));
    },
    [finished, update],
  );

  const upload = useCallback(
    async (key: string, file: File, metadata: UploadMetadata, signal: AbortSignal) => {
      let sourceId: string | null = null;
      let completed = false;
      try {
        if (file.size === 0) throw new ApiError(422, "empty file", "This file is empty");
        const hash = await quickHash(file);
        if (signal.aborted) throw new UploadAbortedError();
        const init = await api.initUpload({
          filename: file.name,
          size_bytes: file.size,
          mime: file.type,
          quick_hash: hash,
          ...metadata,
        });
        sourceId = init.source.id;
        update(key, { sourceId, kind: init.source.kind, duplicate: init.duplicate });
        if (init.duplicate) {
          sourceId = null; // not ours to abort
          follow(key, init.source, signal, true);
          return;
        }
        const parts = await uploadParts(
          file,
          { part_size: init.part_size!, parts: init.parts },
          {
            putPart: xhrPutPart,
            signal,
            onProgress: (fraction) => {
              const percent = Math.floor(fraction * 100);
              setRows((current) =>
                current.map((row) => (row.key === key && row.percent !== percent ? { ...row, percent } : row)),
              );
            },
          },
        );
        if (signal.aborted) throw new UploadAbortedError();
        const source = await api.completeUpload(init.source.id, parts, false);
        completed = true;
        follow(key, source, signal);
      } catch (error) {
        if (sourceId && !completed) api.abortUpload(sourceId).catch(() => {});
        update(key, { stage: "failed", error: errorMessage(error) });
      }
    },
    [follow, update],
  );

  const start = useCallback(
    (file: File, metadata: UploadMetadata): Promise<void> => {
      const key = crypto.randomUUID();
      const controller = new AbortController();
      controllers.current.set(key, controller);
      setRows((current) => [
        ...current,
        {
          key,
          filename: metadata.title,
          kind: kindFromName(file.name),
          stage: "uploading",
          percent: 0,
          error: null,
          sourceId: null,
          duplicate: false,
        },
      ]);
      // One file at a time, so its parts have the connection to themselves.
      queue.current = queue.current.then(() =>
        controller.signal.aborted
          ? update(key, { stage: "failed", error: CANCELLED })
          : upload(key, file, metadata, controller.signal),
      );
      return queue.current;
    },
    [update, upload],
  );

  const addFiles = useCallback((files: File[]) => {
    if (files.length > 0) setPending((current) => [...current, ...files]);
  }, []);

  const savePending = useCallback(
    async (metadata: UploadMetadata) => {
      const file = pending[0];
      if (!file) return;
      await start(file, metadata);
      setPending((current) => (current[0] === file ? current.slice(1) : current));
    },
    [pending, start],
  );

  const cancelPending = useCallback(() => setPending([]), []);

  const processStored = useCallback(
    async (key: string) => {
      const row = rows.find((item) => item.key === key);
      if (!row?.sourceId || row.stage !== "stored" || processing.current.has(key)) return;
      processing.current.add(key);
      const controller = new AbortController();
      controllers.current.set(key, controller);
      update(key, { stage: "queued", error: null, percent: 100 });
      try {
        const source = await api.processSource(row.sourceId);
        follow(key, source, controller.signal);
      } catch (error) {
        update(key, { stage: "stored", error: errorMessage(error) });
      } finally {
        processing.current.delete(key);
      }
    },
    [follow, rows, update],
  );

  const cancel = useCallback((key: string) => controllers.current.get(key)?.abort(), []);

  const dismiss = useCallback((key: string) => {
    controllers.current.get(key)?.abort(); // stops following its progress
    controllers.current.delete(key);
    setRows((current) => current.filter((row) => row.key !== key));
  }, []);

  const clearFinished = useCallback(() => {
    setRows((current) => {
      const done = current.filter((row) => row.stage === "ready" || row.stage === "failed");
      done.forEach((row) => controllers.current.delete(row.key));
      return current.filter((row) => row.stage !== "ready" && row.stage !== "failed");
    });
  }, []);

  // Leaving the app stops everything; leaving the tab mid-upload asks first.
  useEffect(() => {
    const all = controllers.current;
    return () => all.forEach((controller) => controller.abort());
  }, []);
  const uploading = rows.some((row) => row.stage === "uploading");
  useEffect(() => {
    if (!uploading) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploading]);

  const value = useMemo(
    () => ({ rows, addFiles, openPicker: () => picker.current?.click(), processStored, cancel, dismiss, clearFinished }),
    [rows, addFiles, processStored, cancel, dismiss, clearFinished],
  );

  return (
    <UploadContext.Provider value={value}>
      {children}
      <input
        ref={picker}
        type="file"
        multiple
        hidden
        accept={acceptFor(role)}
        onChange={(event) => {
          addFiles(Array.from(event.target.files ?? []));
          event.target.value = ""; // so picking the same file again still fires
        }}
      />
      <UploadDetailsDialog
        file={pending[0] ?? null}
        onSave={savePending}
        onClose={cancelPending}
      />
    </UploadContext.Provider>
  );
}
