// The Activity Monitor's panel: CPU and memory cards with their recent graphs and per-core bars, network, disk,
// temperatures, GPU, battery, and the busiest processes. Shared by the chat chip's popup and the app page.

import { ErrorLine, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { messages } from "../messages.ts";
import type {
	ActivitySample,
	ActivitySnapshot,
	BatterySample,
	CpuSample,
	DiskSample,
	FilesystemSample,
	GpuSample,
	HistoryPoint,
	MemorySample,
	NetSample,
	ProcessSample,
	Temperature,
} from "../shared/types.ts";
import styles from "./activity.module.css";
import { formatBytes, formatFrequency, formatIops, formatPercent, formatProcessCpu, formatRate } from "./format.ts";

/** The panel's props: one snapshot, and the last read's refusal when there is one. */
export type ActivityPanelProps = {
	readonly snapshot: ActivitySnapshot;
	readonly error?: string | undefined;
};

/** The whole Activity Monitor panel. */
export function ActivityPanel({ snapshot, error }: ActivityPanelProps) {
	const { sample, history, top } = snapshot;
	return (
		<div className={styles.panel} data-activity-panel="">
			<ErrorLine text={error} />
			<div className={styles.grid}>
				<CpuCard cpu={sample.cpu} history={history} />
				<MemoryCard memory={sample.memory} history={history} />
			</div>
			<div className={styles.grid3}>
				<NetworkCard history={history} net={sample.net} />
				<DiskCard disk={sample.disk} history={history} />
				<TemperatureCard temperatures={sample.temperatures} />
			</div>
			<StorageCard disks={sample.disk.devices} filesystems={sample.filesystems} />
			{sample.gpu.length > 0 || sample.batteries.length > 0 ? (
				<div className={styles.grid3}>
					<GpuCard gpu={sample.gpu} />
					<BatteryCard batteries={sample.batteries} />
				</div>
			) : null}
			<ProcessesCard rows={top} sample={sample} />
		</div>
	);
}

/** One history series drawn as a line over a filled area, at most two series. */
function Sparkline({
	primary,
	secondary,
	max,
	label,
}: {
	readonly primary: readonly number[];
	readonly secondary?: readonly number[];
	readonly max: number;
	readonly label: string;
}) {
	const width = 100;
	const height = 32;
	const scale = max > 0 ? max : 1;
	const x = (index: number, count: number): number => (count <= 1 ? width : (index / (count - 1)) * width);
	const y = (value: number): number => height - Math.min(1, Math.max(0, value / scale)) * height;
	const line = (values: readonly number[]): string =>
		values.map((value, index) => `${x(index, values.length).toFixed(2)},${y(value).toFixed(2)}`).join(" ");
	const area = (values: readonly number[]): string | undefined =>
		values.length < 2
			? undefined
			: `${x(0, values.length).toFixed(2)},${height} ${line(values)} ${x(values.length - 1, values.length).toFixed(2)},${height}`;
	const primaryArea = area(primary);
	return (
		<div className={styles.spark}>
			<svg aria-label={label} preserveAspectRatio="none" role="img" viewBox={`0 0 ${width} ${height}`}>
				{primaryArea === undefined ? null : <polygon className={styles.sparkFill} points={primaryArea} />}
				<polyline className={styles.sparkLine} points={line(primary)} vectorEffect="non-scaling-stroke" />
				{secondary === undefined ? null : (
					<polyline className={styles.sparkLineAlt} points={line(secondary)} vectorEffect="non-scaling-stroke" />
				)}
			</svg>
		</div>
	);
}

/** One labelled value. */
function Fact({ label, value }: { readonly label: string; readonly value: string }) {
	return (
		<div className={styles.fact}>
			<span className={styles.factLabel}>{label}</span>
			<span className={styles.factValue}>{value}</span>
		</div>
	);
}

/** The CPU card: usage, user/system split, recent graph, per-core bars, load and frequency. */
function CpuCard({ cpu, history }: { readonly cpu: CpuSample; readonly history: readonly HistoryPoint[] }) {
	const { t } = useMessages(messages);
	return (
		<section className={styles.card} data-activity-cpu-card="">
			<header className={styles.cardHead}>
				<h3 className={styles.cardTitle}>{t("cpuTitle")}</h3>
				<span className={styles.cardCaption}>
					{cpu.count} × {formatFrequency(cpu.freqMHz)}
				</span>
			</header>
			<div className={styles.bigRow}>
				<span className={styles.bigValue} data-activity-cpu={formatPercent(cpu.usage)}>
					{formatPercent(cpu.usage)}
				</span>
				<span className={styles.bigCaption}>
					{t("userLabel")} {formatPercent(cpu.user)} · {t("systemLabel")} {formatPercent(cpu.system)}
					{cpu.iowait > 0.005 ? ` · ${t("iowaitLabel")} ${formatPercent(cpu.iowait, 1)}` : ""}
				</span>
			</div>
			<Sparkline label={t("cpuTitle")} max={1} primary={history.map((point) => point.cpu)} />
			{cpu.cores.length > 0 ? (
				<div className={styles.cores}>
					{cpu.cores.map((usage, index) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: a core is its position on the chip.
						<div className={styles.core} key={`core-${index}`}>
							<span className={styles.coreName}>{index}</span>
							<span className={styles.coreTrack}>
								<span className={styles.coreFill} style={{ width: `${Math.min(100, usage * 100)}%` }} />
							</span>
							<span className={styles.coreValue}>{formatPercent(usage)}</span>
						</div>
					))}
				</div>
			) : null}
			<div className={styles.facts}>
				<Fact label={t("loadTitle")} value={cpu.load.map((value) => value.toFixed(2)).join(" / ")} />
				{cpu.model === null ? null : <Fact label={t("cpuTitle")} value={cpu.model} />}
			</div>
		</section>
	);
}

