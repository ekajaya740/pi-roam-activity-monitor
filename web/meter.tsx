// The activity chip at the top-left of the chat: CPU and memory percent at a glance (and a hot temperature when one
// is near the limit). Pressing it opens the Activity Monitor panel in a modal.

import { createPortal, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent as ReactKeyboardEvent, type RefObject, useEffect, useId, useRef, useState } from "react";
import { messages } from "../messages.ts";
import styles from "./activity.module.css";
import { ActivityPanel } from "./activity-panel.tsx";
import { useChatTarget, useMeterHost } from "./chat-target.ts";
import { formatPercent } from "./format.ts";
import { useActivity } from "./use-activity.ts";

/** The page hold: finds the chat pane and portals the chip into its top-left meter stack. */
export function ActivityMeter() {
	const target = useChatTarget();
	const host = useMeterHost(target?.zone, "pi-roam-activity-monitor");
	if (target === null || host === null) return null;
	return createPortal(<ActivityChip />, host);
}

/** The chip and its popup. */
function ActivityChip() {
	const { t } = useMessages(messages);
	const state = useActivity(1000);
	const [open, setOpen] = useState(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const dialogRef = useRef<HTMLDivElement>(null);
	const closeRef = useRef<HTMLButtonElement>(null);
	const titleId = useId();

	useEffect(() => {
		if (!open) return;
		closeRef.current?.focus();
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") setOpen(false);
		};
		window.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("keydown", onKey);
			triggerRef.current?.focus();
		};
	}, [open]);

	if (state.kind !== "ready") return null;
	const { sample } = state.snapshot;
	const cpu = formatPercent(sample.cpu.usage);
	const mem = formatPercent(sample.memory.total > 0 ? sample.memory.used / sample.memory.total : 0);
	const hottest = sample.temperatures[0]?.celsius;
	const showHot = hottest !== undefined && hottest >= 80;

	return (
		<>
			<button
				aria-expanded={open}
				aria-haspopup="dialog"
				aria-label={t("chipTitle", cpu, mem)}
				className={styles.chip}
				data-pi-roam-activity=""
				data-hot={sample.cpu.usage >= 0.85 ? "" : undefined}
				onClick={() => setOpen(true)}
				ref={triggerRef}
				title={t("chipTitle", cpu, mem)}
				type="button"
			>
				<span aria-hidden="true" className={styles.dot} />
				<span className={styles.label}>{t("chipLabelCpu")}</span>
				<span className={styles.value} data-pi-roam-activity-cpu="">
					{cpu}
				</span>
				<span aria-hidden="true" className={styles.sep}>
					·
				</span>
				<span className={styles.label}>{t("chipLabelMemory")}</span>
				<span className={styles.value} data-pi-roam-activity-memory="">
					{mem}
				</span>
				{showHot ? (
					<>
						<span aria-hidden="true" className={styles.sep}>
							·
						</span>
						<span className={styles.hot} data-pi-roam-activity-temp="">
							{Math.round(hottest)}°C
						</span>
					</>
				) : null}
			</button>
			{open
				? createPortal(
						<ActivityPopup
							closeRef={closeRef}
							dialogRef={dialogRef}
							error={state.error}
							onClose={() => setOpen(false)}
							snapshot={state.snapshot}
							titleId={titleId}
						/>,
						document.body,
					)
				: null}
		</>
	);
}

/** The modal the chip opens: the whole Activity Monitor panel over the page. */
function ActivityPopup({
	snapshot,
	error,
	onClose,
	closeRef,
	dialogRef,
	titleId,
}: {
	readonly snapshot: Extract<ReturnType<typeof useActivity>, { kind: "ready" }>["snapshot"];
	readonly error: string | undefined;
	readonly onClose: () => void;
	readonly closeRef: RefObject<HTMLButtonElement | null>;
	readonly dialogRef: RefObject<HTMLDivElement | null>;
	readonly titleId: string;
}) {
	const { t } = useMessages(messages);
	const focusTrap = (event: ReactKeyboardEvent<HTMLDivElement>) => trapFocus(event, dialogRef.current);
	return (
		<div className={styles.backdrop}>
			<button aria-hidden="true" className={styles.backdropButton} onClick={onClose} tabIndex={-1} type="button" />
			<div
				aria-labelledby={titleId}
				aria-modal="true"
				className={styles.hub}
				onKeyDown={focusTrap}
				ref={dialogRef}
				role="dialog"
				tabIndex={-1}
			>
				<header className={styles.head}>
					<h2 className={styles.title} id={titleId}>
						{t("appTitle")}
					</h2>
					<span className={styles.status} data-live="">
						<span aria-hidden="true" className={styles.statusDot} />
						{t("liveStatus")}
					</span>
					<button aria-label={t("close")} className={styles.close} onClick={onClose} ref={closeRef} type="button">
						×
					</button>
				</header>
				<div className={styles.body}>
					<ActivityPanel error={error} snapshot={snapshot} />
				</div>
				<footer className={styles.foot}>{t("footer")}</footer>
			</div>
		</div>
	);
}

/** Keep Tab and Shift+Tab inside the modal while it is open. */
function trapFocus(event: ReactKeyboardEvent<HTMLDivElement>, root: HTMLDivElement | null): void {
	if (event.key !== "Tab" || root === null) return;
	const items = [...root.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]")].filter(
		(element) => !element.hasAttribute("disabled") && element.tabIndex >= 0,
	);
	if (items.length === 0) return;
	const first = items[0];
	const last = items[items.length - 1];
	if (first === undefined || last === undefined) return;
	if (event.shiftKey && document.activeElement === first) {
		event.preventDefault();
		last.focus();
	} else if (!event.shiftKey && document.activeElement === last) {
		event.preventDefault();
		first.focus();
	}
}
