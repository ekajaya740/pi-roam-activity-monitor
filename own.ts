// The plugin's own names, shared by its server, worker and page facets: the person-facing remote read of the machine's
// hardware activity (`ActivityMonitor`) and the agent tools' installed names. Not part of the plugin's public contract.

import { agentKind, agentTool, method, obj, PersonId, Server, unknown } from "@earendil-works/pi-roam/v1";
import { ActivityToolsKind } from "./contract.ts";
import { piRoamActivityMonitorPlugin } from "./plugin.ts";

/**
 * The machine's hardware activity (`pi-roam-activity-monitor.monitor`, on the server): the latest sample, the recent
 * history and the busiest processes. Reading the server's own /proc and /sys costs a few milliseconds; the server
 * answers a read cached for under a second when pages poll together.
 */
export const ActivityMonitor = piRoamActivityMonitorPlugin.remote("monitor", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	methods: {
		/** The latest sample, the recent history and the busiest processes (`ActivitySnapshot`). */
		read: method(obj({}), unknown()),
	},
});

/** The activity tools' code-mode namespace: the activity tools kind's agent form. */
export const ACTIVITY_TOOLS = agentKind(ActivityToolsKind.name);

/** `read`: this machine's live hardware activity, a structured snapshot. */
export const ACTIVITY_READ = agentTool(ActivityToolsKind.name, "read");