/** The memory card: used share, bar, recent graph, and available/cached/swap facts. */
function MemoryCard({ memory, history }: { readonly memory: MemorySample; readonly history: readonly HistoryPoint[] }) {
	const { t } = useMessages(messages);
	const fraction = memory.total > 0 ? memory.used / memory.total : 0;
	return (
		<section className={styles.card} data-activity-memory-card="">
			<header className={styles.cardHead}>
				<h3 className={styles.cardTitle}>{t("memoryTitle")}</h3>
				<span className={styles.cardCaption}>
					{t("usedOf", formatBytes(memory.used), formatBytes(memory.total))}
				</span>
			</header>
			<div className={styles.bigRow}>
				<span className={styles.bigValue} data-activity-memory={formatPercent(fraction)}>
					{formatPercent(fraction)}
				</span>
				<span className={styles.bigCaption}>{t("usedLabel")}</span>
			</div>
			<span className={styles.barTrack}>
				<span className={styles.barFill} style={{ width: `${Math.min(100, fraction * 100)}%` }} />
			</span>
			<Sparkline label={t("memoryTitle")} max={1} primary={history.map((point) => point.memory)} />
			<div className={styles.facts}>
				<Fact label={t("availableLabel")} value={formatBytes(memory.available)} />
				<Fact label={t("cachedLabel")} value={formatBytes(memory.cached)} />
				<Fact label={t("buffersLabel")} value={formatBytes(memory.buffers)} />
				{memory.swapTotal > 0 ? (
					<Fact
						label={t("swapTitle")}
						value={`${formatBytes(memory.swapUsed)} / ${formatBytes(memory.swapTotal)}`}
					/>
				) : null}
			</div>
		</section>
	);
}

