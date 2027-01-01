// The machine's hardware activity, sampled from Linux's /proc and /sys (with a plain `os` fallback elsewhere): CPU
// usage and per-core splits, memory and swap, disk and network rates, temperatures, GPUs, batteries, and the busiest
// processes. A read is cached for a moment so pages polling together cost one sample.

import { readdir, readFile, statfs } from "node:fs/promises";
import { cpus, freemem, hostname, loadavg, platform, release, totalmem, uptime } from "node:os";
import {
	type ActivitySample,
	type ActivitySnapshot,
	type BatterySample,
	type CpuSample,
	type DiskRate,
	type DiskSample,
	type FilesystemSample,
	type GpuSample,
	HISTORY_LIMIT,
	type HistoryPoint,
	type HostInfo,
	type MemorySample,
	type NetSample,
	type ProcessSample,
	type Temperature,
	TOP_COUNT,
} from "../shared/types.ts";

/** Linux's USER_HZ on every mainstream architecture: the unit of the ticks in /proc/<pid>/stat. */
const CLK_TCK = 100;

/** A page's memory in bytes: the unit of the resident pages in /proc/<pid>/stat. */
const PAGE_SIZE = 4096;

/** A read within this many milliseconds of the last one answers the last sample. */
const CACHE_MS = 800;

/** Two history points are at least this far apart: a page polling faster does not densify the graphs. */
const HISTORY_MIN_MS = 900;

/** The window the first read of a fresh monitor measures its rates over. */
const PRIME_MS = 130;

/** Read a file's text, or undefined when it can't be read (missing, a permission or a device that doesn't support it). */
async function readText(path: string): Promise<string | undefined> {
	try {
		return await readFile(path, "utf8");
	} catch {
		return undefined;
	}
}

