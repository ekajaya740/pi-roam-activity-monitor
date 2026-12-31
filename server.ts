// The activity monitor on the server: serves `ActivityMonitor` (the machine's hardware activity) to people, and the
// activity tools kind's switches (`serveToolSwitches`: a value per thing, written by its `making` from the input).

import { allow, constant, defineFacet, deny, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { ACTIVITY_SWITCHES, ActivityToolsKind } from "./contract.ts";
import { ActivityMonitor } from "./own.ts";
import { piRoamActivityMonitorPlugin } from "./plugin.ts";
import { createMonitor } from "./server/monitor.ts";

/** The activity tools' switches, a value per thing (`switchesValue`). */
const ActivitySwitches = piRoamActivityMonitorPlugin.thingValue(
	ActivityToolsKind,
	"switches",
	switchesValue(ACTIVITY_SWITCHES),
);

export default defineFacet((host: FacetHost<PiRoamPrincipal>) => {
	serveToolSwitches(host, ActivityToolsKind, ACTIVITY_SWITCHES, ActivitySwitches);
	const monitor = createMonitor();
	host.serve(
		ActivityMonitor,
		() => ({
			read: () => monitor.read(),
		}),
		{
			admit: (_params, principal) =>
				constant(
					principal.kind === "person"
						? allow({ person: principal.person })
						: deny("pi-roam-activity-monitor: people only"),
				),
		},
	);
});
