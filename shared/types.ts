// The shapes the server samples and the page draws: one reading of the machine's hardware, the compact history the
// graphs use, and the busiest processes. Data only: imported by the server, the page and the tests.

/** One temperature sensor: the hwmon chip's name, its label if it has one, and the reading in degrees Celsius. */
export type Temperature = { readonly name: string; readonly label: string; readonly celsius: number };

/** The CPU's activity over the sample's window: fractions of the window (0..1), per core. */
export type CpuSample = {
	readonly usage: number;
	readonly user: number;
	readonly system: number;
	readonly iowait: number;
	readonly cores: readonly number[];
	readonly load: readonly [number, number, number];
	readonly count: number;
	readonly model: string | null;
	readonly freqMHz: number | null;
};

/** Memory in bytes: what is used, what the system may still hand out, its caches, and the swap. */
export type MemorySample = {
	readonly total: number;
	readonly used: number;
	readonly available: number;
	readonly buffers: number;
	readonly cached: number;
	readonly swapTotal: number;
	readonly swapUsed: number;
};

/** One whole physical disk's rates over the sample's window: bytes per second, operations per second, and its busy share (0..1). */
export type DiskRate = {
	readonly name: string;
	readonly readBps: number;
	readonly writeBps: number;
	readonly readIops: number;
	readonly writeIops: number;
	readonly utilization: number;
};

/** Disk throughput over the sample's window: the totals in bytes and operations per second, the busiest disk's share, and each disk. */
export type DiskSample = {
	readonly readBps: number;
	readonly writeBps: number;
	readonly readIops: number;
	readonly writeIops: number;
	readonly utilization: number;
	readonly devices: readonly DiskRate[];
};

/** A mounted filesystem: its mount point, source and type, and its space in bytes. `usage` is used / (used + available), 0..1. */
export type FilesystemSample = {
	readonly mount: string;
	readonly device: string;
	readonly type: string;
	readonly total: number;
	readonly used: number;
	readonly available: number;
	readonly usage: number;
};

/** Network throughput over the sample's window (loopback left out), in bytes per second. */
export type NetSample = { readonly rxBps: number; readonly txBps: number };

/** A GPU: its driver's name, how busy it is (0..1) when it says, and its video memory. */
export type GpuSample = {
	readonly name: string;
	readonly pci: string | null;
	readonly busy: number | null;
	readonly vramUsed: number | null;
	readonly vramTotal: number | null;
};

/** A battery: charge percent when known, its status word, and its draw in watts when known. */
export type BatterySample = {
	readonly name: string;
	readonly status: string;
	readonly percent: number | null;
	readonly powerW: number | null;
};

/** The machine's reading at one moment. */
export type ActivitySample = {
	readonly at: number;
	readonly uptime: number;
	readonly processCount: number;
	readonly cpu: CpuSample;
	readonly memory: MemorySample;
	readonly disk: DiskSample;
	readonly filesystems: readonly FilesystemSample[];
	readonly net: NetSample;
	readonly temperatures: readonly Temperature[];
	readonly gpu: readonly GpuSample[];
	readonly batteries: readonly BatterySample[];
};

/** One process in the top lists: CPU percent (100 = one core busy), resident memory in bytes. */
export type ProcessSample = {
	readonly pid: number;
	readonly name: string;
	readonly command: string | null;
	readonly cpu: number;
	readonly memory: number;
	readonly threads: number;
};

/** One point of the history the graphs draw. */
export type HistoryPoint = {
	readonly at: number;
	readonly cpu: number;
	readonly memory: number;
	readonly netRx: number;
	readonly netTx: number;
	readonly diskRead: number;
	readonly diskWrite: number;
	readonly temperature: number | null;
};

/** The machine Pi runs on. */
export type HostInfo = { readonly name: string; readonly platform: string; readonly kernel: string };

/** One read of the monitor: the latest sample, the recent history and the busiest processes. */
export type ActivitySnapshot = {
	readonly host: HostInfo;
	readonly sample: ActivitySample;
	readonly history: readonly HistoryPoint[];
	readonly top: { readonly cpu: readonly ProcessSample[]; readonly memory: readonly ProcessSample[] };
};

/** How many history points the monitor keeps. */
export const HISTORY_LIMIT = 60;

/** How many processes each top list holds. */
export const TOP_COUNT = 8;
