import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { imageProblem, initials, PLACEHOLDER_AVATARS } from "../lib/avatars.ts";
import { INVITE_ROLES, isStaff, roleAccess } from "../lib/roles.ts";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("every player role has its lane position image", () => {
  const icon = read("../components/RoleIcon.tsx");
  for (const role of ["Top", "Jungle", "Mid", "Bot", "Support"]) {
    const file = `Position_Challenger-${role}.png`;
    assert.match(icon, new RegExp(file.replace(".", "\\.")), role);
    assert.ok(existsSync(new URL(`../public/brand/lane-positions/${file}`, import.meta.url)), file);
  }
});

test("head coaches and coaches are staff; analysts and players aren't", () => {
  assert.equal(isStaff("head_coach"), true);
  assert.equal(isStaff("coach"), true);
  assert.equal(isStaff("analyst"), false);
  assert.equal(isStaff("player"), false);
  assert.equal(isStaff(undefined), false);
});

test("each role maps to what the app shows, matching can() in the API", () => {
  assert.deepEqual(roleAccess("head_coach"), {
    role: "head_coach", staffView: true, manage: true, manageTeam: true, inviteMembers: true, uploads: "coach",
  });
  assert.deepEqual(roleAccess("coach"), {
    role: "coach", staffView: true, manage: true, manageTeam: false, inviteMembers: true, uploads: "coach",
  });
  assert.deepEqual(roleAccess("analyst"), {
    role: "analyst", staffView: true, manage: false, manageTeam: false, inviteMembers: false, uploads: "player",
  });
  assert.deepEqual(roleAccess("player"), {
    role: "player", staffView: false, manage: false, manageTeam: false, inviteMembers: false, uploads: "player",
  });
  // Before /me loads, nothing is allowed.
  assert.deepEqual(roleAccess(undefined), {
    role: null, staffView: false, manage: false, manageTeam: false, inviteMembers: false, uploads: "player",
  });
});

test("head coach can't be invited", () => {
  assert.deepEqual([...INVITE_ROLES], ["coach", "analyst", "player"]);
});

test("the role comes from the membership, not the browser", () => {
  assert.ok(!existsSync(new URL("../components/access/RolePicker.tsx", import.meta.url)));
  assert.doesNotMatch(read("../lib/api.ts"), /X-Ryze-Role/);
  assert.doesNotMatch(read("../lib/session.ts"), /useActiveRole|setActiveRole/);
  assert.doesNotMatch(read("../components/shell/AvatarMenu.tsx"), /switchRole/);
});

test("the access screen resumes setup and finishes only from the invite step", () => {
  const form = read("../components/access/AccessForm.tsx");
  assert.match(form, /type Step = "code" \| "create" \| "profile" \| "invite"/);
  assert.match(form, /result === "setup"/);
  assert.match(form, /api\.finishTeamSetup\(me\.team\.id\)/);
  assert.doesNotMatch(form, /step === "taken"/);
  assert.match(form, /<InviteLinks teamId=/);
});

test("there are 8 placeholder avatars, matching the API's list", () => {
  assert.equal(PLACEHOLDER_AVATARS.length, 8);
  const api = readFileSync(new URL("../../api/app/services/images.py", import.meta.url), "utf8");
  assert.match(api, /\/avatars\/a\{n\}\.svg" for n in range\(1, 9\)/);
  for (const path of PLACEHOLDER_AVATARS) {
    assert.ok(existsSync(new URL(`../public${path}`, import.meta.url)), path);
  }
});

test("pictures must be PNG, JPEG or WebP and 2 MB at most", () => {
  assert.equal(imageProblem({ type: "image/png", size: 1000 }), null);
  assert.equal(imageProblem({ type: "image/webp", size: 2 * 1024 * 1024 }), null);
  assert.match(imageProblem({ type: "image/svg+xml", size: 10 }), /PNG, JPEG or WebP/);
  assert.match(imageProblem({ type: "image/jpeg", size: 2 * 1024 * 1024 + 1 }), /2 MB/);
  assert.match(imageProblem({ type: "image/jpeg", size: 0 }), /empty/);
});

test("initials take up to two words", () => {
  assert.equal(initials("Night Owls"), "NO");
  assert.equal(initials("  solo  "), "S");
  assert.equal(initials("Red Fox Gaming"), "RF");
  assert.equal(initials(""), "?");
});
