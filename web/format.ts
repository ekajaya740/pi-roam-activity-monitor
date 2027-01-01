// Formatting for the activity panel: percentages, sizes and rates in bytes, uptime, a process's CPU share.

/** A fraction (0..1) as a percentage string, e.g. "23%". */
export function formatPercent(fraction: number, digits = 0): string {
	const value = Number.isFinite(fraction) ? Math.max(0, fraction) : 0;
	return `${(value * 100).toFixed(digits)}%`;
}

/** A process's CPU percent (100 = one core): a whole number past 10, one decimal below it. */
export function formatProcessCpu(percent: number): string {
	const value = Number.isFinite(percent) ? Math.max(0, percent) : 0;
	return `${value >= 10 ? Math.round(value) : value.toFixed(1)}%`;
}

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/** Bytes as a short binary size, e.g. "3.2 GB", "512 MB", "64 KB". */
export function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
		value /= 1024;
		unit += 1;
	}
	const digits = unit === 0 || value >= 100 ? 0 : value >= 10 ? 1 : 2;
	return `${value.toFixed(digits)} ${BYTE_UNITS[unit]}`;
}

/** Bytes per second as a short rate, e.g. "1.2 MB/s". */
export function formatRate(bytesPerSecond: number): string {
	return `${formatBytes(bytesPerSecond)}/s`;
}

/** IOPS: a whole number past 10, one decimal below it. */
export function formatIops(value: number): string {
	const n = Number.isFinite(value) ? Math.max(0, value) : 0;
	return n >= 10 ? String(Math.round(n)) : n.toFixed(1);
}

/** A frequency in MHz as MHz below 1 GHz and GHz above it, e.g. "998 MHz", "2.40 GHz". */
export function formatFrequency(mhz: number | null): string {
	if (mhz === null || !Number.isFinite(mhz) || mhz <= 0) return "–";
	return mhz >= 1000 ? `${(mhz / 1000).toFixed(2)} GHz` : `${Math.round(mhz)} MHz`;
}

/** Seconds of uptime as days, hours and minutes: "3d 4h", "4h 12m", "12m", "45s". */
export function formatUptime(seconds: number): string {
	if (!Number.isFinite(seconds) || seconds <= 0) return "–";
	const total = Math.floor(seconds);
	const days = Math.floor(total / 86400);
	const hours = Math.floor((total % 86400) / 3600);
	const minutes = Math.floor((total % 3600) / 60);
	if (days > 0) return `${days}d ${hours}h`;
	if (hours > 0) return `${hours}h ${minutes}m`;
	if (minutes > 0) return `${minutes}m`;
	return `${total}s`;
}
