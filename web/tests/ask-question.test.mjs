import assert from "node:assert/strict";
import test from "node:test";

import { modelDisplayName, modelLabel, normalizeQuestion, planQuestion, progressMessage, questionHint } from "../lib/ask-question.ts";

test("questions are tidied the same way however they are typed", () => {
  assert.equal(normalizeQuestion("  Summarise   the LAST debrief?? "), "summarise the last debrief");
  assert.equal(normalizeQuestion("What’s “overdue”!"), `what's "overdue"`);
});

test("greetings and questions with nothing to search for get help", () => {
  for (const question of ["hi", "Hello Ryze", "help", "what can you do?", "tell me everything", "???"]) {
    assert.equal(planQuestion(question).kind, "help", question);
  }
});

test("task questions are answered from the task list only", () => {
  const overdue = planQuestion("Which action items are overdue?");
  assert.equal(overdue.kind, "tasks");
  assert.equal(overdue.due_scope, "overdue");
  assert.deepEqual(overdue.record_types, ["action_item"]);

  const mine = planQuestion("Show Player Jungle's action items");
  assert.equal(mine.kind, "tasks");
  assert.deepEqual(mine.keywords, ["player", "jungle"]);

  assert.equal(planQuestion("What's in progress this week?").task_status, "in_progress");
  assert.equal(planQuestion("What's in progress this week?").due_scope, "this_week");
});

test("looking something up returns records, not a model answer", () => {
  const plan = planQuestion("What did we note about Team Alpha?");
  assert.equal(plan.kind, "lookup");
  assert.deepEqual(plan.keywords, ["alpha"]);
  assert.deepEqual(plan.record_types, ["insight", "action_item", "source"]);
});

test("summaries, explanations and advice go to the AI model", () => {
  for (const question of [
    "Summarise the last debrief",
    "Summarize our scrims",
    "Why do we lose second drake?",
    "What should our jungler improve?",
    "Compare Team Alpha and Team Bravo drafts",
    "How do we beat Team Bravo's early game?",
  ]) {
    assert.equal(planQuestion(question).kind, "ai", question);
  }
});

test("asking for the last debrief scopes the search to the newest debrief", () => {
  const plan = planQuestion("Summarise the last debrief");
  assert.equal(plan.latest, true);
  assert.equal(plan.kind_hint, "debrief");
  assert.equal(plan.folder, null);
  assert.deepEqual(plan.keywords, []);
});

test("generic and request words never become search keywords", () => {
  const plan = planQuestion("What should our jungler improve?");
  assert.deepEqual(plan.keywords, ["jungler"]);
  assert.equal(plan.normalized, "what should our jungler improve");
});

test("folders and quoted file names become scopes, never both", () => {
  const folder = planQuestion("Show overdue action items in patch notes");
  assert.equal(folder.folder, "patch-notes");

  const file = planQuestion('Summarise the file "week 4.md" for scrims');
  assert.equal(file.file_name, "week 4.md");
  assert.equal(file.folder, null);
  assert.equal(file.keywords.includes("week"), false);
});

test("the pill says how each kind of question will be answered", () => {
  assert.equal(questionHint(planQuestion("hi")), "Add a player, opponent, file or topic to search for");
  assert.equal(questionHint(planQuestion("Which tasks are overdue?")), "Instant answer from your tasks");
  assert.equal(questionHint(planQuestion("What did we note about Team Alpha?")), "Instant answer from your team's records");
  assert.equal(questionHint(planQuestion("Summarise the last debrief")), "AI answer from your latest debrief · uses 1 AI question");
  assert.equal(questionHint(planQuestion("Why do we lose second drake?")), "AI answer · uses 1 AI question");
});

test("progress text moves on only for AI answers", () => {
  assert.equal(progressMessage("lookup", 20_000), "Finding team records");
  assert.equal(progressMessage("ai", 500), "Finding team records");
  assert.equal(progressMessage("ai", 4_000), "Writing the answer");
  assert.equal(progressMessage("ai", 16_000), "Free AI models can be slow. Still working");
});

test("model names are shown without provider or free suffix", () => {
  assert.equal(modelLabel("google/gemma-4-26b-a4b-it:free"), "gemma-4-26b-a4b-it");
  assert.equal(modelLabel("Local stub"), "Local stub");
});

test("the status card shows models by their plain names", () => {
  assert.equal(modelDisplayName("google/gemma-4-31b-it:free"), "Gemma 4 31b");
  assert.equal(modelDisplayName("google/gemma-4-26b-a4b-it:free"), "Gemma 4 26b a4b");
  assert.equal(modelDisplayName("z-ai/glm-5.3:free"), "GLM 5.3");
  assert.equal(modelDisplayName("nvidia/nemotron-3.5-super-vl:free"), "Nemotron 3.5 super vl");
  assert.equal(modelDisplayName("acme/swift-2-mini:free"), "Swift 2 mini");
  assert.equal(modelDisplayName("Local stub"), "Local stub");
});

test("in a chat, a bare follow-up asking why or how is an AI question", () => {
  assert.equal(planQuestion("why?").kind, "help");
  assert.equal(planQuestion("why?", { followUp: true }).kind, "ai");
  assert.equal(planQuestion("how do we fix it?", { followUp: true }).kind, "ai");
  assert.equal(planQuestion("hi", { followUp: true }).kind, "help");
  assert.equal(planQuestion("thanks", { followUp: true }).kind, "help");
});
