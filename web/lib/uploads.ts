/**
 * The upload flow's building blocks: quick hash, parallel part uploads with retries,
 * and reading the progress stream. No React and no "@/" imports, so Node's test runner
 * can load this file directly (see tests/uploads.test.mjs).
 */

export const HASH_EDGE_BYTES = 8 * 1024 * 1024;
export const PARALLEL_PARTS = 4;
export const PART_RETRIES = 3;

/** File types the API accepts, mirroring api/app/media_types.py. The API has the final say. */
export const EXTENSION_KINDS: Record<string, SourceKind> = {
  mp4: "vod",
  mov: "vod",
  mkv: "vod",
  webm: "vod",
  mp3: "audio",
  m4a: "audio",
  wav: "audio",
  weba: "audio",
  pdf: "pdf",
  png: "image",
  jpg: "image",
  jpeg: "image",
  md: "note",
  txt: "note",
  csv: "sheet",
  xlsx: "sheet",
};

export type SourceKind = "vod" | "audio" | "pdf" | "image" | "note" | "sheet";

/** Players may upload audio, images and notes only (api/app/permissions.py). */
export const PLAYER_KINDS: readonly SourceKind[] = ["audio", "image", "note"];

export function kindFromName(filename: string): SourceKind | null {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? null : (EXTENSION_KINDS[filename.slice(dot + 1).toLowerCase()] ?? null);
}

/** The file picker's accept list for a role. */
export function acceptFor(role: "coach" | "player"): string {
  return Object.entries(EXTENSION_KINDS)
    .filter(([, kind]) => role === "coach" || PLAYER_KINDS.includes(kind))
    .map(([ext]) => `.${ext}`)
    .join(",");
}

// ---------- Stages ----------

export type TrayStage = "uploading" | "queued" | "transcribing" | "reading" | "tagging" | "ready" | "stored" | "failed";

export const STAGE_LABELS: Record<TrayStage, string> = {
  uploading: "Uploading",
  queued: "Queued",
  transcribing: "Transcribing",
  reading: "Reading",
  tagging: "Tagging",
  ready: "Ready",
  stored: "Stored",
  failed: "Failed",
};

const PIPELINE_STAGES: Record<string, TrayStage> = {
  prepare_media: "transcribing",
  transcribe: "transcribing",
  detect_kind: "reading",
  extract: "reading",
  correct_with_glossary: "tagging",
  split_into_insights: "tagging",
  tag: "tagging",
  embed: "tagging",
  save: "tagging",
};

/** The tray stage for a source's status and pipeline stage. */
export function stageFor(status: string, stage: string | null): TrayStage {
  switch (status) {
    case "uploading":
    case "ready":
    case "stored":
    case "failed":
    case "queued":
      return status;
    case "processing":
      return (stage && PIPELINE_STAGES[stage]) || "reading";
    default:
      return "queued";
  }
}

export function isFinalStage(stage: TrayStage): boolean {
  return stage === "ready" || stage === "stored" || stage === "failed";
}

// ---------- Quick hash ----------

/** SHA-256 in lowercase hex of the size as a decimal string, the first 8 MB and the last 8 MB. */
export async function quickHash(file: Blob): Promise<string> {
  const parts = [
    new TextEncoder().encode(String(file.size)),
    new Uint8Array(await file.slice(0, HASH_EDGE_BYTES).arrayBuffer()),
    new Uint8Array(await file.slice(Math.max(0, file.size - HASH_EDGE_BYTES)).arrayBuffer()),
  ];
  const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  const digest = await crypto.subtle.digest("SHA-256", joined);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// ---------- Part uploads ----------

export interface UploadPlan {
  part_size: number;
  parts: { part_number: number; url: string }[];
}

export interface UploadedPart {
  part_number: number;
  etag: string;
}

/** Sends one part and resolves with its ETag. onProgress gets the bytes sent so far. */
export type PutPart = (url: string, body: Blob, onProgress: (loaded: number) => void, signal: AbortSignal) => Promise<string>;

export class UploadAbortedError extends Error {
  constructor() {
    super("Upload cancelled");
    this.name = "UploadAbortedError";
  }
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new UploadAbortedError());
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new UploadAbortedError());
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Uploads every part, PARALLEL_PARTS at a time, retrying a failed part up to PART_RETRIES
 * times. onProgress gets the fraction of the file sent, from 0 to 1.
 */
