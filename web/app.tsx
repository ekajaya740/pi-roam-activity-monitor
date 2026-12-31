// The Activity Monitor app page: the whole panel for the machine Pi runs on, under a header naming the machine, its
// kernel, its uptime and its process count.

import { ErrorLine, NotAvailable, useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "../messages.ts";
import styles from "./activity.module.css";
import { ActivityPanel } from "./activity-panel.tsx";
import { formatUptime } from "./format.ts";
import { useActivity } from "./use-activity.ts";

/** The Activity Monitor app page. */
export function ActivityPage() {
	const { t } = useMessages(messages);
	const state = useActivity(1000);
	return (
		<div className={styles.appPage} data-activity-app="">
			<header className={styles.appHead}>
				<h1 className={styles.appTitle}>{t("appTitle")}</h1>
				{state.kind === "ready" ? (
					<span className={styles.appHost}>
						{state.snapshot.host.name} · {state.snapshot.host.platform} {state.snapshot.host.kernel} ·{" "}
						{t("uptimeTitle")} {formatUptime(state.snapshot.sample.uptime)} ·{" "}
						{t("processCount", String(state.snapshot.sample.processCount))}
					</span>
				) : null}
			</header>
			{state.kind === "loading" ? <p className={styles.note}>{t("loading")}</p> : null}
			{state.kind === "unavailable" ? (
				<div className={styles.emptyState}>
					<NotAvailable />
					<p className={styles.note}>{state.why ?? t("noAccess")}</p>
				</div>
			) : null}
			{state.kind === "failed" ? <ErrorLine text={`${t("readError")} ${state.error}`} /> : null}
			{state.kind === "ready" ? <ActivityPanel error={state.error} snapshot={state.snapshot} /> : null}
		</div>
	);
}
