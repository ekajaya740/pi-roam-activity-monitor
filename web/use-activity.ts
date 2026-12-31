// Holds `ActivityMonitor` on the page and polls it once a second while the page is visible: the current sample,
// the recent history and the busiest processes.

import type { Context } from "@earendil-works/pi-roam/v1";
import { useAction, useHeld } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { ActivityMonitor } from "../own.ts";
import type { ActivitySnapshot } from "../shared/types.ts";

/** What the page knows of the machine's activity right now. */
export type ActivityState =
	| { readonly kind: "loading" }
	| { readonly kind: "unavailable"; readonly why: string | undefined }
	| { readonly kind: "failed"; readonly error: string }
	| { readonly kind: "ready"; readonly snapshot: ActivitySnapshot; readonly error: string | undefined };

/** Poll the monitor every `intervalMs` while the page is visible; the last snapshot stays while the next loads. */
export function useActivity(intervalMs = 1000): ActivityState {
	const hold = useHeld(ActivityMonitor, {}, []);
	const read = hold.kind === "ready" ? hold.held.plain.read : undefined;
	const action = useAction(hold.kind === "ready" ? hold.held : undefined);
	const [snapshot, setSnapshot] = useState<ActivitySnapshot | undefined>(undefined);
	const [error, setError] = useState<string | undefined>(undefined);
	const readRef = useRef(read);
	readRef.current = read;
	const actionRef = useRef(action);
	actionRef.current = action;
	const polling = read !== undefined;

	useEffect(() => {
		if (!polling) return;
		let cancelled = false;
		const poll = () => {
			const readNow = readRef.current;
			if (readNow === undefined || document.hidden) return;
			void actionRef.current
				.overlap((ctx: Context) => readNow({}, ctx) as unknown as Promise<ActivitySnapshot>)
				.then((answer) => {
					if (cancelled) return;
					if (answer.kind === "done") {
						setSnapshot(answer.value);
						setError(undefined);
					} else if (answer.kind === "failed") {
						setError(answer.error);
					}
				});
		};
		poll();
		const timer = setInterval(poll, intervalMs);
		const onVisible = () => {
			if (!document.hidden) poll();
		};
		document.addEventListener("visibilitychange", onVisible);
		return () => {
			cancelled = true;
			clearInterval(timer);
			document.removeEventListener("visibilitychange", onVisible);
		};
	}, [polling, intervalMs]);

	if (hold.kind === "loading") return { kind: "loading" };
	if (hold.kind === "unavailable") return { kind: "unavailable", why: hold.why };
	if (hold.kind === "failed") return { kind: "failed", error: hold.error };
	if (snapshot === undefined) return error === undefined ? { kind: "loading" } : { kind: "failed", error };
	return { kind: "ready", snapshot, error };
}
