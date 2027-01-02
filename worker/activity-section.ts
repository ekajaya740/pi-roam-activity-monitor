// The agent's hardware section (`<hardware>…</hardware>`): the rule for sizing heavy work to this machine, named only
// while the agent can call the activity read tool. The text is the same on every request: a line carrying the machine's
// live numbers changed on nearly every request, and a system prompt that changes anywhere invalidates the provider's
// prompt cache for everything after it — the rest of the prompt and the whole conversation, billed again as uncached
// input. The agent reads the live state through the tool when it needs it.

import { CODEMODE_TOOL_NAME, section } from "@earendil-works/pi-roam/v1/worker";
import { ACTIVITY_READ } from "../own.ts";

/** How the agent sizes its work to the machine: the rules the section carries every request. */
export const ACTIVITY_ADVICE =
	`Before heavy work (builds, test suites, model downloads or servers, many parallel tools, subagents or terminals), ` +
	`read \`${ACTIVITY_READ}\` for the full picture and size the work to what is free: keep memory available, run one ` +
	"heavy job at a time while load is above the core count, and pause heavy jobs at 85°C or more.";

/** The `hardware` section's fixed text: the live state is read through the tool, never repeated in the prompt. */
export const ACTIVITY_SECTION =
	`The machine's live hardware state (CPU, load, memory, swap, temperatures) is not repeated in this prompt ` +
	`(fixed text keeps the prompt cache warm): read \`${ACTIVITY_READ}\` for it. ${ACTIVITY_ADVICE}`;

/** The `hardware` section: fixed advice while the activity read tool is callable. */
export function activitySection() {
	return section("hardware", async ({ agent }) => {
		const callable =
			agent.tools.some(({ name }) => name === CODEMODE_TOOL_NAME) &&
			agent.callable.some(({ name }) => name === ACTIVITY_READ);
		if (!callable) return undefined;
		return ACTIVITY_SECTION;
	});
}
