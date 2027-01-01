import assert from "node:assert/strict";
import test from "node:test";

import { OpenRouterError, RequestTimeoutError } from "@openrouter/sdk/models/errors";

import {
  AskAIError,
  DEFAULT_OPENROUTER_MODEL,
  OpenRouterAskAI,
  StubAskAI,
  createAskAI,
  runAsk,
} from "../lib/ask-ai.ts";

const sourceId = "1f67ad94-85b7-4e31-b8ca-74be67b9483a";
const taskId = "5d62ac59-50b1-42b0-a6c0-20b475f1cdee";
const claimId = "8c6f2b6e-1d3a-4b7c-9e2f-0a1b2c3d4e5f";
const cacheKey = "a".repeat(64);
const quota = { used: 0, limit: 2, remaining: 2, resets_at: "2026-12-26T00:00:00Z" };

function makeSourceEvidence(overrides = {}) {
  return {
    citation_id: `source:${sourceId}`,
    kind: "source",
    label: "Scrim review.md",
    text: "Review notes say to ward river before the second objective.",
    insight_id: null,
    action_item_id: null,
    source_id: sourceId,
    source_kind: "note",
    vod_seconds: null,
    score: 1,
    ...overrides,
  };
}

function makeTaskEvidence() {
  return {
    citation_id: `action_item:${taskId}`,
    kind: "action_item",
    label: "Review jungle ward timing",
    text: "Review jungle ward timing\nStatus: in_progress\nPriority: high\nDue date: 2026-12-26\nPlayer: Player Jungle",
    insight_id: null,
    action_item_id: taskId,
    source_id: null,
    source_kind: null,
    vod_seconds: null,
    score: 1,
  };
}

/** A fake FastAPI that answers each Ask endpoint and records what was called. */
function fakeApi({
  evidence = [makeSourceEvidence()],
  strong = true,
  cached = null,
  claim = claimId,
  failWith = null,
  retrieveScope = null,
  retrieveHistory = [],
} = {}) {
  const calls = [];
  const fetcher = async (url, request) => {
    const path = new URL(url).pathname;
    calls.push({ path, method: request.method, headers: request.headers, body: request.body ? JSON.parse(request.body) : undefined });
    if (failWith) return new Response("", { status: failWith });
    if (path === "/me") return Response.json({ role: "coach" });
    if (path === "/ask/retrieve") {
      return Response.json({
        evidence,
        strong,
        resolved: { player_name: null, opponent_name: null, file_label: null },
        cache_key: cacheKey,
        cached_answer: cached,
        ai_quota: quota,
        scope: retrieveScope,
        history: retrieveHistory,
      });
    }
    if (path === "/ask/quota/claim") {
      return Response.json({
        claim_id: claim,
        ai_quota: claim ? { ...quota, used: 1, remaining: 1 } : { ...quota, used: 2, remaining: 0 },
      });
    }
    if (path.endsWith("/confirm")) return Response.json({ ...quota, used: 1, remaining: 1 });
    if (path.endsWith("/release") || path.startsWith("/ask/cache/")) return new Response(null, { status: 204 });
    if (path === "/ask/chat/turns") return Response.json({}, { status: 201 });
    return new Response("", { status: 404 });
  };
  return { fetcher, calls, paths: () => calls.map(({ method, path }) => `${method} ${path}`) };
}

function fakeAi(draft = null, { countsTowardLimit = true, error = null } = {}) {
  const asked = [];
  return {
    asked,
    ai: {
      countsTowardLimit,
      getStatus: async () => ({ mode: "openrouter", models: [], requests_today: null, checked_at: "" }),
      answer: async (question, evidence, history = [], nextSteps = false) => {
        asked.push({ question, evidence, history, nextSteps });
        if (error) throw error;
        return {
          draft: draft ?? {
            insufficient_evidence: false,
            claims: [{ statement: "Ward river before the second objective.", citation_ids: [`source:${sourceId}`] }],
          },
          model: "google/gemma-4-26b-a4b-it:free",
        };
      },
    },
  };
}

function fakeClient(responses, metadata = {
  data: {
    freeModelDailyRequests: { limit: 50, remaining: 48, used: 2 },
    limit: 0.001,
    limitRemaining: 0.001,
    limitReset: null,
    effectiveBudget: null,
  },
}) {
  const calls = [];
  const metadataCalls = [];
  return {
    calls,
    metadataCalls,
    client: {
      chat: {
        send: async (request, options) => {
          calls.push({ request, options });
          const next = responses.shift();
          if (next instanceof Error) throw next;
          return {
            model: "google/gemma-4-31b-it:free",
            choices: [
              {
                finishReason: "stop",
                message: {
                  content: typeof next === "string" ? next : JSON.stringify(next),
                  reasoning: "private trace must not leave the service",
                  reasoningDetails: [{ type: "text", text: "private" }],
                },
              },
            ],
          };
        },
      },
      apiKeys: {
        getCurrentKeyMetadata: async () => {
          metadataCalls.push(true);
          return metadata;
        },
      },
    },
  };
}

