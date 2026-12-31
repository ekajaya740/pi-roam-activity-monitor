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
