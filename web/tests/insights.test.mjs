import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { citationHref } from "../lib/ask-citations.ts";
import { ALL_TASKS_HASH, linkedTasks, PHASE_LABELS, playerTasksHash, prepNotes, suggestQuestion, taskProgress, topicCounts, TOPIC_LABELS } from "../lib/insights.ts";

test("phases and topics match the API's lists", () => {
  const models = readFileSync(new URL("../../api/app/models.py", import.meta.url), "utf8");
  const list = (name) => [...models.match(new RegExp(`^${name} = \\((.*)\\)`, "m"))[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(Object.keys(PHASE_LABELS), list("PHASES"));
  assert.deepEqual(Object.keys(TOPIC_LABELS), list("TOPICS"));
});

test("prep notes keep approved cards only, by topic, the biggest topic first", () => {
  const card = (id, topic, status = "approved") => ({ id, topic, status });
  const groups = prepNotes(
    [card(1, "vision"), card(2, "laning"), card(3, "laning"), card(4, "laning"), card(5, "vision", "suggested"), card(6, null)],
    2,
  );
  assert.deepEqual(groups.map((g) => [g.label, g.total, g.notes.map((n) => n.id)]), [
    ["Laning", 3, [2, 3]],
    ["Vision", 1, [1]],
    ["Other", 1, [6]],
  ]);
  assert.deepEqual(prepNotes([]), []);
});

test("citations open the cited file, VOD moment, drawing, board or task", () => {
  const base = { source_id: "s1", source_kind: "note", vod_seconds: null };
  assert.equal(citationHref(base), "/app/media?file=s1");
  assert.equal(citationHref({ ...base, source_kind: "vod", vod_seconds: 860 }), "/app/vods/s1?t=860");
  assert.equal(citationHref({ ...base, source_kind: "vod" }), "/app/vods/s1");
  assert.equal(
    citationHref({ ...base, source_kind: "vod", vod_seconds: 5, citation_id: "drawing:d1" }),
    "/app/vods/s1?t=5&drawing=d1",
  );
  assert.equal(citationHref({ source_id: null, source_kind: "board", vod_seconds: null, citation_id: "board:b1" }), "/app/media/boards/b1");
  assert.equal(citationHref({ source_id: null, source_kind: null, vod_seconds: null, kind: "action_item", action_item_id: "t1" }), "/app#task-t1");
  assert.equal(citationHref({ source_id: null, source_kind: null, vod_seconds: null }), "/app/media");
});

test("Suggest asks about the card's title, or its shortened text", () => {
  assert.equal(suggestQuestion({ summary: "Late mid arrival.", text: "x" }), "What should we do about this insight: Late mid arrival?");
  const long = suggestQuestion({ summary: null, text: "word ".repeat(400) });
  assert.ok(long.length < 260 && long.endsWith("…?"));
});

test("progress counts each player's open, overdue and done tasks", () => {
  const task = (id, status, overdue = false) => ({ status, overdue, player: id ? { id } : null });
  const progress = taskProgress([
    task("a", "scheduled"),
    task("a", "in_progress", true),
    task("a", "completed"),
    task("a", "suggested"),
    task("b", "completed"),
    task(null, "scheduled"),
  ]);
  assert.deepEqual(Object.fromEntries(progress), { a: { open: 2, overdue: 1, done: 1 }, b: { open: 0, overdue: 0, done: 1 } });
});

test("links to Home's tasks name a player or everyone, and leave task citations alone", () => {
  assert.equal(linkedTasks(playerTasksHash("p1")), "p1");
  assert.equal(linkedTasks(ALL_TASKS_HASH), "");
  for (const hash of ["", "#tasks", "#task-1"]) assert.equal(linkedTasks(hash), null);
});

test("recurring topics are counted, the most common first, and empty without any", () => {
  const topics = ["vision", "laning", "vision", null].map((topic) => ({ topic }));
  assert.deepEqual(topicCounts(topics), [
    { label: "Vision", count: 2 },
    { label: "Laning", count: 1 },
  ]);
  assert.deepEqual(topicCounts([{ topic: null }]), []);
});