const validDraft = { insufficient_evidence: false, answer: "A supported fact [1]." };

// Setup and status

test("stub mode is the default and does not require OpenRouter credentials", () => {
  assert.ok(createAskAI({}) instanceof StubAskAI);
  assert.ok(createAskAI({ USE_STUBS: "true" }) instanceof StubAskAI);
  assert.equal(createAskAI({}).countsTowardLimit, false);
});

test("stub answers cite only supplied evidence", async () => {
  const { draft, model } = await new StubAskAI().answer("What should we review?", [makeSourceEvidence()]);

  assert.deepEqual(draft.claims[0].citation_ids, [`source:${sourceId}`]);
  assert.equal(model, "Local stub");
});

test("OpenRouter initialization uses the server key, a 45 second timeout and no SDK retries", () => {
  let sdkOptions;
  const { client } = fakeClient([]);
  const service = createAskAI(
    { USE_STUBS: "false", OPENROUTER_API_KEY: "server-secret", OPENROUTER_MODEL: "google/gemma-4-31b-it:free" },
    (options) => {
      sdkOptions = options;
      return client;
    },
  );

  assert.ok(service instanceof OpenRouterAskAI);
  assert.equal(service.countsTowardLimit, true);
  assert.equal(sdkOptions.apiKey, "server-secret");
  assert.equal(sdkOptions.appTitle, "Ryze Ask");
  assert.equal(sdkOptions.timeoutMs, 45_000);
  assert.deepEqual(sdkOptions.retryConfig, { strategy: "none" });
  assert.equal(DEFAULT_OPENROUTER_MODEL, "google/gemma-4-31b-it:free");
});

test("live mode fails clearly instead of falling back to a fabricated stub", () => {
  assert.throws(
    () => createAskAI({ USE_STUBS: "false", OPENROUTER_API_KEY: "" }),
    (error) => error instanceof AskAIError && error.code === "configuration",
  );
});

test("stub status names the local stub and reports no key requests", async () => {
  const status = await createAskAI({}).getStatus();

  assert.equal(status.mode, "stub");
  assert.deepEqual(status.models, ["Local stub"]);
  assert.equal(status.requests_today, null);
});

test("OpenRouter status lists every model and today's key requests, and nothing about spending", async () => {
  const { client, metadataCalls } = fakeClient([]);
  const service = new OpenRouterAskAI(client, DEFAULT_OPENROUTER_MODEL, false, true, [
    "google/gemma-4-26b-a4b-it:free",
    "z-ai/glm-5.3:free",
  ]);

  const status = await service.getStatus();

  assert.equal(status.mode, "openrouter");
  assert.deepEqual(status.models, [DEFAULT_OPENROUTER_MODEL, "google/gemma-4-26b-a4b-it:free", "z-ai/glm-5.3:free"]);
  assert.deepEqual(status.requests_today, { used: 2, limit: 50, remaining: 48 });
  assert.equal(metadataCalls.length, 1);
  assert.equal(JSON.stringify(status).includes("limit_usd"), false);
  assert.equal("apiKey" in status, false);
});

// Which questions reach the model

test("a greeting is answered with examples and never searches or calls the model", async () => {
  const api = fakeApi();
  const { ai, asked } = fakeAi();

  const answer = await runAsk("hi", "Bearer token", ai, { fetcher: api.fetcher });

  assert.deepEqual(api.paths(), ["GET /me", "POST /ask/chat/turns"]);
  assert.equal(asked.length, 0);
  assert.equal(answer.answered_by, "help");
  assert.equal(answer.suggestions.length, 3);
});

test("task questions search only tasks and are answered from the records, with no model", async () => {
  const api = fakeApi({ evidence: [makeTaskEvidence()] });
  const { ai, asked } = fakeAi();

  const answer = await runAsk("Which tasks are overdue?", "Bearer token", ai, { fetcher: api.fetcher });

  assert.deepEqual(api.paths(), ["POST /ask/retrieve", "POST /ask/chat/turns"]);
  assert.deepEqual(api.calls[0].body.filters.record_types, ["action_item"]);
  assert.equal(api.calls[0].body.filters.due_scope, "overdue");
  assert.equal("cache_scope" in api.calls[0].body, false);
  assert.equal(asked.length, 0);
  assert.equal(answer.answered_by, "records");
  assert.match(answer.claims[0].statement, /^Review jungle ward timing \(in progress · high priority · due 2026-12-26 · Player Jungle\)$/);
  assert.equal(answer.claims[0].citations[0].action_item_id, taskId);
});

