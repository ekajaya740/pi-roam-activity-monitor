// The hardware section's state line: numbers are bucketed (CPU to 10%, memory and swap to 0.1 GB, temperature to
// 5°C) so the prompt text changes only when the machine's state really moves, and a missing sensor adds nothing.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { ActivitySnapshot } from "../shared/types.ts";
import { statusLine } from "../worker/activity-section.ts";

function snapshot(overrides: {
	readonly usage?: number;
	readonly cores?: number;
	readonly load?: readonly [number, number, number];
	readonly total?: number;
	readonly available?: number;
	readonly swapTotal?: number;
	readonly swapUsed?: number;
	readonly temperatures?: readonly { readonly name: string; readonly label: string; readonly celsius: number }[];
}): ActivitySnapshot {
	return {
		host: { name: "box", platform: "linux", kernel: "1.0" },
		sample: {
			at: 1,
			uptime: 100,
			processCount: 10,
			cpu: {
				usage: overrides.usage ?? 0.96,
				user: 0.6,
				system: 0.3,
				iowait: 0.01,
				cores: [0.9, 0.9],
				load: overrides.load ?? [8.45, 6, 4],
				count: overrides.cores ?? 4,
				model: null,
				freqMHz: null,
			},
			memory: {
				total: overrides.total ?? 3_478_392_832,
				used: (overrides.total ?? 3_478_392_832) - (overrides.available ?? 741_000_000),
				available: overrides.available ?? 741_000_000,
				buffers: 0,
				cached: 0,
				swapTotal: overrides.swapTotal ?? 3_478_122_496,
				swapUsed: overrides.swapUsed ?? 2_568_314_880,
			},
			disk: { readBps: 0, writeBps: 0, readIops: 0, writeIops: 0, utilization: 0, devices: [] },
			filesystems: [],
			net: { rxBps: 0, txBps: 0 },
			temperatures: overrides.temperatures ?? [{ name: "k10temp", label: "", celsius: 87.6 }],
			gpu: [],
			batteries: [],
		},
		history: [],
		top: { cpu: [], memory: [] },
	};
}

it("buckets the machine's state into a short, cache-stable line", () => {
	assert.equal(
		statusLine(snapshot({})),
		"This machine now: 4 cores at 100% CPU (load 8.4), 0.7 GB of 3.5 GB memory free, swap 2.6/3.5 GB used, hottest 90°C.",
	);
	// Small movements within a bucket leave the line unchanged.
	assert.equal(statusLine(snapshot({ usage: 0.95, load: [8.44, 6, 4] })), statusLine(snapshot({})));
});

it("leaves out swap without one and the temperature without a sensor", () => {
	assert.equal(
		statusLine(snapshot({ swapTotal: 0, swapUsed: 0, temperatures: [] })),
		"This machine now: 4 cores at 100% CPU (load 8.4), 0.7 GB of 3.5 GB memory free.",
	);
});
