import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import {
  applyLive,
  CATEGORY_LABELS,
  colorToken,
  COLORS,
  textOn,
  hitTest,
  moveShape,
  nameTags,
  noteAnchor,
  noteShift,
  placeImage,
  shapeFromDrag,
  thinPoints,
  toFraction,
  touchedBy,
  videoTime,
} from "../lib/drawing.ts";
import { pasteContent } from "../lib/clipboard.ts";
import { followEvents } from "../lib/uploads.ts";

const WIDE = 16 / 9;
const circle = (id, x, y, author = "a", r = 0.1) => ({
  id, type: "circle", color: "purple", x, y, r, author_id: author, author_name: `Name ${author}`,
});
const canvas = (shapes, version = 1) => ({ id: "c", name: null, version, shapes, people: [] });

test("positions are fractions, kept inside the frame", () => {
  assert.equal(toFraction(150, 100, 200), 0.25);
  assert.equal(toFraction(50, 100, 200), 0);
  assert.equal(toFraction(500, 100, 200), 1);
  assert.equal(toFraction(10, 0, 0), 0);
});

test("a drag makes the chosen shape, and a stray click makes nothing", () => {
  assert.deepEqual(shapeFromDrag("arrow", [[0.1, 0.1], [0.3, 0.1]], "blue", "x", WIDE), {
    id: "x", color: "blue", type: "arrow", from: [0.1, 0.1], to: [0.3, 0.1],
  });
  // Vertical distance counts by the frame's shape, so circles pass through the pointer.
  const drawn = shapeFromDrag("circle", [[0.5, 0.5], [0.5, 0.5 + 0.1 * WIDE]], "blue", "x", WIDE);
  assert.equal(drawn.r, 0.1);
  assert.equal(shapeFromDrag("circle", [[0.5, 0.5], [0.501, 0.5]], "blue", "x", WIDE), null);
  assert.equal(shapeFromDrag("pen", [[0.5, 0.5]], "blue", "x", WIDE), null);
});

test("pen lines are thinned but keep their corners and fit the API's limit", () => {
  const straight = Array.from({ length: 200 }, (_, i) => [i / 200, 0.5]);
  assert.equal(thinPoints(straight, WIDE).length, 2);
  assert.deepEqual(thinPoints([[0, 0], [0.5, 0.5], [1, 0]], WIDE), [[0, 0], [0.5, 0.5], [1, 0]]);
  const scribble = Array.from({ length: 5000 }, (_, i) => [(i % 100) / 100, (i * 37 % 91) / 91]);
  const thin = thinPoints(scribble, WIDE);
  assert.ok(thin.length <= 400 && thin.length >= 2);
});

test("pointing finds a shape's line, topmost first, and not its empty middle", () => {
  const shapes = [circle("under", 0.5, 0.5), circle("over", 0.5, 0.5)];
  assert.equal(hitTest(shapes, [0.6, 0.5], WIDE).id, "over");
  assert.equal(hitTest(shapes, [0.5, 0.5], WIDE), null);
  const arrow = { id: "a", type: "arrow", color: "blue", from: [0, 0], to: [1, 1] };
  assert.equal(hitTest([arrow], [0.5, 0.5], WIDE).id, "a");
});

test("name tags show for active shapes, or once per person per area with Show names", () => {
  const shapes = [circle("1", 0.2, 0.5), circle("2", 0.22, 0.5), circle("3", 0.9, 0.5), circle("4", 0.2, 0.5, "b")];
  assert.deepEqual(nameTags(shapes, new Set(), false, WIDE), []);
  assert.deepEqual(nameTags(shapes, new Set(["2"]), false, WIDE).map((t) => t.shapeId), ["2"]);
  assert.deepEqual(nameTags(shapes, new Set(), true, WIDE).map((t) => t.shapeId), ["1", "3", "4"]);
  // The shape being pointed at keeps its own tag.
  assert.deepEqual(nameTags(shapes, new Set(["2"]), true, WIDE).map((t) => t.shapeId), ["2", "3", "4"]);
});

