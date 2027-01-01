// The agents' activity tool (`pi_roam_activity_monitor__tools__read`): one reading of the machine's hardware activity as
// a structured snapshot, so a session's agent can size its work to the CPU, memory and temperatures it has.

import { arr, int, num, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { answered, defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { ACTIVITY_READ } from "../own.ts";
import type { Monitor } from "../server/monitor.ts";
import type { ActivitySnapshot, ProcessSample } from "../shared/types.ts";

/** The namespace's one line in every request's `codemode` section. */
export const ACTIVITY_DESCRIPTION =
	"Live hardware activity of the machine Pi and your tools run on: CPU, memory, swap, temperatures, load, GPU, battery, disk and network rates, and the busiest processes.";

/** What every activity tool needs, on demand (`api("pi_roam_activity_monitor__tools")`). */
export const ACTIVITY_INSTRUCTIONS =
	"Fractions 0..1: `cpuUsage`, `cpuUser`, `cpuSystem`, `cpuIowait`, `gpu.busy`, `diskUtilization` (busiest disk), " +
	"each disk's `utilization` and filesystem `usage`. Bytes: memory, `memoryBytes`, filesystem fields; `cpuPercent` " +
	"100 = one core; temperatures °C; `load1` 1-minute; rates are per second; `disks`: whole physical disks (bytes/s, " +
	"IOPS, utilization); `topCpu`/`topMemory`: 8 processes each.";

/** One process in the answer. */
const ProcessAnswer = obj({
	pid: int(),
	name: str(),
	command: opt(str()),
	cpuPercent: num(),
	memoryBytes: int(),
	threads: int(),
});

/** What `pi_roam_activity_monitor__tools__read` answers. */
export const ActivityReadAnswer = obj({
	host: str(),
	cores: int(),
	cpuUsage: num(),
	cpuUser: num(),
	cpuSystem: num(),
	cpuIowait: num(),
	load1: num(),
	load5: num(),
	load15: num(),
	memoryTotalBytes: int(),
	memoryUsedBytes: int(),
	memoryAvailableBytes: int(),
	swapTotalBytes: int(),
	swapUsedBytes: int(),
	hottestCelsius: opt(num()),
	temperatures: arr(obj({ name: str(), label: str(), celsius: num() })),
	gpu: arr(obj({ name: str(), busy: opt(num()), vramUsedBytes: opt(int()), vramTotalBytes: opt(int()) })),
	battery: arr(obj({ name: str(), status: str(), percent: opt(int()), powerW: opt(num()) })),
	diskReadBytesPerSec: int(),
	diskWriteBytesPerSec: int(),
	diskReadIops: num(),
	diskWriteIops: num(),
	diskUtilization: num(),
	disks: arr(
		obj({
			name: str(),
			readBytesPerSec: int(),
			writeBytesPerSec: int(),
			readIops: num(),
			writeIops: num(),
			utilization: num(),
		}),
	),
	filesystems: arr(
		obj({
			mount: str(),
			device: str(),
			type: str(),
			totalBytes: int(),
			usedBytes: int(),
			availableBytes: int(),
			usage: num(),
		}),
	),
	netRxBytesPerSec: int(),
	netTxBytesPerSec: int(),
	uptimeSeconds: num(),
	processCount: int(),
	topCpu: arr(ProcessAnswer),
	topMemory: arr(ProcessAnswer),
});

/** The activity tools, each built on the worker's monitor. */
export function activityTools(monitor: Monitor) {
	return [readTool(monitor)];
}

/** `pi_roam_activity_monitor__tools__read`: this machine's hardware activity now. */
function readTool(monitor: Monitor) {
	return defineTool({
		name: ACTIVITY_READ,
		description:
			"Reads this machine's live hardware activity: CPU usage (user/system/io-wait split, load average, frequency), " +
			"memory and swap in bytes, temperatures in °C, GPU and battery when the kernel reports them, disk and network " +
			"rates, and the top processes by CPU and by memory. Call it before and during resource-heavy work — builds, " +
			"test suites, model downloads or local model servers, many parallel tools, subagents or terminals — to size " +
			"the work to what the machine can carry. Answers the structured snapshot directly.",
		parameters: obj({}),
		structuredOutputSchema: ActivityReadAnswer,
		replay: "safe",
		execute: async (_args, _api, _context) => answered(activityAnswer(await monitor.read())),
	});
}

/** One snapshot as the tool answers it: the compact fields of `ActivityReadAnswer`, absent options left out. */
export function activityAnswer(snapshot: ActivitySnapshot) {
	const { sample, host } = snapshot;
	const { cpu, memory } = sample;
	const hottest = sample.temperatures[0]?.celsius;
	return {
		host: host.name,
		cores: cpu.count,
		cpuUsage: cpu.usage,
		cpuUser: cpu.user,
		cpuSystem: cpu.system,
		cpuIowait: cpu.iowait,
		load1: cpu.load[0],
		load5: cpu.load[1],
		load15: cpu.load[2],
		memoryTotalBytes: memory.total,
		memoryUsedBytes: memory.used,
		memoryAvailableBytes: memory.available,
		swapTotalBytes: memory.swapTotal,
		swapUsedBytes: memory.swapUsed,
		...(hottest === undefined ? {} : { hottestCelsius: hottest }),
		temperatures: sample.temperatures.slice(0, 8).map((sensor) => ({
			name: sensor.name,
			label: sensor.label,
			celsius: sensor.celsius,
		})),
		gpu: sample.gpu.map((card) => ({
			name: card.name,
			...(card.busy === null ? {} : { busy: card.busy }),
			...(card.vramUsed === null ? {} : { vramUsedBytes: card.vramUsed }),
			...(card.vramTotal === null ? {} : { vramTotalBytes: card.vramTotal }),
		})),
		battery: sample.batteries.map((cell) => ({
			name: cell.name,
			status: cell.status,
			...(cell.percent === null ? {} : { percent: cell.percent }),
			...(cell.powerW === null ? {} : { powerW: cell.powerW }),
		})),
		diskReadBytesPerSec: sample.disk.readBps,
		diskWriteBytesPerSec: sample.disk.writeBps,
		diskReadIops: sample.disk.readIops,
		diskWriteIops: sample.disk.writeIops,
		diskUtilization: sample.disk.utilization,
		disks: sample.disk.devices.map((device) => ({
			name: device.name,
			readBytesPerSec: device.readBps,
			writeBytesPerSec: device.writeBps,
			readIops: device.readIops,
			writeIops: device.writeIops,
			utilization: device.utilization,
		})),
		filesystems: sample.filesystems.map((filesystem) => ({
			mount: filesystem.mount,
			device: filesystem.device,
			type: filesystem.type,
			totalBytes: filesystem.total,
			usedBytes: filesystem.used,
			availableBytes: filesystem.available,
			usage: filesystem.usage,
		})),
		netRxBytesPerSec: sample.net.rxBps,
		netTxBytesPerSec: sample.net.txBps,
		uptimeSeconds: sample.uptime,
		processCount: sample.processCount,
		topCpu: snapshot.top.cpu.map(processAnswer),
		topMemory: snapshot.top.memory.map(processAnswer),
	};
}

/** One process row as the answer carries it. */
function processAnswer(row: ProcessSample) {
	return {
		pid: row.pid,
		name: row.name,
		...(row.command === null ? {} : { command: row.command }),
		cpuPercent: row.cpu,
		memoryBytes: row.memory,
		threads: row.threads,
	};
}
