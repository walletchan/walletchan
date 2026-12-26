import assert from "node:assert/strict";
import test from "node:test";

import { shouldUseSidePanelForRequest } from "../../src/chrome/extensionPopup";

test("requests respect the display preference when side panels are supported", () => {
  assert.equal(shouldUseSidePanelForRequest(false, true), false);
  assert.equal(shouldUseSidePanelForRequest(true, true), true);
});

test("requests fall back when the side panel is unsupported", () => {
  assert.equal(shouldUseSidePanelForRequest(false, false), false);
  assert.equal(shouldUseSidePanelForRequest(true, false), false);
});