/** Wait `ms` milliseconds. */
function wait(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Clamp `value` into 0..1. */
function clamp01(value: number): number {
	return Math.max(0, Math.min(1, value));
}

/** Round to `digits` decimal places. */
function round(value: number, digits: number): number {
	const scale = 10 ** digits;
	return Math.round(value * scale) / scale;
}

/** A CPU's counters as /proc/stat keeps them: jiffies since boot. */
export type CpuLine = {
	readonly user: number;
	readonly nice: number;
	readonly system: number;
	readonly idle: number;
	readonly iowait: number;
	readonly irq: number;
	readonly softirq: number;
	readonly steal: number;
};

/** The aggregate line and the per-core lines of /proc/stat. */
export type ProcStat = { readonly aggregate: CpuLine; readonly cores: readonly CpuLine[] };

/** Parse /proc/stat's `cpu` and `cpuN` lines, or null when it names no aggregate line. */
export function parseProcStat(text: string): ProcStat | null {
	let aggregate: CpuLine | undefined;
	const cores: CpuLine[] = [];
	for (const line of text.split("\n")) {
		if (!line.startsWith("cpu")) continue;
		const parts = line.trim().split(/\s+/);
		const label = parts[0];
		const nums = parts.slice(1).map(Number);
		if (label === undefined || nums.length < 4 || nums.some(Number.isNaN)) continue;
		const times: CpuLine = {
			user: nums[0] ?? 0,
			nice: nums[1] ?? 0,
			system: nums[2] ?? 0,
			idle: nums[3] ?? 0,
			iowait: nums[4] ?? 0,
			irq: nums[5] ?? 0,
			softirq: nums[6] ?? 0,
			steal: nums[7] ?? 0,
		};
		if (label === "cpu") aggregate = times;
		else if (/^cpu\d+$/.test(label)) cores.push(times);
	}
	return aggregate === undefined ? null : { aggregate, cores };
}

/** A CPU's split over a window: fractions of the window's busy and waiting time, 0..1. */
export type CpuDelta = {
	readonly usage: number;
	readonly user: number;
	readonly system: number;
	readonly iowait: number;
};

/** The activity between two readings of one CPU line. */
export function cpuDelta(prev: CpuLine, next: CpuLine): CpuDelta {
	const diff = (a: number, b: number): number => Math.max(0, b - a);
	const user = diff(prev.user, next.user) + diff(prev.nice, next.nice);
	const system = diff(prev.system, next.system) + diff(prev.irq, next.irq) + diff(prev.softirq, next.softirq);
	const idle = diff(prev.idle, next.idle);
	const iowait = diff(prev.iowait, next.iowait);
	const steal = diff(prev.steal, next.steal);
	const total = user + system + idle + iowait + steal;
	if (total <= 0) return { usage: 0, user: 0, system: 0, iowait: 0 };
	return {
		usage: round(clamp01((user + system + steal) / total), 4),
		user: round(clamp01(user / total), 4),
		system: round(clamp01(system / total), 4),
		iowait: round(clamp01(iowait / total), 4),
	};
}

/** Parse /proc/meminfo's `Key: N kB` lines into bytes. */
export function parseMeminfo(text: string): Record<string, number> {
	const info: Record<string, number> = {};
	for (const line of text.split("\n")) {
		const match = /^([A-Za-z0-9_()]+):\s+(\d+)(?:\s+kB)?\s*$/.exec(line);
		if (match === null) continue;
		info[match[1]!] = Number(match[2]) * 1024;
	}
	return info;
}

/** Memory and swap from /proc/meminfo's fields, in bytes. */
export function memoryOf(info: Record<string, number>): MemorySample {
	const total = info.MemTotal ?? 0;
	const available = info.MemAvailable ?? (info.MemFree ?? 0) + (info.Cached ?? 0) + (info.Buffers ?? 0);
	const swapTotal = info.SwapTotal ?? 0;
	return {
		total,
		used: Math.max(0, total - available),
		available,
		buffers: info.Buffers ?? 0,
		cached: info.Cached ?? 0,
		swapTotal,
		swapUsed: Math.max(0, swapTotal - (info.SwapFree ?? 0)),
	};
}

/** Parse /proc/loadavg's three load averages. */
export function parseLoadavg(text: string): readonly [number, number, number] {
	const parts = text.trim().split(/\s+/);
	const read = (index: number): number => {
		const value = Number(parts[index]);
		return Number.isFinite(value) ? value : 0;
	};
	return [read(0), read(1), read(2)];
}

/** A block device's counters from /proc/diskstats: bytes and operations since boot, and milliseconds it spent busy. */
export type DiskCounters = {
	readonly read: number;
	readonly write: number;
	readonly reads: number;
	readonly writes: number;
	readonly ioMs: number;
};

/** The whole physical disks of /proc/diskstats (partitions, loop, zram and device-mapper left out). */
export function isWholeDisk(name: string): boolean {
	return /^(?:sd[a-z]+|vd[a-z]+|xvd[a-z]+|hd[a-z]|nvme\d+n\d+|mmcblk\d+)$/.test(name);
}

/** Parse /proc/diskstats: bytes read and written, reads and writes completed, and milliseconds busy per whole physical disk. */
export function parseDiskstats(text: string): Map<string, DiskCounters> {
	const disks = new Map<string, DiskCounters>();
	for (const line of text.split("\n")) {
		const fields = line.trim().split(/\s+/);
		if (fields.length < 13) continue;
		const name = fields[2] ?? "";
		if (!isWholeDisk(name)) continue;
		const reads = Number(fields[3]);
		const sectorsRead = Number(fields[5]);
		const writes = Number(fields[7]);
		const sectorsWritten = Number(fields[9]);
		const ioMs = Number(fields[12]);
		if (![reads, sectorsRead, writes, sectorsWritten, ioMs].every(Number.isFinite)) continue;
		disks.set(name, {
			read: sectorsRead * 512,
			write: sectorsWritten * 512,
			reads,
			writes,
			ioMs,
		});
	}
	return disks;
}

/** One line of /proc/mounts: its source, mount point, filesystem type and options. */
export type MountEntry = {
	readonly source: string;
	readonly mount: string;
	readonly type: string;
	readonly options: string;
};

/** The filesystem types that sit on a real disk; the kernel's pseudo filesystems (proc, sysfs, tmpfs, overlay…) are left out. */
const REAL_FILESYSTEMS = new Set([
	"bcachefs",
	"btrfs",
	"exfat",
	"ext2",
	"ext3",
	"ext4",
	"f2fs",
	"fuseblk",
	"hfs",
	"hfsplus",
	"jfs",
	"nilfs2",
	"ntfs",
	"ntfs3",
	"reiserfs",
	"vfat",
	"xfs",
	"zfs",
]);

/** A /proc/mounts field with its octal escapes (`\040` for a space) decoded. */
function unescapeMount(field: string): string {
	return field.replace(/\\([0-7]{3})/g, (_, digits: string) => String.fromCharCode(Number.parseInt(digits, 8)));
}

/** Parse /proc/mounts into its entries. */
export function parseMounts(text: string): MountEntry[] {
	const entries: MountEntry[] = [];
	for (const line of text.split("\n")) {
		const fields = line.trim().split(/\s+/);
		if (fields.length < 4) continue;
		entries.push({
			source: fields[0] ?? "",
			mount: unescapeMount(fields[1] ?? ""),
			type: fields[2] ?? "",
			options: fields[3] ?? "",
		});
	}
	return entries;
}

/** Whether mount point `candidate` is the better one to show for a device than `current` (the root, then the shallowest). */
function betterMount(candidate: string, current: string): boolean {
	if (candidate === "/") return current !== "/";
	if (current === "/") return false;
	const depth = (path: string): number => path.split("/").filter(Boolean).length;
	return (
		depth(candidate) < depth(current) || (depth(candidate) === depth(current) && candidate.length < current.length)
	);
}

/** The real filesystems of /proc/mounts' entries, one per source (its root-most mount point), the root first. */
export function selectFilesystems(entries: readonly MountEntry[]): MountEntry[] {
	const bySource = new Map<string, MountEntry>();
	for (const entry of entries) {
		if (!REAL_FILESYSTEMS.has(entry.type)) continue;
		if (entry.source.startsWith("/dev/loop")) continue;
		const open = bySource.get(entry.source);
		if (open === undefined || betterMount(entry.mount, open.mount)) bySource.set(entry.source, entry);
	}
	return [...bySource.values()].sort((a, b) =>
		a.mount === "/" ? -1 : b.mount === "/" ? 1 : a.mount.localeCompare(b.mount),
	);
}

/** Every mounted real filesystem's space, read with statfs (df's used = blocks − free; its use% = used / (used + available)). */
async function readFilesystems(): Promise<FilesystemSample[]> {
	const text = await readText("/proc/mounts");
	if (text === undefined) return [];
	const out: FilesystemSample[] = [];
	for (const entry of selectFilesystems(parseMounts(text))) {
		let stats: Awaited<ReturnType<typeof statfs>>;
		try {
			stats = await statfs(entry.mount);
		} catch {
			continue;
		}
		const bsize = Number(stats.bsize);
		const total = bsize * Number(stats.blocks);
		if (!Number.isFinite(total) || total <= 0) continue;
		const free = bsize * Number(stats.bfree);
		const available = Math.max(0, bsize * Number(stats.bavail));
		const used = Math.max(0, total - free);
		const capacity = used + available;
		out.push({
			mount: entry.mount,
			device: entry.source,
			type: entry.type,
			total,
			used,
			available,
			usage: capacity > 0 ? round(clamp01(used / capacity), 4) : 0,
		});
	}
	return out;
}

/** A network interface's counters from /proc/net/dev: bytes received and sent since boot. */
export type NetCounters = { readonly rx: number; readonly tx: number };

/** Parse /proc/net/dev into received and sent bytes per interface, loopback left out. */
export function parseNetDev(text: string): Map<string, NetCounters> {
	const interfaces = new Map<string, NetCounters>();
	for (const line of text.split("\n")) {
		const colon = line.indexOf(":");
		if (colon < 0) continue;
		const name = line.slice(0, colon).trim();
		if (name === "" || name === "lo") continue;
		const fields = line
			.slice(colon + 1)
			.trim()
			.split(/\s+/);
		const rx = Number(fields[0]);
		const tx = Number(fields[8]);
		if (!Number.isFinite(rx) || !Number.isFinite(tx)) continue;
		interfaces.set(name, { rx, tx });
	}
	return interfaces;
}

/** One process as /proc/<pid>/stat tells it: its command name, CPU ticks, resident bytes, threads and start time. */
export type ProcSample = {
	readonly pid: number;
	readonly name: string;
	readonly ticks: number;
	readonly rss: number;
	readonly threads: number;
	readonly start: number;
};

/** Parse /proc/<pid>/stat; the command name may hold spaces and parentheses, so it is cut between the outer ones. */
export function parseProcPidStat(pid: number, text: string): ProcSample | null {
	const open = text.indexOf("(");
	const close = text.lastIndexOf(")");
	if (open < 0 || close <= open) return null;
	const name = text.slice(open + 1, close);
	const fields = text
		.slice(close + 2)
		.trimStart()
		.split(" ");
	const utime = Number(fields[11]);
	const stime = Number(fields[12]);
	const threads = Number(fields[17]);
	const start = Number(fields[19]);
	const rss = Number(fields[21]);
	if (![utime, stime, threads, start, rss].every(Number.isFinite)) return null;
	return { pid, name, ticks: utime + stime, rss: Math.max(0, rss) * PAGE_SIZE, threads, start };
}

/** One reading of the Linux machine's counters. */
type RawState = {
	readonly at: number;
	readonly stat: ProcStat | null;
	readonly meminfo: Record<string, number> | null;
	readonly load: readonly [number, number, number];
	readonly uptime: number;
	readonly disk: Map<string, DiskCounters>;
	readonly net: Map<string, NetCounters>;
	readonly procs: readonly ProcSample[];
};

/** Every process's stat line, read in parallel; a process gone by the time it is read is skipped. */
async function readProcesses(): Promise<ProcSample[]> {
	const entries = await readdir("/proc").catch(() => [] as string[]);
	const pids = entries.filter((entry) => /^\d+$/.test(entry)).map(Number);
	const out: ProcSample[] = [];
	await Promise.all(
		pids.map(async (pid) => {
			const text = await readText(`/proc/${pid}/stat`);
			if (text === undefined) return;
			const sample = parseProcPidStat(pid, text);
			if (sample !== null) out.push(sample);
		}),
	);
	return out;
}

/** Read the Linux machine's counters at this moment. */
async function readRaw(): Promise<RawState> {
	const at = Date.now();
	const [statText, memText, loadText, uptimeText, diskText, netText, procs] = await Promise.all([
		readText("/proc/stat"),
		readText("/proc/meminfo"),
		readText("/proc/loadavg"),
		readText("/proc/uptime"),
		readText("/proc/diskstats"),
		readText("/proc/net/dev"),
		readProcesses(),
	]);
	const uptimeSec = Number(uptimeText?.trim().split(/\s+/)[0]);
	return {
		at,
		stat: statText === undefined ? null : parseProcStat(statText),
		meminfo: memText === undefined ? null : parseMeminfo(memText),
		load: loadText === undefined ? [0, 0, 0] : parseLoadavg(loadText),
		uptime: Number.isFinite(uptimeSec) ? uptimeSec : 0,
		disk: diskText === undefined ? new Map() : parseDiskstats(diskText),
		net: netText === undefined ? new Map() : parseNetDev(netText),
		procs,
	};
}

/** Every temperature sensor under /sys/class/hwmon, hottest first. */
async function readTemperatures(): Promise<Temperature[]> {
	const chips = await readdir("/sys/class/hwmon").catch(() => [] as string[]);
	const out: Temperature[] = [];
	for (const chip of chips) {
		if (!chip.startsWith("hwmon")) continue;
		const dir = `/sys/class/hwmon/${chip}`;
		const name = (await readText(`${dir}/name`))?.trim() || chip;
		const files = await readdir(dir).catch(() => [] as string[]);
		for (const file of files) {
			if (!/^temp\d+_input$/.test(file)) continue;
			const raw = Number(await readText(`${dir}/${file}`));
			if (!Number.isFinite(raw)) continue;
			const celsius = raw / 1000;
			if (celsius < -40 || celsius > 150) continue;
			const label = (await readText(`${dir}/${file.replace("_input", "_label")}`))?.trim() ?? "";
			out.push({ name, label, celsius: round(celsius, 1) });
		}
	}
	out.sort((a, b) => b.celsius - a.celsius);
	return out;
}

/** Every DRM card that reports a driver or VRAM, from /sys/class/drm. */
async function readGpus(): Promise<GpuSample[]> {
	const cards = await readdir("/sys/class/drm").catch(() => [] as string[]);
	const out: GpuSample[] = [];
	for (const card of cards) {
		if (!/^card\d+$/.test(card)) continue;
		const dir = `/sys/class/drm/${card}/device`;
		const uevent = (await readText(`${dir}/uevent`)) ?? "";
		const driver = /^DRIVER=(.+)$/m.exec(uevent)?.[1]?.trim();
		const pci = /^PCI_ID=([0-9A-Fa-f:]+)$/m.exec(uevent)?.[1] ?? null;
		const vramTotal = Number(await readText(`${dir}/mem_info_vram_total`));
		const vramUsed = Number(await readText(`${dir}/mem_info_vram_used`));
		const busyPercent = Number(await readText(`${dir}/gpu_busy_percent`));
		if (driver === undefined && !Number.isFinite(vramTotal)) continue;
		out.push({
			name: driver === "amdgpu" ? "AMD Radeon" : (driver ?? "GPU"),
			pci,
			busy: Number.isFinite(busyPercent) ? round(clamp01(busyPercent / 100), 4) : null,
			vramUsed: Number.isFinite(vramUsed) ? vramUsed : null,
			vramTotal: Number.isFinite(vramTotal) && vramTotal > 0 ? vramTotal : null,
		});
	}
	return out;
}

/** Every battery under /sys/class/power_supply. */
async function readBatteries(): Promise<BatterySample[]> {
	const entries = await readdir("/sys/class/power_supply").catch(() => [] as string[]);
	const out: BatterySample[] = [];
	for (const name of entries) {
		const dir = `/sys/class/power_supply/${name}`;
		const type = (await readText(`${dir}/type`))?.trim();
		if (type !== "Battery") continue;
		const status = (await readText(`${dir}/status`))?.trim() ?? "Unknown";
		let percent = Number(await readText(`${dir}/capacity`));
		if (!Number.isFinite(percent)) {
			const now = Number(await readText(`${dir}/energy_now`));
			const full = Number(await readText(`${dir}/energy_full`));
			if (Number.isFinite(now) && Number.isFinite(full) && full > 0) percent = (now / full) * 100;
		}
		let powerW = Number(await readText(`${dir}/power_now`)) / 1e6;
		if (!Number.isFinite(powerW)) {
			const current = Number(await readText(`${dir}/current_now`));
			const voltage = Number(await readText(`${dir}/voltage_now`));
			powerW = Number.isFinite(current) && Number.isFinite(voltage) ? (current * voltage) / 1e12 : Number.NaN;
		}
		out.push({
			name,
			status,
			percent: Number.isFinite(percent) && percent >= 0 && percent <= 100 ? Math.round(percent) : null,
			powerW: Number.isFinite(powerW) && powerW >= 0 ? round(powerW, 1) : null,
		});
	}
	return out;
}

/** The first CPU's current frequency in MHz, when the kernel reports it. */
async function readFreqMHz(): Promise<number | null> {
	for (const path of [
		"/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq",
		"/sys/devices/system/cpu/cpu0/cpufreq/cpuinfo_avg_freq",
	]) {
		const value = Number(await readText(path));
		if (Number.isFinite(value) && value > 0) return Math.round(value / 1000);
	}
	return null;
}

/** The CPU's model name from /proc/cpuinfo. */
async function readCpuModel(): Promise<string | null> {
	const text = await readText("/proc/cpuinfo");
	return /^model name\s*:\s*(.+)$/m.exec(text ?? "")?.[1]?.trim() ?? null;
}

/** A process's command line, NULs turned to spaces and cut to 240 characters; null for a kernel thread. */
async function readCommand(pid: number): Promise<string | null> {
	const text = await readText(`/proc/${pid}/cmdline`);
	if (text === undefined) return null;
	const line = text.replace(/\0+/g, " ").trim();
	if (line === "") return null;
	return line.length > 240 ? `${line.slice(0, 239)}…` : line;
}

/** The network's received and sent bytes per second between two readings, loopback already left out. */
function netRates(
	prev: Map<string, NetCounters>,
	next: Map<string, NetCounters>,
	dt: number,
): readonly [number, number] {
	let rx = 0;
	let tx = 0;
	for (const [name, counters] of next) {
		const before = prev.get(name);
		if (before === undefined) continue;
		rx += Math.max(0, counters.rx - before.rx);
		tx += Math.max(0, counters.tx - before.tx);
	}
	return dt <= 0 ? [0, 0] : [Math.round(rx / dt), Math.round(tx / dt)];
}

/** Every whole disk's rates between two readings of /proc/diskstats: bytes/s, IOPS and its busy share of the window, busiest first. */
export function diskRates(prev: Map<string, DiskCounters>, next: Map<string, DiskCounters>, dt: number): DiskRate[] {
	const rates: DiskRate[] = [];
	const diff = (a: number, b: number): number => Math.max(0, b - a);
	for (const [name, counters] of next) {
		const base = prev.get(name) ?? counters;
		const read = diff(base.read, counters.read);
		const write = diff(base.write, counters.write);
		const reads = diff(base.reads, counters.reads);
		const writes = diff(base.writes, counters.writes);
		const ioMs = diff(base.ioMs, counters.ioMs);
		rates.push({
			name,
			readBps: dt > 0 ? Math.round(read / dt) : 0,
			writeBps: dt > 0 ? Math.round(write / dt) : 0,
			readIops: dt > 0 ? round(reads / dt, 1) : 0,
			writeIops: dt > 0 ? round(writes / dt, 1) : 0,
			utilization: dt > 0 ? round(clamp01(ioMs / (dt * 1000)), 4) : 0,
		});
	}
	rates.sort(
		(a, b) =>
			b.utilization - a.utilization ||
			b.readBps + b.writeBps - (a.readBps + a.writeBps) ||
			a.name.localeCompare(b.name),
	);
	return rates;
}

/** A process with its CPU share of the window and its resident memory, before its command line is read. */
type ProcessRow = {
	readonly pid: number;
	readonly name: string;
	readonly cpu: number;
	readonly memory: number;
	readonly threads: number;
};

/** Every process's CPU percent (100 = one core) and memory between two readings. */
function processRows(prev: readonly ProcSample[], next: readonly ProcSample[], dt: number): ProcessRow[] {
	const before = new Map(prev.map((sample) => [sample.pid, sample]));
	return next.map((sample) => {
		const earlier = before.get(sample.pid);
		const same = earlier !== undefined && earlier.start === sample.start;
		const cpu = same && dt > 0 ? Math.max(0, (sample.ticks - earlier.ticks) / CLK_TCK / dt) * 100 : 0;
		return {
			pid: sample.pid,
			name: sample.name,
			cpu: round(cpu, 1),
			memory: sample.rss,
			threads: sample.threads,
		};
	});
}

/** Fill in the command lines of the processes the top lists show. */
async function withCommands(rows: readonly ProcessRow[]): Promise<ProcessSample[]> {
	return Promise.all(rows.map(async (row) => ({ ...row, command: await readCommand(row.pid) })));
}

/** The os-only reading's CPU counters: `os.cpus()` times summed to their parts. */
type OsCpuTimes = { readonly idle: number; readonly user: number; readonly system: number };

/** Read `os.cpus()` times as idle, user and system milliseconds per core. */
function osTimes(): readonly OsCpuTimes[] {
	return cpus().map((core) => ({
		idle: core.times.idle,
		user: core.times.user + core.times.nice,
		system: core.times.sys + core.times.irq,
	}));
}

/** The activity between two `os.cpus()` readings of one core. */
function osCpuDelta(prev: OsCpuTimes, next: OsCpuTimes): CpuDelta {
	const user = Math.max(0, next.user - prev.user);
	const system = Math.max(0, next.system - prev.system);
	const idle = Math.max(0, next.idle - prev.idle);
	const total = user + system + idle;
	if (total <= 0) return { usage: 0, user: 0, system: 0, iowait: 0 };
	return {
		usage: round(clamp01((user + system) / total), 4),
		user: round(clamp01(user / total), 4),
		system: round(clamp01(system / total), 4),
		iowait: 0,
	};
}

/** What a monitor keeps between reads. */
export type Monitor = {
	/** The latest sample, the recent history and the busiest processes. */
	read(): Promise<ActivitySnapshot>;
};

/**
 * Make the monitor: reads share its previous counters for the deltas and its rolling history, and a read within
 * `CACHE_MS` of the last answers the last snapshot.
 */
export function createMonitor(): Monitor {
	let previousRaw: RawState | undefined;
	let previousOs: readonly OsCpuTimes[] | undefined;
	let cached: { at: number; snapshot: ActivitySnapshot } | undefined;
	let inflight: Promise<ActivitySnapshot> | undefined;
	const history: HistoryPoint[] = [];
	let model: string | null | undefined;
	const host: HostInfo = { name: hostname(), platform: platform(), kernel: release() };

	const snapshot = async (): Promise<ActivitySnapshot> => {
		if (platform() !== "linux" || (await readdir("/proc").catch(() => undefined)) === undefined) {
			return snapshotOs();
		}
		model ??= await readCpuModel();
		let base = previousRaw;
		let next = await readRaw();
		if (base === undefined) {
			base = next;
			await wait(PRIME_MS);
			next = await readRaw();
		}
		previousRaw = next;
		const [temperatures, gpu, batteries, freqMHz, filesystems] = await Promise.all([
			readTemperatures(),
			readGpus(),
			readBatteries(),
			readFreqMHz(),
			readFilesystems(),
		]);
		const dt = Math.max((next.at - base.at) / 1000, 0.001);
		const aggregate =
			base.stat !== null && next.stat !== null ? cpuDelta(base.stat.aggregate, next.stat.aggregate) : zeroDelta();
		const cores =
			next.stat?.cores.map((line, index) => {
				const earlier = base.stat?.cores[index];
				return earlier === undefined ? 0 : cpuDelta(earlier, line).usage;
			}) ?? [];
		const memory = memoryOf(next.meminfo ?? {});
		const devices = diskRates(base.disk, next.disk, dt);
		const diskRead = devices.reduce((sum, device) => sum + device.readBps, 0);
		const diskWrite = devices.reduce((sum, device) => sum + device.writeBps, 0);
		const disk: DiskSample = {
			readBps: diskRead,
			writeBps: diskWrite,
			readIops: round(
				devices.reduce((sum, device) => sum + device.readIops, 0),
				1,
			),
			writeIops: round(
				devices.reduce((sum, device) => sum + device.writeIops, 0),
				1,
			),
			utilization: devices.reduce((max, device) => Math.max(max, device.utilization), 0),
			devices,
		};
		const [netRx, netTx] = netRates(base.net, next.net, dt);
		const rows = processRows(base.procs, next.procs, dt);
		const byCpu = [...rows].sort((a, b) => b.cpu - a.cpu || b.memory - a.memory).slice(0, TOP_COUNT);
		const byMemory = [...rows].sort((a, b) => b.memory - a.memory || b.cpu - a.cpu).slice(0, TOP_COUNT);
		const shown = new Map<number, ProcessRow>();
		for (const row of [...byCpu, ...byMemory]) shown.set(row.pid, row);
		const filled = new Map((await withCommands([...shown.values()])).map((sample) => [sample.pid, sample]));
		const pick = (rows: readonly ProcessRow[]): ProcessSample[] =>
			rows.map((row) => filled.get(row.pid) ?? { ...row, command: null });

		const cpu: CpuSample = {
			usage: aggregate.usage,
			user: aggregate.user,
			system: aggregate.system,
			iowait: aggregate.iowait,
			cores,
			load: next.load,
			count: cpus().length,
			model: model ?? null,
			freqMHz,
		};
		const net: NetSample = { rxBps: netRx, txBps: netTx };
		const sample: ActivitySample = {
			at: next.at,
			uptime: next.uptime,
			processCount: next.procs.length,
			cpu,
			memory,
			disk,
			filesystems,
			net,
			temperatures,
			gpu,
			batteries,
		};
		const hottest = temperatures[0]?.celsius ?? null;
		const point: HistoryPoint = {
			at: sample.at,
			cpu: cpu.usage,
			memory: memory.total > 0 ? memory.used / memory.total : 0,
			netRx,
			netTx,
			diskRead,
			diskWrite,
			temperature: hottest,
		};
		pushHistory(history, point);
		return { host, sample, history: [...history], top: { cpu: pick(byCpu), memory: pick(byMemory) } };
	};

	const snapshotOs = async (): Promise<ActivitySnapshot> => {
		let base = previousOs;
		let next = osTimes();
		if (base === undefined) {
			base = next;
			await wait(PRIME_MS);
			next = osTimes();
		}
		previousOs = next;
		const deltas = next.map((times, index) => {
			const earlier = base[index];
			return earlier === undefined ? zeroDelta() : osCpuDelta(earlier, times);
		});
		const count = next.length;
		const usage = count === 0 ? 0 : deltas.reduce((sum, delta) => sum + delta.usage, 0) / count;
		const user = count === 0 ? 0 : deltas.reduce((sum, delta) => sum + delta.user, 0) / count;
		const system = count === 0 ? 0 : deltas.reduce((sum, delta) => sum + delta.system, 0) / count;
		const total = totalmem();
		const available = freemem();
		const load = loadavg();
		const cores = cpus();
		const cpu: CpuSample = {
			usage: round(usage, 4),
			user: round(user, 4),
			system: round(system, 4),
			iowait: 0,
			cores: deltas.map((delta) => delta.usage),
			load: [load[0] ?? 0, load[1] ?? 0, load[2] ?? 0],
			count,
			model: cores[0]?.model ?? null,
			freqMHz: cores[0]?.speed > 0 ? cores[0].speed : null,
		};
		const memory: MemorySample = {
			total,
			used: Math.max(0, total - available),
			available,
			buffers: 0,
			cached: 0,
			swapTotal: 0,
			swapUsed: 0,
		};
		const sample: ActivitySample = {
			at: Date.now(),
			uptime: uptime(),
			processCount: 0,
			cpu,
			memory,
			disk: { readBps: 0, writeBps: 0, readIops: 0, writeIops: 0, utilization: 0, devices: [] },
			filesystems: [],
			net: { rxBps: 0, txBps: 0 },
			temperatures: [],
			gpu: [],
			batteries: [],
		};
		pushHistory(history, {
			at: sample.at,
			cpu: cpu.usage,
			memory: memory.total > 0 ? memory.used / memory.total : 0,
			netRx: 0,
			netTx: 0,
			diskRead: 0,
			diskWrite: 0,
			temperature: null,
		});
		return { host, sample, history: [...history], top: { cpu: [], memory: [] } };
	};

	const read = async (): Promise<ActivitySnapshot> => {
		const now = Date.now();
		if (cached !== undefined && now - cached.at < CACHE_MS) return cached.snapshot;
		if (inflight !== undefined) return inflight;
		inflight = (async () => {
			const taken = await snapshot();
			cached = { at: Date.now(), snapshot: taken };
			return taken;
		})();
		try {
			return await inflight;
		} finally {
			inflight = undefined;
		}
	};
	return { read };
}

/** A CPU split with nothing in its window. */
function zeroDelta(): CpuDelta {
	return { usage: 0, user: 0, system: 0, iowait: 0 };
}

/** Append one point to the rolling history, at most one per `HISTORY_MIN_MS`. */
function pushHistory(history: HistoryPoint[], point: HistoryPoint): void {
	const last = history[history.length - 1];
	if (last !== undefined && point.at - last.at < HISTORY_MIN_MS) return;
	history.push(point);
	if (history.length > HISTORY_LIMIT) history.splice(0, history.length - HISTORY_LIMIT);
}