export async function uploadParts(
  file: Blob,
  plan: UploadPlan,
  options: {
    putPart: PutPart;
    signal: AbortSignal;
    onProgress?: (fraction: number) => void;
    retryDelayMs?: (retry: number) => number;
  },
): Promise<UploadedPart[]> {
  const { putPart, signal, onProgress, retryDelayMs = (retry) => 1000 * 2 ** (retry - 1) } = options;
  const loaded = new Map<number, number>();
  const report = () => {
    let sent = 0;
    loaded.forEach((bytes) => (sent += bytes));
    onProgress?.(file.size === 0 ? 1 : Math.min(1, sent / file.size));
  };

  const queue = [...plan.parts];
  const results: UploadedPart[] = [];

  async function sendPart(part: { part_number: number; url: string }) {
    const start = (part.part_number - 1) * plan.part_size;
    const body = file.slice(start, start + plan.part_size);
    for (let attempt = 0; ; attempt++) {
      if (signal.aborted) throw new UploadAbortedError();
      try {
        const etag = await putPart(
          part.url,
          body,
          (bytes) => {
            loaded.set(part.part_number, bytes);
            report();
          },
          signal,
        );
        loaded.set(part.part_number, body.size);
        report();
        return { part_number: part.part_number, etag };
      } catch (error) {
        loaded.set(part.part_number, 0);
        report();
        if (signal.aborted || error instanceof UploadAbortedError) throw new UploadAbortedError();
        if (attempt >= PART_RETRIES) throw error;
        await wait(retryDelayMs(attempt + 1), signal);
      }
    }
  }

  const failure = new AbortController();
  async function worker() {
    while (queue.length > 0 && !failure.signal.aborted) {
      const part = queue.shift()!;
      results.push(await sendPart(part));
    }
  }

  const workers = Array.from({ length: Math.min(PARALLEL_PARTS, plan.parts.length) }, () =>
    worker().catch((error) => {
      failure.abort(); // the other workers stop taking new parts
      throw error;
    }),
  );
  await Promise.all(workers);
  return results.sort((a, b) => a.part_number - b.part_number);
}

/** The browser's PutPart. XMLHttpRequest, because fetch can't report upload progress. */
export const xhrPutPart: PutPart = (url, body, onProgress, signal) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    signal.addEventListener("abort", onAbort, { once: true });
    const done = () => signal.removeEventListener("abort", onAbort);

    xhr.open("PUT", url);
    xhr.upload.onprogress = (event) => onProgress(event.loaded);
    xhr.onload = () => {
      done();
      const etag = xhr.getResponseHeader("ETag");
      if (xhr.status >= 200 && xhr.status < 300 && etag) resolve(etag);
      else if (xhr.status >= 200 && xhr.status < 300) {
        reject(new Error("Storage didn't return an ETag. Check that the bucket's CORS policy exposes ETag."));
      } else reject(new Error(`A part failed with ${xhr.status}`));
    };
    xhr.onerror = () => {
      done();
      reject(new Error("A part failed to upload"));
    };
    xhr.onabort = () => {
      done();
      reject(new UploadAbortedError());
    };
    xhr.send(body);
  });

// ---------- Progress stream ----------

/** Splits Server-Sent Events text into the JSON data of each complete event, and what is left. */
export function parseSse(text: string): { events: unknown[]; rest: string } {
  const blocks = text.replace(/\r\n?/g, "\n").split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: unknown[] = [];
  for (const block of blocks) {
    const data = block
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).replace(/^ /, ""))
      .join("\n");
    if (data) events.push(JSON.parse(data));
  }
  return { events, rest };
}

/** Yields each event of a Server-Sent Events response body. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return;
      const { events, rest } = parseSse(buffer + decoder.decode(value, { stream: true }));
      buffer = rest;
      yield* events;
    }
  } finally {
    reader.releaseLock();
  }
}

export interface ProgressEvent {
  status: string;
  stage: string | null;
  error: string | null;
}

interface FollowOptions {
  open: (signal: AbortSignal) => Promise<Response>;
  signal: AbortSignal;
  shouldRetry?: (error: unknown) => boolean;
  retryDelayMs?: (failures: number) => number;
}

/** Follows a source's progress until it reaches a final status. */
export function followProgress({
  onEvent,
  ...options
}: FollowOptions & { onEvent: (event: ProgressEvent) => void }): Promise<void> {
  return followEvents({
    ...options,
    onEvent: (event) => {
      const progress = event as ProgressEvent;
      onEvent(progress);
      return isFinalStage(stageFor(progress.status, progress.stage));
    },
  });
}

/**
 * Follows a stream until onEvent returns true, reconnecting when the stream drops.
 * Errors that shouldRetry rejects (such as a 404) end it.
 */
export async function followEvents(options: FollowOptions & { onEvent: (event: unknown) => boolean }): Promise<void> {
  const { open, onEvent, signal, shouldRetry = () => true } = options;
  const retryDelayMs = options.retryDelayMs ?? ((failures) => Math.min(10_000, 1000 * 2 ** (failures - 1)));
  let failures = 0;
  while (!signal.aborted) {
    try {
      const response = await open(signal);
      if (!response.body) throw new Error("The progress stream has no body");
      for await (const event of readEvents(response.body)) {
        failures = 0;
        if (onEvent(event)) return;
      }
    } catch (error) {
      if (signal.aborted) return;
      if (!shouldRetry(error)) throw error;
    }
    failures++;
    try {
      await wait(retryDelayMs(failures), signal);
    } catch {
      return; // aborted while waiting
    }
  }
}
