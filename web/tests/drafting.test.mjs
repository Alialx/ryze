import assert from "node:assert/strict";
import { test } from "node:test";

import {
  assignRoles, findChampions, groupSeries, openRoles, picksOf, placeChampion, positionsOf, prepIdeas, slots, suggest, swapRole, turnAt, TURN_COUNT, unavailable,
} from "../lib/drafting.ts";

const ROLES = new Map([
  ["Ahri", ["mid"]], ["Annie", ["mid", "support"]], ["Leona", ["support"]], ["Sylas", ["mid", "jungle"]], ["Jinx", ["bot"]], ["Ornn", ["top"]],
]);
const NO_PREP = { pools: {}, priority: [], bans: [] };
const draft = (changes) => ({ turns: [], we_pick_first: true, locked: [], prep: NO_PREP, ...changes });
const bans = (n) => Array(n).fill(null);
const PLAYERS = [
  { id: "m", ign: "Player Mid", role: "mid" },
  { id: "s", ign: "Player Support", role: "support" },
];
const context = {
  drafts: 4,
  patch: "26.24",
  champions: {
    Leona: { picked: 3, banned: 0, notes: 1, patch: "buff" },
    Ahri: { picked: 0, banned: 2, notes: 0, patch: "nerf" },
    Ornn: { picked: 0, banned: 0, notes: 0, patch: "buff" },
  },
};
const ask = (changes) => suggest({ draft: draft(changes), players: PLAYERS, roles: ROLES, context, opponent: "Team Alpha" });

test("turns follow the tournament draft, from either side of the pick order", () => {
  const order = (first) => Array.from({ length: TURN_COUNT }, (_, n) => (turnAt(n, first).team === "ours" ? "A" : "B")).join("");
  assert.equal(order(true), "ABABABABBAABBABABAAB");
  assert.equal(order(false), "BABABABAABBAABABABBA");
  assert.equal(turnAt(6, true).kind, "pick");
  assert.equal(turnAt(12, true).kind, "ban");
  assert.equal(turnAt(20, true), null);
  for (const team of ["ours", "theirs"]) for (const kind of ["ban", "pick"]) assert.equal(slots(draft(), team, kind).length, 5);
  assert.deepEqual(picksOf(draft({ turns: [...bans(6), "Ahri", "Jinx", "Leona"] }), "theirs"), ["Jinx", "Leona"]);
});

test("a position is open until the picks fill it however they are arranged", () => {
  assert.deepEqual(openRoles(["Ahri"], ROLES), ["top", "jungle", "bot", "support"]);
  assert.ok(openRoles(["Annie"], ROLES).includes("mid"));
  assert.deepEqual(openRoles(["Annie", "Ahri"], ROLES), ["top", "jungle", "bot"]);
  assert.deepEqual(assignRoles(["Annie", "Ahri"], ROLES), { support: "Annie", mid: "Ahri" });
  // Two mids that go nowhere else still both get a place
  assert.equal(Object.keys(assignRoles(["Ahri", "Ahri2"], new Map([["Ahri", ["mid"]], ["Ahri2", ["mid"]]]))).length, 2);
});

test("our picks come from priorities and the pools of open positions, with their reasons", () => {
  const prep = { pools: { m: ["Ahri", "Sylas"], s: ["Leona"] }, priority: ["Leona"], bans: [] };
  assert.deepEqual(ask({ turns: bans(6), prep }), [
    { id: "Leona", reasons: ["Priority pick", "In Player Support's pool", "Buffed in 26.24"] },
    { id: "Sylas", reasons: ["In Player Mid's pool"] },
    { id: "Ahri", reasons: ["In Player Mid's pool", "Nerfed in 26.24"] },
  ]);
  // Mid is filled, and Leona is locked by an earlier game
  assert.deepEqual(ask({ turns: [...bans(6), "Ahri", "Jinx", "Ornn"], prep, locked: ["Leona"] }), []);
});

test("our bans come from targets, saved drafts and notes; a patch change alone is no reason", () => {
  assert.deepEqual(ask({ prep: { ...NO_PREP, bans: ["Jinx"] } }), [
    { id: "Leona", reasons: ["Team Alpha picked it in 3 of 4 saved drafts", "In 1 note on Team Alpha", "Buffed in 26.24"] },
    { id: "Jinx", reasons: ["Target ban"] },
  ]);
});

