// The plugin's web contract (`pi-roam-activity-monitor/contract.web`): the Activity Monitor app's id, for a link or
// another plugin's part to open it.

import { plugin } from "@earendil-works/pi-roam/v1/web";

/** The plugin's names on the page. */
export const activityWeb = plugin("pi-roam-activity-monitor");

/** The Activity Monitor app's id. */
export const ActivityApp = activityWeb.app("activity");