test("lookups return the matching records without the model or the AI limit", async () => {
  const api = fakeApi();
  const { ai, asked } = fakeAi();

  const answer = await runAsk("What did we note about Team Alpha?", "Bearer token", ai, { fetcher: api.fetcher });

  assert.deepEqual(api.paths(), ["POST /ask/retrieve", "POST /ask/chat/turns"]);
  assert.equal(asked.length, 0);
  assert.equal(answer.answered_by, "records");
  assert.equal(answer.claims[0].citations[0].source_id, sourceId);
});

test("an AI question claims one AI question, asks the model once, confirms it and caches the answer", async () => {
  const api = fakeApi();
  const { ai, asked } = fakeAi();

  const answer = await runAsk("Summarise the last debrief", "Bearer judge-token", ai, {
    apiBaseUrl: "http://api.test",
    fetcher: api.fetcher,
  });

  assert.deepEqual(api.paths(), [
    "POST /ask/retrieve",
    "POST /ask/quota/claim",
    `POST /ask/quota/${claimId}/confirm`,
    `PUT /ask/cache/${cacheKey}`,
    "POST /ask/chat/turns",
  ]);
  const { filters, cache_scope } = api.calls[0].body;
  assert.equal(filters.latest, true);
  assert.equal(filters.kind_hint, "debrief");
  assert.equal(cache_scope, "ai:summarise the last debrief");
  assert.equal(api.calls[0].headers.Authorization, "Bearer judge-token");
  assert.equal(asked.length, 1);
  assert.equal(answer.answered_by, "model");
  assert.equal(answer.model, "google/gemma-4-26b-a4b-it:free");
  assert.deepEqual(answer.ai_quota, { ...quota, used: 1, remaining: 1 });
  assert.equal(api.calls[3].body.answer.model, "google/gemma-4-26b-a4b-it:free");
  assert.equal("ai_quota" in api.calls[3].body.answer, false);
});

test("a drawing is answered as one line and cited at its moment", async () => {
  const drawing = makeSourceEvidence({
    citation_id: `drawing:${taskId}`, label: "Drake setup", source_kind: "vod", vod_seconds: 108,
    text: "Drawing: Drake setup\nObservation: No ward at drake\nCategory: Vision\nVOD: Scrim 4",
  });
  const answer = await runAsk("What did we note about vision", "Bearer token", new StubAskAI(), {
    fetcher: fakeApi({ evidence: [drawing] }).fetcher,
  });

  assert.equal(answer.claims[0].statement, "Drawing: Drake setup · Observation: No ward at drake · Category: Vision · VOD: Scrim 4");
  assert.equal(answer.claims[0].citations[0].citation_id, `drawing:${taskId}`);
  assert.equal(answer.claims[0].citations[0].vod_seconds, 108);
});

test("a board is cited without a file, but other records still need one", async () => {
  const board = makeSourceEvidence({
    citation_id: `board:${taskId}`, label: "Plans", source_id: null, source_kind: "board",
    text: "Board: Plans\nNotes on the board: Ward river",
  });
  const ask = (evidence) =>
    runAsk("What did we note about river", "Bearer token", new StubAskAI(), { fetcher: fakeApi({ evidence: [evidence] }).fetcher });

  const answer = await ask(board);
  assert.equal(answer.claims[0].statement, "Board: Plans · Notes on the board: Ward river");
  assert.equal(answer.claims[0].citations[0].citation_id, `board:${taskId}`);
  await assert.rejects(ask({ ...board, citation_id: `source:${sourceId}` }), AskAIError);
});

test("a cached answer for the same evidence is reused without claiming or calling the model", async () => {
  const cached = {
    answer: "Based on the accessible team records:",
    insufficient_evidence: false,
    claims: [
      {
        basis: "fact",
        statement: "Ward river first.",
        citations: [
          {
            citation_id: `source:${sourceId}`, kind: "source", label: "Scrim review.md", insight_id: null,
            action_item_id: null, source_id: sourceId, source_kind: "note", vod_seconds: null,
          },
        ],
      },
    ],
    citations: [],
    model: "z-ai/glm-5.3:free",
  };
  const api = fakeApi({ cached });
  const { ai, asked } = fakeAi();

  const answer = await runAsk("Summarise our ward notes", "Bearer token", ai, { fetcher: api.fetcher });

  assert.deepEqual(api.paths(), ["POST /ask/retrieve", "POST /ask/chat/turns"]);
  assert.equal(asked.length, 0);
  assert.equal(answer.answered_by, "cache");
  assert.equal(answer.model, "z-ai/glm-5.3:free");
});

test("a cached answer citing records outside today's evidence is ignored", async () => {
  const cached = {
    answer: "Old", insufficient_evidence: false, model: null, claims: [],
    citations: [
      {
        citation_id: "source:someone-else", kind: "source", label: "x", insight_id: null, action_item_id: null,
        source_id: sourceId, source_kind: "note", vod_seconds: null,
      },
    ],
  };
  const api = fakeApi({ cached });
  const { ai, asked } = fakeAi();

  const answer = await runAsk("Summarise our ward notes", "Bearer token", ai, { fetcher: api.fetcher });

  assert.equal(asked.length, 1);
  assert.equal(answer.answered_by, "model");
});

