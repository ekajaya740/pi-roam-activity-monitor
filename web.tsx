// The activity monitor's page facet: the Activity Monitor app and its Home tile, the chat meter, and its texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, CheckRow, homePath, pageHold, useMessages } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { type HomeTileProps, homePart, type PixelGlyph } from "@earendil-works/pi-roam/v1/web/home";
import { useLayoutEffect } from "react";
import { ACTIVITY_SWITCHES, ActivityToolsKind } from "./contract.ts";
import { ActivityApp } from "./contract.web.ts";
import { messages } from "./messages.ts";
import { piRoamActivityMonitorPlugin } from "./plugin.ts";
import { ActivityPage } from "./web/app.tsx";
import { ActivityMeter } from "./web/meter.tsx";

/** The tile's glyph on the brand's pixel grid: a heartbeat line across seven columns. */
const GLYPH: PixelGlyph = {
	columns: 7,
	cells: [
		[2, 0, "cyan"],
		[2, 1, "cyan"],
		[1, 2, "coral"],
		[0, 3, "yellow"],
		[3, 4, "coral"],
		[2, 5, "blue"],
		[2, 6, "blue"],
	],
};

/** The app's icon in menus and tabs: a small activity line. */
function ActivityIcon() {
	return (
		<svg aria-hidden="true" fill="none" height="16" viewBox="0 0 16 16" width="16">
			<path
				d="M1 8.5 4 8.5 6 4 8.5 12 10.5 7 12 8.5 15 8.5"
				stroke="currentColor"
				strokeLinecap="round"
				strokeLinejoin="round"
				strokeWidth="1.5"
			/>
		</svg>
	);
}

/** Tells Home about the Activity Monitor tile; draws nothing. */
function ActivityTile({ onTile }: HomeTileProps) {
	const { t } = useMessages(messages);
	const title = t("appTitle");
	useLayoutEffect(() => {
		onTile({ title, glyph: GLYPH, path: homePath([], ActivityApp) });
	}, [onTile, title]);
	return null;
}

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);

	// The Activity Monitor app and its Home tile.
	appView(self, {
		id: ActivityApp,
		title: messages.message("appTitle"),
		icon: ActivityIcon,
		component: ActivityPage,
	});
	homePart(self, { slot: "tile", part: piRoamActivityMonitorPlugin.id("tile"), component: ActivityTile });

	// The chip in the chat pane's top-left meter stack.
	pageHold(self, ActivityMeter);

	// The activity tools' switches in Settings (the agents' tool set).
	switchesPage(self, ActivityToolsKind, {
		makeRow: CheckRow,
		title: messages.message("toolsKindTitle"),
		icon: ActivityIcon,
		switches: ACTIVITY_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: {
			read: { label: messages.message("toolRead"), line: messages.message("toolReadLine") },
		},
	});
});
