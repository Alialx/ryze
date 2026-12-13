import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const icon = read("../components/RoleIcon.tsx");

test("every player role has its lane position image", () => {
  for (const role of ["Top", "Jungle", "Mid", "Bot", "Support"]) {
    const file = `Position_Challenger-${role}.png`;
    assert.match(icon, new RegExp(file.replace(".", "\\.")), role);
    assert.ok(existsSync(new URL(`../public/brand/lane-positions/${file}`, import.meta.url)), file);
  }
});

test("the access code screen asks for a role before opening the app", () => {
  const form = read("../components/access/AccessForm.tsx");
  assert.match(form, /status === "choosing"/);
  assert.match(form, /<RolePicker onChosen=/);
  assert.doesNotMatch(read("../lib/session.ts"), /setActiveRole\("coach"\)/);
});