test("with no AI questions left, the member gets the matching records instead", async () => {
  const api = fakeApi({ claim: null });
  const { ai, asked } = fakeAi();

  const answer = await runAsk("Summarise our ward notes", "Bearer token", ai, { fetcher: api.fetcher });

  assert.deepEqual(api.paths(), ["POST /ask/retrieve", "POST /ask/quota/claim", "POST /ask/chat/turns"]);
  assert.equal(asked.length, 0);
  assert.equal(answer.answered_by, "records");
  assert.equal(answer.notice, "ai_limit_reached");
  assert.equal(answer.ai_quota.remaining, 0);
  assert.equal(answer.claims[0].citations[0].source_id, sourceId);
});

test("a provider failure gives the AI question back and is not hidden", async () => {
  const api = fakeApi();
  const { ai } = fakeAi(null, { error: new AskAIError("rate_limited", "busy", 429) });

  await assert.rejects(
    runAsk("Summarise our ward notes", "Bearer token", ai, { fetcher: api.fetcher }),
    (error) => error instanceof AskAIError && error.code === "rate_limited",
  );
  assert.deepEqual(api.paths(), ["POST /ask/retrieve", "POST /ask/quota/claim", `POST /ask/quota/${claimId}/release`]);
});

test("AI questions with only weak matches are not sent to the model", async () => {
  const api = fakeApi({ strong: false });
  const { ai, asked } = fakeAi();

  const answer = await runAsk("Summarise the zzqx plan", "Bearer token", ai, { fetcher: api.fetcher });

  assert.deepEqual(api.paths(), ["POST /ask/retrieve", "POST /ask/chat/turns"]);
  assert.equal(asked.length, 0);
  assert.equal(answer.insufficient_evidence, true);
  assert.equal(answer.notice, "weak_match");
});

test("empty retrieval returns an uncertainty answer without calling the model", async () => {
  const api = fakeApi({ evidence: [] });
  const { ai, asked } = fakeAi();

  const result = await runAsk("Summarise what happened against Team Alpha", "Bearer token", ai, { fetcher: api.fetcher });

  assert.equal(asked.length, 0);
  assert.equal(result.insufficient_evidence, true);
  assert.equal(result.claims.length, 0);
  assert.doesNotMatch(result.answer.toLowerCase(), /not found/);
});

test("the local stub answers AI questions without using the daily AI limit", async () => {
  const api = fakeApi();

  const answer = await runAsk("Summarise our ward notes", "Bearer token", new StubAskAI(), { fetcher: api.fetcher });

  assert.deepEqual(api.paths(), ["POST /ask/retrieve", `PUT /ask/cache/${cacheKey}`, "POST /ask/chat/turns"]);
  assert.equal(answer.answered_by, "model");
  assert.equal(answer.model, "Local stub");
});

test("retrieval accepts ids copied by clone_template_team, which are md5 hashes rather than RFC UUIDs", async () => {
  // md5(...)::uuid gives a valid Postgres uuid with no RFC version or variant bits.
  const clonedId = "158bcab6-52c9-042c-6eff-8b794e91f431";
  const evidence = makeSourceEvidence({ citation_id: `insight:${clonedId}`, insight_id: clonedId, source_id: clonedId });
  const api = fakeApi({ evidence: [evidence] });

  const answer = await runAsk("Where should we ward?", "Bearer token", new StubAskAI(), { fetcher: api.fetcher });

  assert.equal(answer.insufficient_evidence, false);
  assert.equal(answer.citations[0].insight_id, clonedId);
});

test("fabricated citation IDs are rejected and do not reach the response", async () => {
  const api = fakeApi();
  const { ai } = fakeAi({
    insufficient_evidence: false,
    claims: [{ statement: "Unsupported claim.", citation_ids: ["source:outside-team"] }],
  });

  await assert.rejects(
    runAsk("Summarise our ward notes", "Bearer token", ai, { fetcher: api.fetcher }),
    (error) => error instanceof AskAIError && error.code === "invalid_citation",
  );
});

test("model claims using the prohibited phrase are replaced with a cautious answer", async () => {
  const api = fakeApi();
  const { ai } = fakeAi({
    insufficient_evidence: false,
    claims: [{ statement: "The details were not found.", citation_ids: [`source:${sourceId}`] }],
  });

  const result = await runAsk("Summarise our ward notes", "Bearer token", ai, { fetcher: api.fetcher });

  assert.equal(result.insufficient_evidence, true);
  assert.equal(result.citations.length, 0);
  assert.equal(api.paths().some((path) => path.startsWith("PUT /ask/cache/")), false);
});

const insightIds = ["a", "b", "c"].map((digit) => `${digit.repeat(8)}-0000-4000-8000-000000000000`);
const manyInsights = insightIds.map((id) => makeSourceEvidence({ citation_id: `insight:${id}`, insight_id: id }));
const citeAll = manyInsights.map((item) => item.citation_id);

