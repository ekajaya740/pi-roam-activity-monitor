// The monitor for a session's agent (`testHarness`): the activity read tool is given to the agent through the seeded
// activity tools thing, answers a live snapshot of this machine as structured output, and the prompt carries the
// hardware section: fixed advice on how to size work to the machine, naming the read tool (no live numbers in it).
//
// The test server builds against a copy of Pi Roam's shipped plugins given as its `builtIn` root: a plugin outside the
// checkout resolves `@earendil-works/pi-roam/v1/<plugin>` contracts from the running Pi's files, and a test server only
// has them in a root of its own. All of them are copied so the contracts resolve; only sessions and the harness load.

import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PLUGINS = fileURLToPath(new URL("../node_modules/@earendil-works/pi-roam/plugins", import.meta.url));

/** The built-in folders the harness's session needs loaded; the rest are in the copy for their contracts only. */
const KEPT = ["harness", "sessions"];

/** Every shipped built-in folder's name (the names `leaveOut` takes). */
const EVERY_BUILT_IN = [
	"agent-to-agent",
	"auth",
	"backup",
	"canvas",
	"chrome",
	"coding",
	"commands",
	"context",
	"control",
	"debug",
	"docs",
	"environments",
	"files",
	"git",
	"harness",
	"home",
	"host-bridge",
	"html-widgets",
	"layout",
	"markdown-documents",
	"mcp",
	"mentions",
	"model-tools",
	"onboarding",
	"ports",
	"preferences",
	"prompt",
	"providers",
	"public-address",
	"radius",
	"runner",
	"search",
	"secrets",
	"sessions",
	"shell-env",
	"sign-in",
	"ssh",
	"subagents",
	"terminals",
	"things",
	"tools",
	"transcript",
	"translations",
	"vcs",
];

let server: TestServer;
let h: TestHarness;
let builtIn: string;

beforeEach(async () => {
	builtIn = mkdtempSync(join(tmpdir(), "activity-built-in-"));
	cpSync(PLUGINS, builtIn, { recursive: true });
	server = await testServer(
		{
			plugins: [ROOT, TEST_MODEL_PROVIDER],
			builtIn,
			leaveOut: EVERY_BUILT_IN.filter((name) => !KEPT.includes(name)),
		},
		context,
	);
	h = await testHarness(server, { plugins: [ROOT] }, context);
});

afterEach(async () => {
	try {
		await h?.close(context);
	} finally {
		try {
			await server?.close(context);
		} finally {
			rmSync(builtIn, { recursive: true, force: true });
		}
	}
});

it("gives the agent the read tool and a fixed hardware section, and answers the machine's snapshot", async () => {
	h.respond([
		fauxAssistantMessage(
			[
				fauxToolCall("codemode", {
					code:
						"const a = await tools.pi_roam_activity_monitor__tools__read({}); " +
						"return { host: a.host, cores: a.cores, cpuUsage: a.cpuUsage, total: a.memoryTotalBytes, " +
						"available: a.memoryAvailableBytes, topCpu: a.topCpu.length, topMemory: a.topMemory.length, " +
						"disks: a.disks.length, filesystems: a.filesystems.length, diskUtilization: a.diskUtilization };",
				}),
			],
			{ stopReason: "toolUse" },
		),
		fauxAssistantMessage([fauxText("Checked.")]),
	]);
	const settled = await h.ask("How much memory and CPU does this machine have free?", context);
	assert.equal(settled.status, "done");
	const results = h.results();
	assert.equal(results.length, 1);
	const result = results[0];
	assert.ok(result !== undefined);
	assert.equal(result.isError, false, result.text);
	const answer = JSON.parse(result.text.slice(result.text.indexOf("{")));
	assert.ok(answer.cores > 0, "cores");
	assert.ok(answer.total > 0, "total memory");
	assert.ok(answer.available > 0 && answer.available <= answer.total, "available memory");
	assert.ok(answer.topCpu > 0, "top CPU processes");
	assert.ok(answer.topMemory > 0, "top memory processes");
	assert.ok(answer.cpuUsage >= 0 && answer.cpuUsage <= 1, "CPU usage fraction");
	assert.ok(answer.host.length > 0, "host name");
	assert.ok(answer.disks >= 0, "disks array");
	assert.ok(answer.filesystems >= 0, "filesystems array");
	assert.ok(answer.diskUtilization >= 0 && answer.diskUtilization <= 1, "busiest disk's busy share");

	const sections = h.sections();
	const hardware = sections.get("hardware");
	assert.ok(hardware !== undefined, `hardware section: ${[...sections.keys()].join(", ")}`);
	assert.match(hardware, /<hardware>/);
	assert.match(hardware, /pi_roam_activity_monitor__tools__read/);
	assert.doesNotMatch(hardware, /This machine now:/, "fixed text, no live numbers (keeps the prompt cache warm)");
});
