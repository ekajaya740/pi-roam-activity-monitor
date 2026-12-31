// The plugin's contract (`pi-roam-activity-monitor/contract`): its texts, for translation plugins, the shapes of what
// the monitor reads, and its activity tools kind. Data only.

import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { piRoamActivityMonitorPlugin } from "./plugin.ts";

export { messages } from "./messages.ts";
export type {
	ActivitySample,
	ActivitySnapshot,
	BatterySample,
	CpuSample,
	DiskSample,
	GpuSample,
	HistoryPoint,
	HostInfo,
	MemorySample,
	NetSample,
	ProcessSample,
	Temperature,
} from "./shared/types.ts";

/** The activity tools' switches, in the order Settings shows them. */
export const ACTIVITY_SWITCHES = ["read"] as const;

/**
 * The activity tools (`pi-roam-activity-monitor.tools`, target §6): whether a session's agents get the hardware read
 * (`pi_roam_activity_monitor__tools__read`), one switch each. The plugin seeds one in Pi, so every session has it
 * unless a place hides it or a nearer one overrides it.
 */
export const ActivityToolsKind = piRoamActivityMonitorPlugin.thing(
	"tools",
	toolSwitches(ACTIVITY_SWITCHES, "Activity"),
);