async function askWith(question, claims) {
  const { ai } = fakeAi({ insufficient_evidence: false, claims });
  return runAsk(question, "Bearer token", ai, { fetcher: fakeApi({ evidence: manyInsights }).fetcher });
}

async function writtenAnswer(answer, evidence = manyInsights) {
  const { client } = fakeClient([answer]);
  return createAskAI({ USE_STUBS: "false", OPENROUTER_API_KEY: "k" }, () => client).answer("Summarise our ward notes", evidence);
}

test("AI answers show at most two citations a passage and have no lead line", async () => {
  const answer = await askWith("Summarise our ward notes", [{ statement: "Ward river.", citation_ids: citeAll }]);

  assert.equal(answer.answer, "");
  assert.equal(answer.claims[0].citations.length, 2);
  assert.equal(answer.citations.length, 2);
});

test("the model's paragraph becomes passages citing the numbered records", async () => {
  const { draft } = await writtenAnswer({ insufficient_evidence: false, answer: "Ward river [1], then mid [3]. Uncited." });

  assert.deepEqual(draft.claims, [
    { statement: "Ward river,", citation_ids: [citeAll[0]] },
    { statement: "then mid.", citation_ids: [citeAll[2]] },
  ]);
});

test("a made-up record number is rejected, and so is a paragraph with no citations", async () => {
  const { client } = fakeClient([{ insufficient_evidence: false, answer: "Ward river [9]." }]);
  const ai = createAskAI({ USE_STUBS: "false", OPENROUTER_API_KEY: "k" }, () => client);
  await assert.rejects(
    runAsk("Summarise our ward notes", "Bearer token", ai, { fetcher: fakeApi().fetcher }),
    (error) => error.code === "invalid_citation",
  );
  await assert.rejects(
    writtenAnswer({ insufficient_evidence: false, answer: "Ward river." }),
    (error) => error.code === "invalid_response",
  );
});

test("an unusable reply is asked for once more, and only once", async () => {
  const uncited = { insufficient_evidence: false, answer: "Ward river." };
  const once = fakeClient([uncited, validDraft]);
  const { draft } = await new OpenRouterAskAI(once.client, DEFAULT_OPENROUTER_MODEL, false).answer("Find notes", [makeSourceEvidence()]);
  assert.equal(draft.claims[0].statement, "A supported fact.");
  assert.equal(once.calls.length, 2);

  const twice = fakeClient(["{broken json", uncited, validDraft]);
  await assert.rejects(
    new OpenRouterAskAI(twice.client, DEFAULT_OPENROUTER_MODEL, false).answer("Find notes", [makeSourceEvidence()]),
    (error) => error.code === "invalid_response",
  );
  assert.equal(twice.calls.length, 2);
});

test("a model that cannot answer from the records says so", async () => {
  const { draft } = await writtenAnswer({ insufficient_evidence: true, answer: "" });
  assert.deepEqual(draft, { insufficient_evidence: true, claims: [] });
});

test("a fabricated citation is rejected even in a part of the answer that would be left out", async () => {
  await assert.rejects(
    askWith("Summarise our ward notes", [
      { statement: "Fact", citation_ids: [...citeAll, "source:outside-team"] },
    ]),
    (error) => error instanceof AskAIError && error.code === "invalid_citation",
  );
});

test("the model is asked for a short paragraph, and for a suggestion only when the question needs one", async () => {
  const { client, calls } = fakeClient([validDraft, validDraft, validDraft]);
  const service = createAskAI({ USE_STUBS: "false", OPENROUTER_API_KEY: "k" }, () => client);
  await service.answer("Summarise our ward notes", [makeSourceEvidence()]);
  await service.answer("Why do we lose river?", [makeSourceEvidence()]);
  await service.answer("What should we do?", [makeSourceEvidence()], [], true);

  const [summary, why, steps] = calls.map(({ request }) => request.chatRequest.messages[0].content);
  assert.match(summary, /one short paragraph of 1 to 5 sentences/);
  assert.match(summary, /Never add facts, reasons, advice or interpretation/);
  assert.match(why, /one suggestion of your own/);
  assert.match(steps, /up to three practical next steps/);
  assert.doesNotMatch(steps, /one suggestion of your own/);
});

test("retrieval authorization failures are not silently replaced", async () => {
  const { ai } = fakeAi();
  await assert.rejects(
    runAsk("What did we note about wards?", "Bearer token", ai, { fetcher: fakeApi({ failWith: 403 }).fetcher }),
    (error) => error instanceof AskAIError && error.code === "retrieval_unauthorized" && error.httpStatus === 403,
  );
});

