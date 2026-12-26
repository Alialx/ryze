import assert from "node:assert/strict";
import test from "node:test";

import { answerText, numberCitations } from "../lib/ask-citations.ts";

const cite = (id, overrides = {}) => ({
  citation_id: `insight:${id}`, kind: "source", label: "Scrim review.md", insight_id: id, action_item_id: null,
  source_id: "file-1", source_kind: "note", vod_seconds: null, ...overrides,
});
const claim = (statement, citations) => ({ basis: "fact", statement, citations });
const numbers = (claims) => numberCitations(claims).byClaim.map((cited) => cited.map((source) => source.number));

test("claims citing the same file share one number, shown once per claim", () => {
  const claims = [claim("One", [cite("a"), cite("b")]), claim("Two", [cite("c", { source_id: "file-2" }), cite("a")])];

  assert.deepEqual(numbers(claims), [[1], [1, 2]]);
  assert.equal(numberCitations(claims).sources.length, 2);
});

test("files with the same name keep separate numbers", () => {
  assert.deepEqual(numbers([claim("One", [cite("a"), cite("b", { source_id: "file-2" })])]), [[1, 2]]);
});

test("different moments of one VOD keep separate numbers", () => {
  const vod = (id, seconds) => cite(id, { source_kind: "vod", vod_seconds: seconds });

  assert.deepEqual(numbers([claim("One", [vod("a", 30), vod("b", 95)]), claim("Two", [vod("c", 30)])]), [[1, 2], [1]]);
});

test("tasks from the same file keep separate numbers", () => {
  const task = (id) => cite(id, { citation_id: `action_item:${id}`, kind: "action_item", action_item_id: id, label: "Ward" });

  assert.deepEqual(numbers([claim("One", [task("a")]), claim("Two", [task("b")])]), [[1], [2]]);
});

test("copied text is the answer alone, with a lead line only when the answer shows one", () => {
  const answer = (overrides) => ({
    answer: "From your tasks:", insufficient_evidence: false, claims: [claim("One.", [cite("a")]), claim("Two.", [cite("b")])],
    citations: [], answered_by: "records", model: null, notice: null, suggestions: ["Ask this"], ...overrides,
  });

  assert.equal(answerText(answer()), "From your tasks:\nOne.\nTwo.");
  assert.equal(answerText(answer({ answered_by: "model", answer: "Based on the accessible team records:" })), "One. Two.");
  assert.equal(answerText(answer({ insufficient_evidence: true, claims: [], answer: "Not enough detail." })), "Not enough detail.");
});