/** The network or disk card: two rates and their recent graph. */
/** The network card: received and sent rates and their recent graph. */
function NetworkCard({ net, history }: { readonly net: NetSample; readonly history: readonly HistoryPoint[] }) {
	const { t } = useMessages(messages);
	const seriesA = history.map((point) => point.netRx);
	const seriesB = history.map((point) => point.netTx);
	const max = Math.max(1024, ...seriesA, ...seriesB);
	return (
		<section className={styles.card}>
			<header className={styles.cardHead}>
				<h3 className={styles.cardTitle}>{t("networkTitle")}</h3>
			</header>
			<div className={styles.rateRows}>
				<div className={styles.rateRow}>
					<span className={styles.rateLabel}>{t("receiveLabel")}</span>
					<span className={styles.rateValue}>{formatRate(net.rxBps)}</span>
				</div>
				<div className={styles.rateRow}>
					<span className={styles.rateLabel}>{t("sendLabel")}</span>
					<span className={styles.rateValue}>{formatRate(net.txBps)}</span>
				</div>
			</div>
			<Sparkline label={t("networkTitle")} max={max} primary={seriesA} secondary={seriesB} />
		</section>
	);
}

/** The disk card: read and write rates, total IOPS and the busiest disk's busy share, with the recent graph. */
function DiskCard({ disk, history }: { readonly disk: DiskSample; readonly history: readonly HistoryPoint[] }) {
	const { t } = useMessages(messages);
	const seriesA = history.map((point) => point.diskRead);
	const seriesB = history.map((point) => point.diskWrite);
	const max = Math.max(1024, ...seriesA, ...seriesB);
	return (
		<section className={styles.card} data-activity-disk-card="">
			<header className={styles.cardHead}>
				<h3 className={styles.cardTitle}>{t("diskTitle")}</h3>
				<span className={styles.cardCaption}>
					{t("busyLabel")} {formatPercent(disk.utilization)}
				</span>
			</header>
			<div className={styles.rateRows}>
				<div className={styles.rateRow}>
					<span className={styles.rateLabel}>{t("readLabel")}</span>
					<span className={styles.rateValue}>{formatRate(disk.readBps)}</span>
				</div>
				<div className={styles.rateRow}>
					<span className={styles.rateLabel}>{t("writeLabel")}</span>
					<span className={styles.rateValue}>{formatRate(disk.writeBps)}</span>
				</div>
				<div className={styles.rateRow}>
					<span className={styles.rateLabel}>{t("iopsLabel")}</span>
					<span className={styles.rateValue} data-activity-disk-iops="">
						{formatIops(disk.readIops)} / {formatIops(disk.writeIops)}
					</span>
				</div>
			</div>
			<Sparkline label={t("diskTitle")} max={max} primary={seriesA} secondary={seriesB} />
		</section>
	);
}

