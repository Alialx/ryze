import assert from "node:assert/strict";
import { test } from "node:test";

import { fetchAiQuota } from "../lib/ask-ai.ts";

test("Ask passes the role being viewed on to the API, and only then", async () => {
  const sent = [];
  const fetcher = async (_url, init) => {
    sent.push(init.headers["X-Ryze-View-As"]);
    return Response.json({ used: 0, limit: 5, remaining: 5, resets_at: "2027-01-01T00:00:00Z" });
  };
  await fetchAiQuota("Bearer token", { fetcher, viewAs: "player" });
  await fetchAiQuota("Bearer token", { fetcher, viewAs: null });
  assert.deepEqual(sent, ["player", undefined]);
});