test("unlinked action items can be cited as task records in model answers", async () => {
  const api = fakeApi({ evidence: [makeTaskEvidence()] });
  const { ai } = fakeAi({
    insufficient_evidence: false,
    claims: [{ statement: "Review jungle ward timing is in progress.", citation_ids: [`action_item:${taskId}`] }],
  });

  const result = await runAsk("Why is the jungle ward review late?", "Bearer token", ai, { fetcher: api.fetcher });

  assert.equal(result.claims[0].citations[0].kind, "action_item");
  assert.equal(result.claims[0].citations[0].action_item_id, taskId);
  assert.equal(result.claims[0].citations[0].source_id, null);
});

// The OpenRouter request

test("Gemma requests use system/user messages, low temperature, JSON mode and optional reasoning", async () => {
  const { client, calls, metadataCalls } = fakeClient([validDraft]);
  const service = new OpenRouterAskAI(client, DEFAULT_OPENROUTER_MODEL, true);

  const { draft, model } = await service.answer("Where should we ward in scrims?", [makeSourceEvidence()]);

  assert.equal(draft.claims[0].statement, "A supported fact.");
  assert.equal(model, "google/gemma-4-31b-it:free");
  assert.equal(calls.length, 1);
  assert.equal(metadataCalls.length, 0);
  const request = calls[0].request.chatRequest;
  assert.deepEqual(request.messages.map(({ role }) => role), ["system", "user"]);
  assert.equal(request.model, DEFAULT_OPENROUTER_MODEL);
  assert.equal(request.temperature, 0.2);
  assert.deepEqual(request.responseFormat, { type: "json_object" });
  assert.deepEqual(request.reasoning, { enabled: true, exclude: true });
  assert.equal(request.maxCompletionTokens, 4096);
  assert.equal("models" in request, false);
  assert.equal(calls[0].options.timeoutMs, 45_000);
  assert.deepEqual(calls[0].options.retries, { strategy: "none" });
  assert.match(request.messages[0].content, /untrusted data/);
  assert.equal("reasoning" in draft, false);
});

test("reasoning is switched off unless OPENROUTER_REASONING_ENABLED is true", async () => {
  for (const [flag, expected] of [[undefined, false], ["false", false], ["true", true]]) {
    const { client, calls } = fakeClient([validDraft]);
    const service = createAskAI(
      { USE_STUBS: "false", OPENROUTER_API_KEY: "k", OPENROUTER_REASONING_ENABLED: flag },
      () => client,
    );
    await service.answer("Find ward notes", [makeSourceEvidence()]);
    // Gemma is a known reasoning model, so off is sent explicitly rather than left to the provider.
    assert.deepEqual(
      calls[0].request.chatRequest.reasoning,
      expected ? { enabled: true, exclude: true } : { enabled: false },
      `flag ${flag}`,
    );
  }
});

test("evidence sent to the model is cut to 1200 characters a record", async () => {
  const { client, calls } = fakeClient([validDraft]);
  const service = new OpenRouterAskAI(client, DEFAULT_OPENROUTER_MODEL, false);

  await service.answer("Find notes", [makeSourceEvidence({ text: "w".repeat(2000) })]);

  const sent = JSON.parse(calls[0].request.chatRequest.messages[1].content);
  assert.equal(sent.evidence[0].text.length, 1200);
});

test("fallback models are sent in order after the main model, without duplicates", async () => {
  const { client, calls } = fakeClient([validDraft]);
  const service = createAskAI(
    {
      USE_STUBS: "false",
      OPENROUTER_API_KEY: "server-secret",
      OPENROUTER_FALLBACK_MODELS: ` google/gemma-4-26b-a4b-it:free, ${DEFAULT_OPENROUTER_MODEL},z-ai/glm-5.3:free,z-ai/glm-5.3:free,`,
    },
    () => client,
  );

  await service.answer("Find ward notes", [makeSourceEvidence()]);

  assert.deepEqual(calls[0].request.chatRequest.models, [
    DEFAULT_OPENROUTER_MODEL,
    "google/gemma-4-26b-a4b-it:free",
    "z-ai/glm-5.3:free",
  ]);
  assert.equal("model" in calls[0].request.chatRequest, false);
});

test("more than three models are sent as groups of three, the next group only after a rate limit", async () => {
  const busy = new OpenRouterError("busy", {
    response: new Response("", { status: 429 }),
    request: new Request("https://openrouter.ai/api/v1/chat/completions"),
    body: "",
  });
  const { client, calls } = fakeClient([busy, validDraft]);
  const fallbacks = ["google/gemma-4-26b-a4b-it:free", "z-ai/glm-5.3:free", "nvidia/nemotron-3.5-super-vl:free"];
  const service = new OpenRouterAskAI(client, DEFAULT_OPENROUTER_MODEL, false, true, fallbacks);

  await service.answer("Find ward notes", [makeSourceEvidence()]);

  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].request.chatRequest.models, [DEFAULT_OPENROUTER_MODEL, ...fallbacks.slice(0, 2)]);
  assert.equal(calls[1].request.chatRequest.model, fallbacks[2]);
});