test("on the opponent's turn only what they did before shows", () => {
  const prep = { ...NO_PREP, priority: ["Jinx"], bans: ["Jinx"] };
  assert.deepEqual(ask({ turns: [null], prep }), [{ id: "Ahri", reasons: ["Team Alpha banned it in 2 of 4 saved drafts", "Nerfed in 26.24"] }]);
  assert.deepEqual(ask({ turns: [...bans(6), "Ahri"], prep }).map((s) => s.id), ["Leona"]);
  assert.deepEqual(ask({ turns: bans(20), prep }), []);
});

test("an opponent's notes and drafts give ideas for priority picks and target bans", () => {
  const known = {
    ...context,
    champions: { ...context.champions, Jinx: { picked: 0, banned: 0, notes: 0, our_notes: 1, patch: null }, Sylas: { picked: 0, banned: 0, notes: 0, patch: "buff" } },
  };
  const ideas = (changes, locked = []) =>
    prepIdeas({ draft: { prep: { ...NO_PREP, pools: { m: ["Ahri", "Sylas"], s: ["Leona"] }, ...changes }, locked }, players: PLAYERS, context: known, opponent: "Team Alpha" });
  const { priority, bans } = ideas({});
  assert.deepEqual(priority, [
    { id: "Leona", reasons: ["Team Alpha picked it in 3 of 4 saved drafts", "In Player Support's pool", "Buffed in 26.24"] },
    { id: "Jinx", reasons: ["In 1 note on what we play against Team Alpha"] },
    { id: "Sylas", reasons: ["In Player Mid's pool", "Buffed in 26.24"] },
  ]);
  assert.deepEqual(bans, [{ id: "Leona", reasons: ["Team Alpha picked it in 3 of 4 saved drafts", "In 1 note on Team Alpha", "Buffed in 26.24"] }]);
  // Decided or locked champions aren't suggested again
  assert.deepEqual(ideas({ bans: ["Leona"] }, ["Jinx"]), { priority: [priority[2]], bans: [] });
  assert.deepEqual(prepIdeas({ draft: draft(), players: PLAYERS, context: undefined, opponent: "x" }), { priority: [], bans: [] });
});

test("a team comp gives each champion one position", () => {
  assert.deepEqual(placeChampion({ mid: "Ahri", top: "Ornn" }, "support", "Ahri"), { top: "Ornn", support: "Ahri" });
  assert.deepEqual(placeChampion({ mid: "Ahri", top: "Ornn" }, "mid", undefined), { top: "Ornn" });
});

test("used and locked champions say why they can't be chosen", () => {
  const gone = unavailable(draft({ turns: ["Ahri", ...bans(5), "Jinx"], locked: ["Ornn"] }));
  assert.deepEqual(Object.fromEntries(gone), { Ornn: "Picked earlier in this series", Ahri: "Banned", Jinx: "Picked" });
});

test("champions are found without punctuation, by position", () => {
  const list = [{ id: "Kaisa", name: "Kai'Sa", roles: ["bot"] }, { id: "Ahri", name: "Ahri", roles: ["mid"] }];
  assert.deepEqual(findChampions(list, "kaisa", "").map((c) => c.id), ["Kaisa"]);
  assert.deepEqual(findChampions(list, "", "mid").map((c) => c.id), ["Ahri"]);
});

test("positions swap, and are worked out again once the picks change", () => {
  assert.deepEqual(swapRole({ mid: "Annie", support: "Leona" }, "mid", "Leona"), { mid: "Leona", support: "Annie" });
  const saved = { support: "Ahri", mid: "Annie" };
  assert.deepEqual(positionsOf(saved, ["Ahri", "Annie"], ROLES), saved);
  assert.deepEqual(positionsOf(saved, ["Ahri", "Leona"], ROLES), { mid: "Ahri", support: "Leona" });
});

test("drafts group into series, games in order", () => {
  const game = (id, series_id, n) => ({ id, series_id, game: n });
  const groups = groupSeries([game("c", "new", 1), game("b", "old", 2), game("a", "old", 1)]);
  assert.deepEqual(groups.map((games) => games.map((g) => g.id)), [["c"], ["a", "b"]]);
});
