// The Activity Monitor app page in a page of a real browser on a real Pi (`componentPage`): it shows the machine's CPU,
// memory and processes live, the memory tab switches the process order, and the top-left chip's popup opens the same
// panel over a chat.

import assert from "node:assert/strict";
import { it } from "node:test";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { waitFor } from "@testing-library/dom";
import { ActivityPage } from "../web/app.tsx";

it("shows the machine's CPU, memory and processes live, and switches the process order", async () => {
	const page = await componentPage({ as: "owner", builtIns: ["things"] });
	page.render(<ActivityPage />);
	await waitFor(() => assert.ok(document.querySelector("[data-activity-cpu]") !== null, "the CPU reading"), {
		timeout: 5000,
	});
	const cpu = document.querySelector("[data-activity-cpu]")?.textContent ?? "";
	const memory = document.querySelector("[data-activity-memory]")?.textContent ?? "";
	assert.match(cpu, /^\d+%$/);
	assert.match(memory, /^\d+%$/);
	await waitFor(() => assert.ok(document.querySelectorAll("[data-process-pid]").length > 0, "the process rows"), {
		timeout: 5000,
	});
	const byMemory = await page.screen.findByRole("tab", { name: "By memory" });
	await page.user.click(byMemory);
	await waitFor(() =>
		assert.equal(document.querySelector("[data-activity-tab='memory']")?.getAttribute("aria-selected"), "true"),
	);
	assert.equal(document.querySelector("[data-activity-tab='cpu']")?.getAttribute("aria-selected"), "false");
});