test("live changes apply once each, and a snapshot replaces everything", () => {
  const [one, two] = [circle("1", 0.1, 0.1), circle("2", 0.2, 0.2, "b")];
  let now = applyLive(null, { type: "snapshot", version: 1, canvas: canvas([one]) });
  now = applyLive(now, { type: "added", version: 2, shape: two });
  now = applyLive(now, { type: "added", version: 2, shape: two });
  assert.deepEqual([now.version, now.shapes.map((s) => s.id)], [2, ["1", "2"]]);
  now = applyLive(now, { type: "removed", version: 3, shape_id: "1" });
  now = applyLive(now, { type: "renamed", version: 4, name: "Drake" });
  assert.deepEqual([now.version, now.name, now.shapes.length], [4, "Drake", 1]);
  assert.equal(applyLive(now, { type: "deleted" }), null);
});

test("a dropped stream reconnects, and stops when the drawing is gone", async () => {
  const bodies = ['data: {"type":"snapshot"}\n\n', 'data: {"type":"added"}\n\ndata: {"type":"deleted"}\n\n'];
  const seen = [];
  await followEvents({
    open: async () => new Response(bodies.shift()),
    onEvent: (event) => seen.push(event.type) && event.type === "deleted",
    signal: new AbortController().signal,
    retryDelayMs: () => 0,
  });
  assert.deepEqual(seen, ["snapshot", "added", "deleted"]);
});

test("video times read like a clock", () => {
  assert.deepEqual([0, 108.9, 860, 3725].map(videoTime), ["0:00", "1:48", "14:20", "1:02:05"]);
});

test("custom colours are drawn as they are, with readable notes", () => {
  assert.equal(colorToken("#f08c3a", "board"), "#f08c3a");
  assert.equal(colorToken("purple", "vod"), "var(--purple-soft)");
  assert.deepEqual(["#ffffff", "#f2c230", "#f08c3a", "#3e3085", "#000000"].map(textOn), ["#000000", "#000000", "#000000", "#ffffff", "#ffffff"]);
});

test("the quick colours match the API, with no green or red", () => {
  const api = readFileSync(new URL("../../api/app/services/drawing.py", import.meta.url), "utf8");
  for (const [model, surface] of [["VodDrawing", "vod"], ["Board", "board"]]) {
    const list = COLORS[surface].map((c) => `"${c}"`).join(", ");
    assert.ok(api.includes(`${model}: (${list})`), surface);
  }
});

test("pasted pictures keep their shape and stay on the board", () => {
  for (const [w, h] of [[1920, 1080], [300, 3000], [4000, 100], [20, 20]]) {
    for (const at of [[0.5, 0.5], [0, 0], [1, 1]]) {
      const place = placeImage(w, h, at, WIDE);
      assert.ok(place.x >= 0 && place.y >= 0 && place.x + place.w <= 1.0001 && place.y + place.h <= 1.0001);
      assert.ok(place.w > 0 && place.h > 0 && place.w <= 0.4 && place.h <= 0.6);
    }
  }
  const place = placeImage(1600, 900, [0.5, 0.5], WIDE);
  assert.deepEqual(place, { x: 0.3, y: 0.3, w: 0.4, h: 0.4 });
});

test("pictures are found under the lines", () => {
  const image = { id: "i", type: "image", color: "black", x: 0.3, y: 0.3, w: 0.4, h: 0.4 };
  const shapes = [circle("line", 0.5, 0.5), image];
  assert.equal(hitTest(shapes, [0.5, 0.5], WIDE).id, "i");
  assert.equal(hitTest(shapes, [0.6, 0.5], WIDE).id, "line");
  assert.equal(hitTest(shapes, [0.1, 0.1], WIDE), null);
});

test("pasting picks text or pictures", () => {
  const png = { name: "image.png", type: "image/png" };
  assert.deepEqual(pasteContent([png], ""), { images: [png], text: "" });
  assert.deepEqual(pasteContent([png], "image.png"), { images: [png], text: "" });
  assert.deepEqual(pasteContent([png], " A cell\r\nAnother "), { images: [], text: "A cell\nAnother" });
  assert.deepEqual(pasteContent([{ name: "a.pdf", type: "application/pdf" }], ""), { images: [], text: "" });
});

