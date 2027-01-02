## [0.3.1]

### Fixed

- The `<hardware>` prompt section is now a fixed text that names the read tool, with no live numbers in it. The line
  with the machine's CPU, load, memory, swap and temperature changed on nearly every request, and a system prompt that
  changes anywhere invalidates the provider's prompt cache for the rest of the prompt and the whole conversation after
  it: every request was re-billed as uncached input (cache hit fell from ~98% to ~8%). The agent reads the live state
  through `pi_roam_activity_monitor__tools__read` when it needs it.

### Removed

- `statusLine` and the bucketing of the machine's numbers for the prompt.

## [0.3.0]

### Added

- Disk details: per whole physical disk read/write rates, read/write IOPS and busy share of the window (from
  `/proc/diskstats`), and every real mounted filesystem's space — total, used, available and use% (from `/proc/mounts` with
  `statfs`, one row per source, root first).
- The Disk card shows the busiest disk's busy share and the read/write IOPS beside the read/write rates and graph; a new
  Storage card lists each disk's rates, IOPS and busy bar, and each filesystem's usage bar with used/total and free space
  (warn colour at 90%, full at 97%).
- The agent's activity snapshot gains `diskReadIops`, `diskWriteIops`, `diskUtilization`, `disks[]` (per disk: bytes/s,
  IOPS, utilization) and `filesystems[]` (mount, device, type, total/used/available bytes, usage).

## [0.2.0]

### Added

- Agent tools kind `pi-roam-activity-monitor.tools` seeded in Pi as "Activity" (Settings: Activity tools), with the
  `read` switch: `pi_roam_activity_monitor__tools__read` gives a session's agent this machine's hardware activity as a
  structured snapshot (CPU, load, memory and swap, temperatures, GPU, battery, disk and network rates, top processes by
  CPU and by memory).
- The agent's prompt carries a `<hardware>` section while the tool is callable: the machine's coarse live state (cores,
  CPU to 10%, load, memory and swap to 0.1 GB, hottest sensor to 5°C) and the rule for sizing heavy work to it, kept
  cache-stable by bucketing.

## [0.1.0]

### Added

- First version: the chat chip with its modal, the Activity Monitor app with its Home tile, and the server's monitor of
  the machine Pi runs on (CPU, memory, disk and network rates, temperatures, GPU, battery, top processes) with its
  rolling history.