/** The storage card: every whole physical disk's rates, IOPS and busy bar, and every real filesystem's space. */
function StorageCard({
	disks,
	filesystems,
}: {
	readonly disks: readonly DiskSample["devices"][number][];
	readonly filesystems: readonly FilesystemSample[];
}) {
	const { t } = useMessages(messages);
	return (
		<section className={styles.card} data-activity-storage="">
			<header className={styles.cardHead}>
				<h3 className={styles.cardTitle}>{t("storageTitle")}</h3>
			</header>
			<div className={styles.storageGrid}>
				<div className={styles.storageCol} data-activity-disks="">
					<h4 className={styles.subTitle}>{t("devicesTitle")}</h4>
					{disks.length === 0 ? (
						<p className={styles.note}>{t("noDevices")}</p>
					) : (
						disks.map((disk) => (
							<div className={styles.storageRow} data-disk-device={disk.name} key={disk.name}>
								<div className={styles.storageHead}>
									<span className={styles.storageName}>{disk.name}</span>
									<span className={styles.storageMeta}>
										{t("readLabel")} {formatRate(disk.readBps)} · {t("writeLabel")}{" "}
										{formatRate(disk.writeBps)}
									</span>
									<span className={styles.storageRight}>{formatPercent(disk.utilization)}</span>
								</div>
								<span className={styles.barTrack}>
									<span
										className={styles.barFill}
										style={{ width: `${Math.min(100, disk.utilization * 100)}%` }}
									/>
								</span>
								<span className={styles.storageMeta}>
									{t("iopsLabel")} {formatIops(disk.readIops)} / {formatIops(disk.writeIops)}
								</span>
							</div>
						))
					)}
				</div>
				<div className={styles.storageCol} data-activity-filesystems="">
					<h4 className={styles.subTitle}>{t("filesystemsTitle")}</h4>
					{filesystems.length === 0 ? (
						<p className={styles.note}>{t("noFilesystems")}</p>
					) : (
						filesystems.map((filesystem) => (
							<div
								className={styles.storageRow}
								data-filesystem={filesystem.mount}
								data-level={filesystem.usage >= 0.97 ? "full" : filesystem.usage >= 0.9 ? "warn" : undefined}
								key={filesystem.mount}
							>
								<div className={styles.storageHead}>
									<span className={styles.storageName}>{filesystem.mount}</span>
									<span className={styles.storageMeta}>
										{filesystem.device} · {filesystem.type}
									</span>
									<span className={styles.storageRight}>{formatPercent(filesystem.usage)}</span>
								</div>
								<span className={styles.barTrack}>
									<span
										className={styles.barFill}
										style={{ width: `${Math.min(100, filesystem.usage * 100)}%` }}
									/>
								</span>
								<span className={styles.storageMeta}>
									{t("usedOf", formatBytes(filesystem.used), formatBytes(filesystem.total))} ·{" "}
									{formatBytes(filesystem.available)} {t("freeLabel")}
								</span>
							</div>
						))
					)}
				</div>
			</div>
		</section>
	);
}

/** The temperature sensors, hottest first. */
function TemperatureCard({ temperatures }: { readonly temperatures: readonly Temperature[] }) {
	const { t } = useMessages(messages);
	return (
		<section className={styles.card}>
			<header className={styles.cardHead}>
				<h3 className={styles.cardTitle}>{t("temperatureTitle")}</h3>
			</header>
			{temperatures.length === 0 ? (
				<p className={styles.note}>{t("noTemperatures")}</p>
			) : (
				<div className={styles.temps}>
					{temperatures.slice(0, 8).map((sensor, index) => (
						<span
							className={styles.tempChip}
							data-hot={sensor.celsius >= 90 ? "hot" : sensor.celsius >= 80 ? "warm" : undefined}
							key={`${sensor.name}-${sensor.label}-${index}`}
							title={`${sensor.name}${sensor.label === "" ? "" : ` · ${sensor.label}`}`}
						>
							<span className={styles.tempName}>{sensor.label === "" ? sensor.name : sensor.label}</span>
							<span className={styles.tempValue}>{Math.round(sensor.celsius)}°C</span>
						</span>
					))}
				</div>
			)}
		</section>
	);
}

/** A GPU: busy percent when reported and its video memory bar. */
function GpuCard({ gpu }: { readonly gpu: readonly GpuSample[] }) {
	const { t } = useMessages(messages);
	return (
		<section className={styles.card}>
			<header className={styles.cardHead}>
				<h3 className={styles.cardTitle}>{t("gpuTitle")}</h3>
			</header>
			{gpu.length === 0 ? (
				<p className={styles.note}>{t("noGpu")}</p>
			) : (
				gpu.map((card) => {
					const fraction =
						card.vramUsed !== null && card.vramTotal !== null && card.vramTotal > 0
							? card.vramUsed / card.vramTotal
							: null;
					return (
						<div className={styles.gpu} key={`${card.name}-${card.pci ?? "gpu"}`}>
							<div className={styles.gpuHead}>
								<span className={styles.gpuName}>{card.name}</span>
								{card.busy === null ? null : (
									<span className={styles.gpuBusy}>
										{t("busyLabel")} {formatPercent(card.busy)}
									</span>
								)}
							</div>
							{fraction === null || card.vramUsed === null || card.vramTotal === null ? null : (
								<>
									<span className={styles.barTrack}>
										<span className={styles.barFill} style={{ width: `${Math.min(100, fraction * 100)}%` }} />
									</span>
									<span className={styles.gpuVram}>
										{t("vramLabel")} {formatBytes(card.vramUsed)} / {formatBytes(card.vramTotal)}
									</span>
								</>
							)}
						</div>
					);
				})
			)}
		</section>
	);
}