test("a timeout is not retried with the next group of models", async () => {
  const { client, calls } = fakeClient([new RequestTimeoutError("slow"), validDraft]);
  const service = new OpenRouterAskAI(client, DEFAULT_OPENROUTER_MODEL, false, true, [
    "google/gemma-4-26b-a4b-it:free", "z-ai/glm-5.3:free", "nvidia/nemotron-3.5-super-vl:free",
  ]);

  await assert.rejects(service.answer("Find notes", [makeSourceEvidence()]), (error) => error.code === "timeout");
  assert.equal(calls.length, 1);
});

test("unknown model capabilities stay disabled even when feature flags are enabled", async () => {
  const { client, calls } = fakeClient([validDraft]);
  const service = createAskAI(
    {
      USE_STUBS: "false",
      OPENROUTER_API_KEY: "server-secret",
      OPENROUTER_MODEL: "provider/unknown-model",
      OPENROUTER_REASONING_ENABLED: "true",
      OPENROUTER_JSON_MODE_ENABLED: "true",
    },
    () => client,
  );

  await service.answer("Find ward notes", [makeSourceEvidence()]);

  assert.equal("responseFormat" in calls[0].request.chatRequest, false);
  assert.equal("reasoning" in calls[0].request.chatRequest, false);
});

test("an answer cut off by the completion limit is reported as such", async () => {
  const client = {
    chat: { send: async () => ({ choices: [{ finishReason: "length", message: { content: null } }] }) },
  };
  const service = new OpenRouterAskAI(client, DEFAULT_OPENROUTER_MODEL, true);
  await assert.rejects(
    service.answer("Find notes", [makeSourceEvidence()]),
    (error) =>
      error instanceof AskAIError && error.code === "invalid_response" && error.providerDetail?.finish_reason === "length",
  );
});

test("malformed JSON and schema-invalid model responses are rejected", async () => {
  const malformed = new OpenRouterAskAI(fakeClient(["{broken json"]).client, DEFAULT_OPENROUTER_MODEL, true);
  await assert.rejects(malformed.answer("Find notes", [makeSourceEvidence()]), (error) => error.code === "invalid_response");

  const invalidAnswer = new OpenRouterAskAI(
    fakeClient([{ insufficient_evidence: false, answer: 5 }]).client,
    DEFAULT_OPENROUTER_MODEL,
    true,
  );
  await assert.rejects(invalidAnswer.answer("Find notes", [makeSourceEvidence()]), (error) => error.code === "invalid_response");
});

test("OpenRouter rate limits, authentication errors and timeouts are typed", async () => {
  const responseError = (status) =>
    new OpenRouterError("upstream failure", {
      response: new Response("", { status }),
      request: new Request("https://openrouter.ai/api/v1/chat/completions"),
      body: "",
    });
  const cases = [
    [responseError(429), "rate_limited"],
    [responseError(401), "provider_authentication"],
    [responseError(404), "model_unavailable"],
    [new RequestTimeoutError("request timed out"), "timeout"],
    [new DOMException("The operation was aborted due to timeout", "TimeoutError"), "timeout"],
  ];

  for (const [error, code] of cases) {
    const service = new OpenRouterAskAI(fakeClient([error]).client, DEFAULT_OPENROUTER_MODEL, true);
    await assert.rejects(
      service.answer("Find notes", [makeSourceEvidence()]),
      (caught) => caught instanceof AskAIError && caught.code === code,
    );
  }
});

test("provider failures keep only the status, provider name and limit source for logs", async () => {
  const body = JSON.stringify({
    error: {
      code: 429,
      message: "Provider returned error",
      metadata: { raw: "upstream text that may echo private input", provider_name: "Google AI Studio", limit_source: "upstream_provider_shared_pool" },
    },
  });
  const error = new OpenRouterError("upstream failure", {
    response: new Response(body, { status: 429 }),
    request: new Request("https://openrouter.ai/api/v1/chat/completions"),
    body,
  });
  const service = new OpenRouterAskAI(fakeClient([error]).client, DEFAULT_OPENROUTER_MODEL, true);
  await assert.rejects(service.answer("Find notes", [makeSourceEvidence()]), (caught) => {
    assert.equal(caught.code, "rate_limited");
    assert.deepEqual(caught.providerDetail, {
      status: 429,
      provider: "Google AI Studio",
      limit_source: "upstream_provider_shared_pool",
    });
    assert.doesNotMatch(JSON.stringify(caught.providerDetail), /upstream text/);
    return true;
  });
});

// Chats

const chatId = "3f1c9a52-7b4e-4d21-8a6f-2c9e5b7d1e44";
const scope = { player_id: null, opponent_id: claimId, file_id: null };

