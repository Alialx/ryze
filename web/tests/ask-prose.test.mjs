import assert from "node:assert/strict";
import test from "node:test";

import { citedPassages } from "../lib/ask-prose.ts";

const split = (answer, max = 5) => citedPassages(answer, max).map(({ text, numbers }) => [text, numbers]);

test("a paragraph is split at its markers, with punctuation kept beside the words", () => {
  assert.deepEqual(split("Start bot side [1], and shove mid first [2][3]. Top traded well.[4]"), [
    ["Start bot side,", [1]],
    ["and shove mid first.", [2, 3]],
    ["Top traded well.", [4]],
  ]);
  assert.deepEqual(split("Ward river [1, 2, 1]."), [["Ward river.", [1, 2]]]);
});

test("sentences with no marker are left out, wherever they are", () => {
  assert.deepEqual(split("Here is a summary. Ward river [1]. Good luck!"), [["Ward river.", [1]]]);
  assert.deepEqual(split("Nothing is cited here."), []);
});

test("the end of a sentence stays with it when its marker comes earlier", () => {
  assert.deepEqual(split("We ward river [1] before dragon. Then we reset [2]."), [
    ["We ward river before dragon.", [1]],
    ["Then we reset.", [2]],
  ]);
  assert.deepEqual(split("We ward river [1] before dragon."), [["We ward river before dragon.", [1]]]);
});

test("abbreviations and decimals do not end a sentence", () => {
  assert.deepEqual(split("Our draft vs. Alpha on patch 16.1 worked [1]."), [["Our draft vs. Alpha on patch 16.1 worked.", [1]]]);
});

test("answers stop after the most sentences allowed, never part way through one", () => {
  assert.deepEqual(split("One [1]. Two [2], and more [3]. Three [4].", 2), [
    ["One.", [1]],
    ["Two,", [2]],
    ["and more.", [3]],
  ]);
});
