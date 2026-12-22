import assert from "node:assert/strict";
import test from "node:test";

import { responseData } from "../lib/api-response.ts";

test("204 responses resolve without attempting to parse JSON", async () => {
  assert.equal(await responseData(new Response(null, { status: 204 })), undefined);
});

test("JSON responses retain their response body", async () => {
  assert.deepEqual(await responseData(new Response(JSON.stringify({ ok: true }), { status: 200 })), { ok: true });
});