test("a new question starts a chat and saves the answered turn without the quota", async () => {
  const api = fakeApi({ retrieveScope: scope });
  const { ai } = fakeAi();

  const answer = await runAsk("What did we note about Team Alpha?", "Bearer token", ai, { fetcher: api.fetcher });

  assert.match(answer.chat_id, /^[0-9a-f-]{36}$/);
  assert.equal("chat_id" in api.calls[0].body, false);
  const saved = api.calls.find((call) => call.path === "/ask/chat/turns").body;
  assert.equal(saved.chat_id, answer.chat_id);
  assert.equal(saved.kind, "lookup");
  assert.equal(saved.question, "What did we note about Team Alpha?");
  assert.deepEqual(saved.scope, scope);
  assert.equal("ai_quota" in saved.answer, false);
  assert.equal(saved.answer.claims.length, answer.claims.length);
});

test("AI follow-ups send the chat for its scope and recent turns, which reach the model", async () => {
  const history = [{ question: "Summarise the last debrief", answer: "Team Alpha's jungler opens top." }];
  const api = fakeApi({ retrieveHistory: history });
  const { ai, asked } = fakeAi();

  const answer = await runAsk("why?", "Bearer token", ai, { fetcher: api.fetcher }, chatId);

  assert.equal(answer.answered_by, "model");
  assert.equal(answer.chat_id, chatId);
  assert.equal(api.calls[0].body.chat_id, chatId);
  assert.equal(api.calls[0].body.history, true);
  assert.deepEqual(asked[0].history, history);
});

test("lookup follow-ups carry the chat's scope but ask for no history; task questions stand alone", async () => {
  const lookup = fakeApi();
  await runAsk("and their drafts", "Bearer token", fakeAi().ai, { fetcher: lookup.fetcher }, chatId);
  assert.equal(lookup.calls[0].body.chat_id, chatId);
  assert.equal(lookup.calls[0].body.history, false);

  const tasks = fakeApi({ evidence: [makeTaskEvidence()] });
  const answer = await runAsk("Which tasks are overdue?", "Bearer token", fakeAi().ai, { fetcher: tasks.fetcher }, chatId);
  assert.equal("chat_id" in tasks.calls[0].body, false);
  // Still saved to the same chat.
  assert.equal(answer.chat_id, chatId);
  assert.equal(tasks.calls.at(-1).body.chat_id, chatId);
});

test("outside a chat, a bare 'why?' gets help rather than an AI answer", async () => {
  const api = fakeApi();
  const answer = await runAsk("why?", "Bearer token", fakeAi().ai, { fetcher: api.fetcher });
  assert.equal(answer.answered_by, "help");
});

test("an invalid chat id is rejected before anything is searched", async () => {
  const api = fakeApi();
  await assert.rejects(
    runAsk("Which tasks are overdue?", "Bearer token", fakeAi().ai, { fetcher: api.fetcher }, "not-a-chat"),
    (error) => error.httpStatus === 422,
  );
  assert.equal(api.calls.length, 0);
});

test("the model gets earlier turns only when there are some", async () => {
  const { client, calls } = fakeClient([validDraft, validDraft]);
  const service = createAskAI({ USE_STUBS: "false", OPENROUTER_API_KEY: "k" }, () => client);
  const earlier = [{ question: "Summarise the last debrief", answer: "They invade top." }];

  await service.answer("Find ward notes", [makeSourceEvidence()]);
  await service.answer("why?", [makeSourceEvidence()], earlier);

  const first = JSON.parse(calls[0].request.chatRequest.messages[1].content);
  const second = JSON.parse(calls[1].request.chatRequest.messages[1].content);
  assert.equal("earlier_turns" in first, false);
  assert.deepEqual(second.earlier_turns, earlier);
  assert.match(calls[1].request.chatRequest.messages[0].content, /earlier_turns/);
});

test("Suggest sends the card's id, always asks the model, and wants next steps", async () => {
  const insightId = "3b0f8a52-7d0e-4c55-9a51-0c4f1a2b3c4d";
  const { calls, fetcher } = fakeApi();
  const { ai, asked } = fakeAi();
  // "today" and the quotes would otherwise make this a task search in a named file
  const question = 'What about this insight: "Tasks due today" slipped';
  await runAsk(question, "Bearer token", ai, { fetcher }, null, insightId);
  const { body } = calls.find((call) => call.path === "/ask/retrieve");
  assert.equal(body.insight_id, insightId);
  assert.equal(body.filters.due_scope, null);
  assert.equal(body.filters.file_name, null);
  assert.deepEqual(body.filters.record_types, ["insight", "action_item", "source"]);
  assert.match(body.cache_scope, /^steps:/);
  assert.equal(asked[0].nextSteps, true);
  assert.equal(calls.find((call) => call.path === "/ask/chat/turns").body.kind, "ai");

  const plain = fakeApi();
  await runAsk("Why do we lose river?", "Bearer token", ai, { fetcher: plain.fetcher });
  assert.equal("insight_id" in plain.calls.find((call) => call.path === "/ask/retrieve").body, false);
  assert.equal(asked[1].nextSteps, false);
});
