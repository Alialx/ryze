import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { changeAnchor, compareValues, filterChanges, groupImpact, portraitOf } from "../lib/patches.ts";

const change = (name, direction) => ({ name, direction, image: null, roles: [], groups: [] });

test("changes are found by name, with or without punctuation, and by direction", () => {
  const changes = [change("Kai'Sa", "nerf"), change("Nocturne", "buff"), change("Vi", "nerf")];
  const names = (...args) => filterChanges(changes, ...args).map((c) => c.name);
  assert.deepEqual(names("kaisa", "all"), ["Kai'Sa"]);
  assert.deepEqual(names("", "nerf"), ["Kai'Sa", "Vi"]);
  assert.deepEqual(names("noc", "nerf"), []);
  assert.equal(changeAnchor("Kai'Sa"), "change-kai-sa");
});

test("only the numbers that changed are marked", () => {
  const marked = (before, after) => {
    const parts = compareValues(before, after);
    assert.equal(parts.before.map((p) => p.text).join(""), before);
    assert.equal(parts.after.map((p) => p.text).join(""), after);
    return parts.after.filter((p) => p.changed).map((p) => p.text);
  };
  assert.deepEqual(marked("60 / 85 (+80% bonus AD) (+60% AP)", "60 / 85 (+60% bonus AD) (+60% AP)"), ["60%"]);
  assert.deepEqual(marked("70 / 105 / 140", "70 / 115 / 160"), ["115 / 160"]);
  assert.deepEqual(marked("x (1 + .3 per 100%)", "x (1 + .4 per 100%)"), [".4"]);
  assert.deepEqual(marked("3s", "4s"), ["4s"]);
  assert.deepEqual(marked("11 / 10 / 9s", "11s"), ["11s"]);
});

test("a champion's portrait comes from its icon", () => {
  const cdn = "https://ddragon.leagueoflegends.com/cdn";
  assert.equal(portraitOf(`${cdn}/16.23.1/img/champion/Kaisa.png`), `${cdn}/img/champion/loading/Kaisa_0.jpg`);
  assert.equal(portraitOf(`${cdn}/16.23.1/img/item/6699.png`), null);
  assert.equal(portraitOf(null), null);
});

test("impact lists your own team first, then each opponent", () => {
  const item = (champion, opponent) => ({ champion, opponent, opponent_id: opponent && `id-${opponent}` });
  const groups = groupImpact([item("Leona", "Alpha"), item("Rumble", null), item("Vi", "Bravo"), item("Nocturne", "Alpha")]);
  assert.deepEqual(
    groups.map((g) => [g.title, g.items.map((i) => i.champion)]),
    [["Your team", ["Rumble"]], ["Alpha", ["Leona", "Nocturne"]], ["Bravo", ["Vi"]]],
  );
});

test("pictures are allowed from the same hosts as in the API", () => {
  const api = readFileSync(new URL("../../api/app/services/patch_notes.py", import.meta.url), "utf8");
  const config = readFileSync(new URL("../next.config.ts", import.meta.url), "utf8");
  const hosts = [...api.match(/IMAGE_HOSTS = \{([^}]+)\}/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(hosts.length > 0);
  for (const host of hosts) assert.ok(config.includes(`https://${host}/`), host);
});
