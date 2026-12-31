// The monitor's parsing and sampling: the pure parsers read Linux's formats exactly, and a live read on Linux answers
// a complete, sane snapshot and a cached second read.

import assert from "node:assert/strict";
import { platform } from "node:os";
import { it } from "node:test";
import {
	cpuDelta,
	createMonitor,
	isWholeDisk,
	memoryOf,
	parseDiskstats,
	parseLoadavg,
	parseMeminfo,
	parseNetDev,
	parseProcPidStat,
	parseProcStat,
} from "../server/monitor.ts";

const PROC_STAT = `cpu  100 10 50 1000 20 5 5 0 0 0
cpu0 40 4 20 500 10 2 2 0 0 0
cpu1 60 6 30 500 10 3 3 0 0 0
intr 12345
`;

it("parses /proc/stat's aggregate and per-core lines", () => {
	const stat = parseProcStat(PROC_STAT);
	assert.ok(stat !== null);
	assert.deepEqual(stat.aggregate, {
		user: 100,
		nice: 10,
		system: 50,
		idle: 1000,
		iowait: 20,
		irq: 5,
		softirq: 5,
		steal: 0,
	});
	assert.equal(stat.cores.length, 2);
	assert.equal(stat.cores[1]?.user, 60);
});

it("computes the CPU split between two readings of a line", () => {
	const before = { user: 100, nice: 0, system: 50, idle: 1000, iowait: 10, irq: 0, softirq: 0, steal: 0 };
	const after = { user: 150, nice: 10, system: 70, idle: 1050, iowait: 20, irq: 0, softirq: 0, steal: 0 };
	// Window: user 60, system 20, idle 50, iowait 10 → total 140, usage (60+20)/140.
	assert.deepEqual(cpuDelta(before, after), { usage: 0.5714, user: 0.4286, system: 0.1429, iowait: 0.0714 });
});

it("reads /proc/meminfo into bytes and derives used and swap", () => {
	const info = parseMeminfo(
		"MemTotal:        1000 kB\nMemAvailable:     400 kB\nMemFree: 100 kB\nCached: 200 kB\nBuffers: 20 kB\nSwapTotal: 500 kB\nSwapFree: 300 kB\n",
	);
	assert.equal(info.MemTotal, 1000 * 1024);
	const memory = memoryOf(info);
	assert.equal(memory.total, 1000 * 1024);
	assert.equal(memory.used, 600 * 1024);
	assert.equal(memory.available, 400 * 1024);
	assert.equal(memory.swapTotal, 500 * 1024);
	assert.equal(memory.swapUsed, 200 * 1024);
});

it("reads the three load averages", () => {
	assert.deepEqual(parseLoadavg("5.49 2.49 1.94 2/571 240399\n"), [5.49, 2.49, 1.94]);
});

it("keeps only whole physical disks and converts sectors to bytes", () => {
	assert.equal(isWholeDisk("sda"), true);
	assert.equal(isWholeDisk("nvme0n1"), true);
	assert.equal(isWholeDisk("sda1"), false);
	assert.equal(isWholeDisk("nvme0n1p1"), false);
	assert.equal(isWholeDisk("zram0"), false);
	assert.equal(isWholeDisk("dm-0"), false);
	const disks = parseDiskstats(
		"   8       0 sda 1 2 100 4 5 6 50 7 0 0 0 0 0 0 0 0 0\n" +
			"   8       1 sda1 1 2 999 4 5 6 999 7 0 0 0 0 0 0 0 0 0\n" +
			" 252       0 zram0 1 2 999 4 5 6 999 7 0 0 0 0 0 0 0 0 0\n",
	);
	assert.deepEqual([...disks], [["sda", { read: 100 * 512, write: 50 * 512 }]]);
});

it("reads network bytes per interface, leaving loopback out", () => {
	const net = parseNetDev(
		"Inter-|   Receive                                                |  Transmit\n face |bytes    packets errs drop fifo frame compressed multicast|bytes    packets errs drop fifo colls carrier compressed\n" +
			"    lo: 1000 1 0 0 0 0 0 0 1000 1 0 0 0 0 0 0\n" +
			"enp2s0: 4000 2 0 0 0 0 0 0 3000 3 0 0 0 0 0 0\n",
	);
	assert.deepEqual([...net], [["enp2s0", { rx: 4000, tx: 3000 }]]);
});

it("parses a process's stat line even when its name holds spaces and parentheses", () => {
	const line =
		"1234 (Web Content (main)) S 1 1234 1234 0 -1 4194560 100 0 0 0 200 50 0 0 20 0 7 0 28 1000 300 18446744073709551615 0 0 0\n";
	const sample = parseProcPidStat(1234, line);
	assert.ok(sample !== null);
	assert.equal(sample.pid, 1234);
	assert.equal(sample.name, "Web Content (main)");
	assert.equal(sample.ticks, 250);
	assert.equal(sample.threads, 7);
	assert.equal(sample.start, 28);
	assert.equal(sample.rss, 300 * 4096);
});

it("returns null for a malformed stat line", () => {
	assert.equal(parseProcPidStat(1, "not a stat line"), null);
});

it("answers a complete snapshot on Linux and caches a second read", async (t) => {
	if (platform() !== "linux") return t.skip("Linux /proc only");
	const monitor = createMonitor();
	const first = await monitor.read();
	assert.equal(first.host.platform, "linux");
	assert.ok(first.host.name.length > 0);
	assert.ok(first.sample.cpu.count > 0);
	assert.equal(first.sample.cpu.cores.length, first.sample.cpu.count);
	assert.ok(first.sample.cpu.usage >= 0 && first.sample.cpu.usage <= 1);
	assert.ok(first.sample.memory.total > 0);
	assert.ok(first.sample.memory.used <= first.sample.memory.total);
	assert.ok(first.sample.processCount > 0);
	assert.ok(first.sample.uptime > 0);
	assert.equal(first.history.length, 1);
	assert.equal(first.history[0]?.at, first.sample.at);
	assert.ok(first.top.cpu.length > 0);
	assert.ok(first.top.memory.length > 0);
	assert.ok(first.top.cpu.every((row) => row.cpu >= 0 && row.memory >= 0 && row.pid > 0));
	// A second read right away answers the same cached snapshot.
	const second = await monitor.read();
	assert.equal(second, first);
});
