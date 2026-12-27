import assert from "node:assert/strict";
import test from "node:test";

import {
  avatarStack,
  changeBadge,
  staysListed,
  dueDate,
  groupByDay,
  shortDate,
  summaryLine,
  taskStatusPill,
  timeOfDay,
} from "../lib/home.ts";
import { initials } from "../lib/avatars.ts";

test("the greeting follows the time of day", () => {
  assert.equal(timeOfDay(null), "Hello");
  assert.equal(timeOfDay(8), "Good morning");
  assert.equal(timeOfDay(13), "Good afternoon");
  assert.equal(timeOfDay(19), "Good evening");
});

test("the summary line leaves out parts that are 0", () => {
  assert.equal(summaryLine({ due_today: 2, open_action_items: 6, to_review: 3 }), "2 due today · 6 open action items · 3 to review");
  assert.equal(summaryLine({ due_today: 0, open_action_items: 1, to_review: 0 }), "1 open action item");
  assert.equal(summaryLine({ due_today: 0, open_action_items: 0, to_review: 0 }), "");
});

test("change badges compare with last week", () => {
  assert.deepEqual(changeBadge({ value: 110, previous: 100 }), { text: "+10%", negative: false });
  assert.deepEqual(changeBadge({ value: 95, previous: 100 }), { text: "−5%", negative: true });
  assert.deepEqual(changeBadge({ value: 0.6, previous: 0 }), { text: "+0.6", negative: false });
  assert.deepEqual(changeBadge({ value: 0, previous: 0 }), { text: "No change", negative: false });
  assert.deepEqual(changeBadge({ value: 4, previous: 4 }), { text: "No change", negative: false });
});

test("avatars show initials and at most 5, then +N", () => {
  assert.equal(initials("Player Top"), "PT");
  assert.equal(initials(" ryze "), "R");
  assert.equal(initials("Team Alpha Bravo"), "TA");
  assert.deepEqual(avatarStack([1, 2, 3, 4, 5, 6, 7]), { shown: [1, 2, 3, 4, 5], more: 2 });
  assert.deepEqual(avatarStack([1, 2]), { shown: [1, 2], more: 0 });
});

test("overdue wins over the stored status", () => {
  assert.equal(taskStatusPill({ status: "scheduled", overdue: true }).label, "Overdue");
  assert.equal(taskStatusPill({ status: "in_progress", overdue: false }).label, "In progress");
  assert.equal(taskStatusPill({ status: "suggested", overdue: false }).label, "Suggested");
});

test("the schedule groups events by the viewer's day, today first", () => {
  const at = (day, hour) => new Date(2026, 11, day, hour).toISOString();
  const groups = groupByDay(
    [{ starts_at: at(14, 10) }, { starts_at: at(14, 15) }, { starts_at: at(15, 19) }, { starts_at: at(17, 18) }],
    "2026-12-14",
  );
  assert.deepEqual(groups.map((g) => [g.label, g.events.length]), [["Today", 2], ["Tomorrow", 1], ["Thu 17", 1]]);
  assert.equal(shortDate("2026-12-13"), "Dec 13, 2026");
});

test("due dates show the year only when it is not this year", () => {
  assert.equal(dueDate("2026-12-29", 2026), "Dec 29");
  assert.equal(dueDate("2027-01-01", 2026), "Jan 1, 2027");
});

test("a swiped task leaves the lists it no longer belongs in", () => {
  const open = { view: "all", status: "", open_only: true };
  assert.deepEqual(["scheduled", "in_progress", "completed", "dismissed"].map((s) => staysListed(open, s)), [true, true, false, false]);
  assert.equal(staysListed({ view: "ai" }, "scheduled"), false, "an approved suggestion");
  assert.equal(staysListed({ view: "overdue" }, "completed"), false);
  assert.equal(staysListed({ view: "all", status: "completed" }, "scheduled"), false, "a reopened task");
  assert.equal(staysListed({ view: "all", open_only: false }, "completed"), true, "opened from a link");
});
