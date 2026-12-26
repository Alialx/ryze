import assert from "node:assert/strict";
import { test } from "node:test";

import { isActivePath } from "../lib/nav.ts";

test("Whiteboard is the active link on a VOD's page", () => {
  assert.equal(isActivePath("/app/vods/1", "/app/whiteboard"), true);
  assert.equal(isActivePath("/app/whiteboard/boards/1", "/app/whiteboard"), true);
  assert.equal(isActivePath("/app/vods/1", "/app/library"), false);
  assert.equal(isActivePath("/app/library/scrims", "/app/library"), true);
  assert.equal(isActivePath("/app/whiteboard", "/app"), false);
  assert.equal(isActivePath(null, "/app/whiteboard"), false);
});
