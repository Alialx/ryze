import assert from "node:assert/strict";
import test from "node:test";

import {
  acceptFor,
  followProgress,
  kindFromName,
  PARALLEL_PARTS,
  PART_RETRIES,
  parseSse,
  quickHash,
  stageFor,
  STAGE_LABELS,
  uploadParts,
} from "../lib/uploads.ts";

const MB = 1024 * 1024;

test("quick hash matches the API's algorithm", async () => {
  // Expected values come from the quick_hash helper in api/tests/test_uploads.py.
  assert.equal(
    await quickHash(new Blob([new TextEncoder().encode("hello ryze")])),
    "ffddef839e784205422f99327b9de0d826df930a4a970c82cc8e414d5cf4a6b2",
  );
  const big = new Uint8Array(17 * MB + 5).map((_, i) => i % 251);
  assert.equal(await quickHash(new Blob([big])), "d2e033e423f0dee04d01e9d6ff1f300f9f4532030342b52760b1ecf93b58a469");
});

test("stages map to the tray's labels", () => {
  const label = (status, stage = null) => STAGE_LABELS[stageFor(status, stage)];
  assert.equal(label("uploading", "uploading"), "Uploading");
  assert.equal(label("queued"), "Queued");
  for (const stage of ["prepare_media", "transcribe"]) assert.equal(label("processing", stage), "Transcribing");
  for (const stage of ["detect_kind", "extract"]) assert.equal(label("processing", stage), "Reading");
  for (const stage of ["correct_with_glossary", "split_into_insights", "tag", "embed", "save"]) {
    assert.equal(label("processing", stage), "Tagging");
  }
  assert.equal(label("ready"), "Ready");
  assert.equal(label("stored"), "Stored");
  assert.equal(label("failed", "transcribe"), "Failed");
});

test("file kinds and the picker follow the API's rules", () => {
  assert.equal(kindFromName("Scrim G2.MP4"), "vod");
  assert.equal(kindFromName("notes.md"), "note");
  assert.equal(kindFromName("tool.exe"), null);
  assert.equal(kindFromName("README"), null);
  assert.ok(acceptFor("coach").includes(".mp4"));
  assert.ok(!acceptFor("player").includes(".mp4"));
  assert.ok(acceptFor("player").includes(".m4a"));
});

function plan(size, partSize) {
  const count = Math.ceil(size / partSize);
  return {
    part_size: partSize,
    parts: Array.from({ length: count }, (_, n) => ({ part_number: n + 1, url: `part-${n + 1}` })),
  };
}

test("parts upload 4 at a time, in order, with progress", async () => {
  const file = new Blob([new Uint8Array(10 * 100)]);
  let inFlight = 0;
  let most = 0;
  const progress = [];
  const parts = await uploadParts(file, plan(file.size, 100), {
    signal: new AbortController().signal,
    onProgress: (fraction) => progress.push(fraction),
    putPart: async (url, body, onProgress) => {
      inFlight++;
      most = Math.max(most, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 5));
      onProgress(body.size / 2);
      inFlight--;
      return `"etag-${url}"`;
    },
  });
  assert.equal(most, PARALLEL_PARTS);
  assert.deepEqual(
    parts.map((p) => p.part_number),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  assert.equal(parts[2].etag, '"etag-part-3"');
  assert.equal(progress.at(-1), 1);
});

test("a failed part is retried up to 3 times", async () => {
  const file = new Blob([new Uint8Array(150)]);
  const attempts = new Map();
  const flaky = async (url) => {
    attempts.set(url, (attempts.get(url) ?? 0) + 1);
    if (url === "part-2" && attempts.get(url) <= PART_RETRIES) throw new Error("network");
    return '"ok"';
  };
  const options = { signal: new AbortController().signal, putPart: flaky, retryDelayMs: () => 0 };
  await uploadParts(file, plan(file.size, 100), options);
  assert.equal(attempts.get("part-2"), 1 + PART_RETRIES);

  attempts.clear();
  const broken = async (url) => {
    attempts.set(url, (attempts.get(url) ?? 0) + 1);
    throw new Error("down");
  };
  await assert.rejects(uploadParts(file, plan(file.size, 100), { ...options, putPart: broken }), /down/);
  assert.equal(attempts.get("part-1"), 1 + PART_RETRIES);
});

test("cancelling stops the upload", async () => {
  const controller = new AbortController();
  const file = new Blob([new Uint8Array(500)]);
  const upload = uploadParts(file, plan(file.size, 100), {
    signal: controller.signal,
    retryDelayMs: () => 0,
    putPart: (url, body, onProgress, signal) =>
      new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")))),
  });
  controller.abort();
  await assert.rejects(upload, { name: "UploadAbortedError" });
});

test("server-sent events are parsed across chunks", () => {
  const first = parseSse('data: {"status":"queued"}\n\n: still working\n\ndata: {"sta');
  assert.deepEqual(first.events, [{ status: "queued" }]);
  const second = parseSse(first.rest + 'tus":"ready"}\r\n\r\n');
  assert.deepEqual(second.events, [{ status: "ready" }]);
  assert.equal(second.rest, "");
});

function streamOf(text) {
  return new Response(new Blob([text]).stream());
}

test("progress reconnects until the file is done", async () => {
  const responses = [
    streamOf('data: {"status":"processing","stage":"transcribe","error":null}\n\n'),
    streamOf('data: {"status":"processing","stage":"tag","error":null}\n\ndata: {"status":"ready","stage":null,"error":null}\n\n'),
  ];
  let opened = 0;
  const seen = [];
  await followProgress({
    open: async () => responses[opened++],
    onEvent: (event) => seen.push(event.stage ?? event.status),
    signal: new AbortController().signal,
    retryDelayMs: () => 0,
  });
  assert.equal(opened, 2);
  assert.deepEqual(seen, ["transcribe", "tag", "ready"]);
});

test("progress stops on an error that should not be retried", async () => {
  const notFound = Object.assign(new Error("404"), { status: 404 });
  await assert.rejects(
    followProgress({
      open: async () => {
        throw notFound;
      },
      onEvent: () => {},
      signal: new AbortController().signal,
      shouldRetry: (error) => error.status !== 404,
    }),
    /404/,
  );
});
