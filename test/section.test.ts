// The hardware section's fixed text: the same words on every request, naming the activity read tool instead of the
// machine's live numbers (a system prompt that changes anywhere invalidates the provider's prompt cache for the whole
// conversation after it).

import assert from "node:assert/strict";
import { it } from "node:test";
import { ACTIVITY_ADVICE, ACTIVITY_SECTION } from "../worker/activity-section.ts";

it("gives fixed advice naming the read tool, with no live numbers in it", () => {
	assert.ok(ACTIVITY_SECTION.includes(ACTIVITY_ADVICE));
	assert.match(ACTIVITY_SECTION, /pi_roam_activity_monitor__tools__read/);
	assert.match(ACTIVITY_ADVICE, /85°C/);
	assert.doesNotMatch(ACTIVITY_SECTION, /This machine now/);
	assert.doesNotMatch(ACTIVITY_SECTION, /% CPU|GB|hottest/);
});