test("moving keeps a shape's form and stops at the frame's edge, as the API does", () => {
  const pen = { type: "pen", points: [[0.5, 0.5], [0.7, 0.4]] };
  assert.deepEqual(moveShape(pen, [0.1, 0.6]).points, [[0.1, 0.6], [0.3, 0.5]]);
  assert.deepEqual(moveShape(pen, [1, 0]).points, [[0.8, 0.1], [1, 0]]);
  const arrow = moveShape({ type: "arrow", from: [0.2, 0.2], to: [0.1, 0.4] }, [0, 0.9]);
  assert.deepEqual([arrow.from, arrow.to], [[0.1, 0.8], [0, 1]]);
  const image = moveShape({ type: "image", x: 0.1, y: 0.1, w: 0.3, h: 0.4 }, [1, 1]);
  assert.deepEqual([image.x, image.y], [0.7, 0.6]);
});

test("a dragged note lands where it was dropped", () => {
  for (const long of [false, true]) {
    for (const x of [0, 0.3, 0.6, 0.65, 0.8]) {
      for (const y of [0, 0.5, 0.88, 0.9]) {
        const at = noteAnchor({ x, y, w: 0.2, h: 0.1 }, long);
        const [sx, sy] = noteShift(at, long);
        assert.ok(Math.abs(at[0] - sx * 0.2 - x) < 0.001 && Math.abs(at[1] - sy * 0.1 - y) < 0.001, `${long} ${x} ${y} ${at}`);
      }
    }
  }
  assert.deepEqual(noteAnchor({ x: 0.95, y: -0.2, w: 0.2, h: 0.1 }, false), [1, 0]);
});

test("the eraser takes what it glides over, however fast", () => {
  const line = { id: "line", type: "pen", points: [[0.5, 0.1], [0.5, 0.9]] };
  const picture = { id: "pic", type: "image", x: 0.4, y: 0.4, w: 0.2, h: 0.2 };
  const note = { id: "note", type: "text", x: 0.8, y: 0.5, text: "hi" };
  const far = { ...circle("far", 0.2, 0.1, "a", 0.05) };
  const boxes = new Map([["note", { x: 0.8, y: 0.48, w: 0.1, h: 0.05 }]]);
  const sweep = touchedBy([line, picture, note, far], [0.05, 0.5], [0.95, 0.5], 0.01, WIDE, boxes);
  assert.deepEqual(sweep, { marks: ["line", "note"], pictures: ["pic"] });
  assert.deepEqual(touchedBy([line, picture, note], [0.3, 0.3], [0.3, 0.3], 0.01, WIDE, boxes), { marks: [], pictures: [] });
});

test("live details replace the old ones and keep the shapes", () => {
  const start = { ...canvas([circle("1", 0.1, 0.1)]), category: "macro", observation: "Old", takeaway: null };
  const details = { name: "Drake", category: "vision", observation: null, takeaway: "Ward early" };
  const now = applyLive(start, { type: "details", version: 2, ...details });
  assert.deepEqual(now, { ...start, version: 2, ...details });
});

test("categories match the API", () => {
  const api = readFileSync(new URL("../../api/app/models.py", import.meta.url), "utf8");
  const list = api.match(/DRAWING_CATEGORIES = \(([^)]*)\)/)[1].match(/[a-z_]+/g);
  assert.deepEqual(Object.keys(CATEGORY_LABELS), list);
});

test("a live move changes the shape in place", () => {
  const start = canvas([circle("1", 0.1, 0.1), circle("2", 0.2, 0.2)]);
  const now = applyLive(start, { type: "moved", version: 2, shape: circle("1", 0.6, 0.6) });
  assert.deepEqual([now.version, now.shapes.map((s) => [s.id, s.x])], [2, [["1", 0.6], ["2", 0.2]]]);
  assert.equal(applyLive(now, { type: "moved", version: 3, shape: circle("gone", 0, 0) }).shapes.length, 2);
});
