// The agent's hardware section (`<hardware>…</hardware>`): the machine's live load in a few coarse numbers, and the
// rule for sizing heavy work to it, named only while the agent can call the activity read tool. The numbers are
// bucketed (CPU to 10%, memory and swap to 0.1 GB, temperature to 5°C) so the text changes only when the machine's
// state really moves, keeping the provider's prompt cache.

import { CODEMODE_TOOL_NAME, section } from "@earendil-works/pi-roam/v1/worker";
import { ACTIVITY_READ } from "../own.ts";
import type { Monitor } from "../server/monitor.ts";
import type { ActivitySnapshot } from "../shared/types.ts";

/** How the agent sizes its work to the machine: the rules the section carries every request. */
export const ACTIVITY_ADVICE =
	`Before heavy work (builds, test suites, model downloads or servers, many parallel tools, subagents or terminals), ` +
	`read \`${ACTIVITY_READ}\` for the full picture and size the work to what is free: keep memory available, run one ` +
	"heavy job at a time while load is above the core count, and pause heavy jobs at 85°C or more.";

/** The `hardware` section, rendering `monitor`'s latest reading while the activity read tool is callable. */
export function activitySection(monitor: Monitor) {
	return section("hardware", async ({ agent }) => {
		const callable =
			agent.tools.some(({ name }) => name === CODEMODE_TOOL_NAME) &&
			agent.callable.some(({ name }) => name === ACTIVITY_READ);
		if (!callable) return undefined;
		return `${statusLine(await monitor.read())} ${ACTIVITY_ADVICE}`;
	});
}

/** Bytes as gigabytes to 0.1 GB, the bucket the prompt's numbers keep to. */
function gigabytes(bytes: number): string {
	return (Math.round(bytes / 1e8) / 10).toFixed(1);
}

/** The machine's coarse state line: cores, CPU, load, memory, swap and the hottest sensor. */
export function statusLine(snapshot: ActivitySnapshot): string {
	const { cpu, memory, temperatures } = snapshot.sample;
	const cpuPercent = Math.round((cpu.usage * 100) / 10) * 10;
	const load = cpu.load[0];
	const loadText = load >= 10 ? String(Math.round(load)) : load.toFixed(1);
	const swap =
		memory.swapTotal > 0 ? `, swap ${gigabytes(memory.swapUsed)}/${gigabytes(memory.swapTotal)} GB used` : "";
	const hottest = temperatures[0]?.celsius;
	const temperature = hottest === undefined ? "" : `, hottest ${Math.round(hottest / 5) * 5}°C`;
	return (
		`This machine now: ${cpu.count} cores at ${cpuPercent}% CPU (load ${loadText}), ` +
		`${gigabytes(memory.available)} GB of ${gigabytes(memory.total)} GB memory free${swap}${temperature}.`
	);
}
