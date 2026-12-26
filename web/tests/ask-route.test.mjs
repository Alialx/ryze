import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

const originalFetch = globalThis.fetch;
const originalConsoleError = console.error;
const originalStubs = process.env.USE_STUBS;

beforeEach(() => {
  process.env.USE_STUBS = "true";
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  console.error = originalConsoleError;
  if (originalStubs === undefined) delete process.env.USE_STUBS;
  else process.env.USE_STUBS = originalStubs;
});

test("Ask status rejects missing authorization without calling the API", async () => {
  const calls = [];
  globalThis.fetch = async (...args) => {
    calls.push(args);
    return Response.json({});
  };
  const { GET } = await import("../app/api/ask/route.ts");

  const response = await GET(new Request("http://localhost:3000/api/ask"));

  assert.equal(response.status, 401);
  assert.equal(calls.length, 0);
});

test("Ask status shows coaches the models in use and members only their own AI questions", async () => {
  const quota = { used: 1, limit: 2, remaining: 1, resets_at: "2026-12-26T00:00:00Z" };
  for (const [role, expectModels] of [["head_coach", true], ["coach", true], ["analyst", false], ["player", false]]) {
    const calls = [];
    globalThis.fetch = async (input, init) => {
      calls.push({ input: String(input), init });
      if (String(input).endsWith("/me")) return Response.json({ user_id: "member", role });
      return Response.json(quota);
    };
    const { GET } = await import("../app/api/ask/route.ts");

    const response = await GET(
      new Request("http://localhost:3000/api/ask", { headers: { Authorization: "Bearer valid-session" } }),
    );
    const body = await response.json();

    assert.equal(response.status, 200, role);
    assert.deepEqual(body.models, expectModels ? ["Local stub"] : [], role);
    assert.equal(body.mode, expectModels ? "stub" : null, role);
    assert.equal(body.requests_today, null);
    // The local stub uses no AI questions, so no limit is shown.
    assert.equal(body.ai_questions, null);
    assert.equal("key_spend_limit" in body, false);
    assert.match(calls[0].input, /\/me$/);
    assert.equal(calls[0].init.headers.Authorization, "Bearer valid-session");
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  }
});

test("Ask answers go straight to retrieval, which checks the session", async () => {
  const calls = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ input: String(input), init });
    return Response.json({ detail: "unauthorized" }, { status: 401 });
  };
  const { POST } = await import("../app/api/ask/route.ts");

  const response = await POST(
    new Request("http://localhost:3000/api/ask", {
      method: "POST",
      headers: { Authorization: "Bearer invalid-session", "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Summarise the last debrief" }),
    }),
  );

  assert.equal(response.status, 401);
  assert.equal((await response.json()).detail, "A signed-in team member is required.");
  assert.equal(calls.length, 1);
  assert.match(calls[0].input, /\/ask\/retrieve$/);
});

test("Ask logs only the failure stage and safe code for retrieval errors", async () => {
  const logs = [];
  globalThis.fetch = async () => {
    return Response.json({ detail: "private backend detail" }, { status: 500 });
  };
  console.error = (...args) => logs.push(args);
  const { POST } = await import("../app/api/ask/route.ts");

  const response = await POST(
    new Request("http://localhost:3000/api/ask", {
      method: "POST",
      headers: { Authorization: "Bearer valid-session", "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Private question text" }),
    }),
  );

  assert.equal(response.status, 502);
  assert.equal(logs.length, 1);
  assert.equal(logs[0][0], "Ask Ryze request failed");
  assert.deepEqual(logs[0][1], { stage: "retrieval", code: "retrieval_unavailable", status: 502 });
  assert.doesNotMatch(JSON.stringify(logs), /Private question text|private backend detail|valid-session/);
});