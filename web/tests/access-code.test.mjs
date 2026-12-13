import assert from "node:assert/strict";
import test from "node:test";

import { accessCodeBoxes, formatAccessCode, isCompleteAccessCode } from "../lib/access-code.ts";

const type = (text) => Array.from(text).reduce((value, character) => formatAccessCode(value + character), "");

test("typing only the characters adds the dashes", () => {
  assert.equal(type("ryzej07k4qx9"), "RYZE-J07-K4QX9");
  assert.equal(type("ryzedev01k4qx9"), "RYZE-DEV01-K4QX9");
  assert.equal(type("RYZE-J07-K4QX9"), "RYZE-J07-K4QX9");
  assert.equal(type("ryzej0723456"), "RYZE-J07-23456");
});

test("pasting copes with spaces, case, missing dashes and extra text", () => {
  for (const text of ["RYZE-J07-K4QX9", " ryze-j07-k4qx9\n", "RYZE J07 K4QX9", "RYZEJ07K4QX9", "RYZE–J07–K4QX9", "RYZE-J07-K4QX9ZZ"]) {
    assert.equal(formatAccessCode(text), "RYZE-J07-K4QX9", text);
  }
  assert.equal(formatAccessCode("RYZE-J100-K4QX9"), "RYZE-J100-K4QX9");
});

test("deleting never gets stuck on a dash", () => {
  let value = "RYZE-J07-K4QX9";
  for (let n = 0; n < 12; n += 1) value = formatAccessCode(value.slice(0, -1));
  assert.equal(value, "");
});

test("only whole codes count as complete", () => {
  assert.ok(isCompleteAccessCode("RYZE-J07-K4QX9"));
  assert.ok(isCompleteAccessCode("RYZE-DEV01-K4QX9"));
  for (const code of ["", "RYZE", "RYZE-J07", "RYZE-J07-K4QX", "RYZE-J-K4QX9"]) assert.ok(!isCompleteAccessCode(code), code);
});

test("there is one box per character, with room for longer labels", () => {
  assert.deepEqual(accessCodeBoxes("").map((group) => group.length), [4, 3, 5]);
  assert.deepEqual(accessCodeBoxes("RYZE-DEV01-K").map((group) => group.length), [4, 5, 5]);
});
