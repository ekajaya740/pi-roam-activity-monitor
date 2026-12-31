// The monitor on a session's worker: the activity tools (`worker/activity-tools.ts`) through the activity tools thing
// in effect, each while its switch is on (`switchedTools`), in the kind's namespace
// `pi_roam_activity_monitor__tools` with its own make, config and switch (`switchesTools`); and one always-installed
// extension with the `hardware` prompt section (`worker/activity-section.ts`) giving the agent the machine's live load
// and how to size its work to it. The worker reads the machine it runs on, as the page's monitor reads the server's.

import { contribute, defineFacet } from "@earendil-works/pi-roam/v1";
import { defineExtension } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { ACTIVITY_SWITCHES, ActivityToolsKind } from "./contract.ts";
import { piRoamActivityMonitorPlugin } from "./plugin.ts";
import { createMonitor } from "./server/monitor.ts";
import { activitySection } from "./worker/activity-section.ts";
import { ACTIVITY_DESCRIPTION, ACTIVITY_INSTRUCTIONS, activityTools } from "./worker/activity-tools.ts";

export default defineFacet((host, self) => {
	const monitor = createMonitor();
	// Prime the counters now, so the first request's section and tool call answer at once.
	void monitor.read().catch(() => undefined);
	contribute(host, piRoamActivityMonitorPlugin.id("agent"), (part) => {
		part.contribute(HarnessPlugins, [
			defineExtension({
				name: piRoamActivityMonitorPlugin.id("hardware"),
				sections: [activitySection(monitor)],
			}),
		]);
	});
	switchedTools(self, ActivityToolsKind, activityTools(monitor));
	switchesTools(self, ActivityToolsKind, {
		description: ACTIVITY_DESCRIPTION,
		instructions: ACTIVITY_INSTRUCTIONS,
		names: ACTIVITY_SWITCHES,
		seed: "Activity",
	});
});
