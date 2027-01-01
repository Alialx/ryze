import assert from "node:assert/strict";
import { test } from "node:test";

import { isActivePath } from "../lib/nav.ts";

test("Media is the active link on a VOD's page", () => {
  assert.equal(isActivePath("/app/vods/1", "/app/media"), true);
  assert.equal(isActivePath("/app/media/boards/1", "/app/media"), true);
  assert.equal(isActivePath("/app/vods/1", "/app/players"), false);
  assert.equal(isActivePath("/app/media", "/app"), false);
  assert.equal(isActivePath(null, "/app/media"), false);
});