/** The batteries: charge bar, status and draw. */
function BatteryCard({ batteries }: { readonly batteries: readonly BatterySample[] }) {
	const { t } = useMessages(messages);
	return (
		<section className={styles.card}>
			<header className={styles.cardHead}>
				<h3 className={styles.cardTitle}>{t("batteryTitle")}</h3>
			</header>
			{batteries.length === 0 ? (
				<p className={styles.note}>{t("noBattery")}</p>
			) : (
				batteries.map((battery) => (
					<div className={styles.gpu} key={battery.name}>
						<div className={styles.gpuHead}>
							<span className={styles.gpuName}>{battery.name}</span>
							{battery.percent === null ? null : (
								<span className={styles.gpuBusy}>{formatPercent(battery.percent / 100)}</span>
							)}
						</div>
						{battery.percent === null ? null : (
							<span className={styles.barTrack}>
								<span className={styles.barFill} style={{ width: `${Math.min(100, battery.percent)}%` }} />
							</span>
						)}
						<span className={styles.gpuVram}>
							{battery.status}
							{battery.powerW === null ? "" : ` · ${battery.powerW.toFixed(1)} W`}
						</span>
					</div>
				))
			)}
		</section>
	);
}

/** The busiest processes, by CPU or by memory. */
function ProcessesCard({ rows, sample }: { readonly rows: ActivitySnapshot["top"]; readonly sample: ActivitySample }) {
	const { t } = useMessages(messages);
	const [tab, setTab] = useState<"cpu" | "memory">("cpu");
	const shown: readonly ProcessSample[] = tab === "cpu" ? rows.cpu : rows.memory;
	return (
		<section className={styles.card} data-activity-processes="">
			<header className={styles.cardHead}>
				<h3 className={styles.cardTitle}>{t("processesTitle")}</h3>
				<span className={styles.cardCaption}>{t("processCount", String(sample.processCount))}</span>
				<div className={styles.tabs} role="tablist">
					<button
						aria-selected={tab === "cpu"}
						className={styles.tab}
						data-activity-tab="cpu"
						onClick={() => setTab("cpu")}
						role="tab"
						type="button"
					>
						{t("tabCpu")}
					</button>
					<button
						aria-selected={tab === "memory"}
						className={styles.tab}
						data-activity-tab="memory"
						onClick={() => setTab("memory")}
						role="tab"
						type="button"
					>
						{t("tabMemory")}
					</button>
				</div>
			</header>
			{shown.length === 0 ? (
				<p className={styles.note}>{t("noProcesses")}</p>
			) : (
				<div className={styles.processes}>
					<div className={styles.processHead}>
						<span>{t("columnPid")}</span>
						<span>{t("columnProcess")}</span>
						<span className={styles.num}>{t("columnCpu")}</span>
						<span className={styles.num}>{t("columnMemory")}</span>
					</div>
					{shown.map((row) => (
						<div className={styles.processRow} data-process-pid={row.pid} key={row.pid}>
							<span className={styles.procPid}>{row.pid}</span>
							<span className={styles.procMain} title={row.command ?? row.name}>
								<span className={styles.procName}>{row.name}</span>
								{row.command === null ? null : <span className={styles.procCommand}>{row.command}</span>}
							</span>
							<span className={styles.num}>{formatProcessCpu(row.cpu)}</span>
							<span className={styles.num}>{formatBytes(row.memory)}</span>
						</div>
					))}
				</div>
			)}
		</section>
	);
}
