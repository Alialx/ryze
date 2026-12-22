import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { AVATAR_ART, avatarArt } from "../lib/avatarArt.ts";
import { PLACEHOLDER_AVATARS } from "../lib/avatars.ts";
import { EYE_MAX_OFFSET, EYE_REACH, eyeOffset, lerpPoint, settled } from "../lib/eyeTracking.ts";

test("every placeholder has inline art that matches its static file", () => {
  assert.deepEqual(
    AVATAR_ART.map((art) => art.path),
    [...PLACEHOLDER_AVATARS],
  );
  for (const art of AVATAR_ART) {
    const svg = readFileSync(new URL(`../public${art.path}`, import.meta.url), "utf8");
    assert.ok(svg.includes(`d="${art.body}"`), `${art.path} body`);
    for (const stop of art.stops) assert.ok(svg.includes(`stop-color="${stop}"`), `${art.path} ${stop}`);
    assert.match(svg, /id="eyes"/, `${art.path} has an eyes group`);
  }
  assert.equal(avatarArt("/avatars/a3.svg"), AVATAR_ART[2]);
  assert.equal(avatarArt("blob:upload"), undefined);
  assert.equal(avatarArt(null), undefined);
});

test("the eyes look toward the pointer, further when it is further away", () => {
  const center = { x: 100, y: 100 };
  assert.deepEqual(eyeOffset(center, center), { x: 0, y: 0 });

  const right = eyeOffset(center, { x: 100 + EYE_REACH / 2, y: 100 });
  assert.ok(Math.abs(right.x - EYE_MAX_OFFSET / 2) < 1e-9 && Math.abs(right.y) < 1e-9);

  const up = eyeOffset(center, { x: 100, y: 100 - EYE_REACH });
  assert.ok(Math.abs(up.y + EYE_MAX_OFFSET) < 1e-9 && Math.abs(up.x) < 1e-9);

  const far = eyeOffset(center, { x: 5000, y: 4000 });
  assert.ok(Math.abs(Math.hypot(far.x, far.y) - EYE_MAX_OFFSET) < 1e-9, "clamped to the maximum");
  assert.ok(far.x > 0 && far.y > 0);
});

test("smoothing moves part of the way and settles", () => {
  const next = lerpPoint({ x: 0, y: 0 }, { x: 10, y: -10 }, 0.25);
  assert.deepEqual(next, { x: 2.5, y: -2.5 });
  assert.ok(settled({ x: 1, y: 1 }, { x: 1.001, y: 0.999 }));
  assert.ok(!settled({ x: 1, y: 1 }, { x: 1.5, y: 1 }));
});
