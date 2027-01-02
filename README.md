# Activity Monitor

Shows live hardware activity of the machine Pi runs on — CPU (usage, user/system split, per-core bars, load average,
frequency), memory and swap, disk rates, IOPS, per-disk busy and filesystem usage, network rates, temperatures, GPU,
battery, and the busiest processes — in a chip at the top left of the chat and an Activity Monitor app with a Home tile.

Pressing the chip opens the whole panel in a modal over the chat. The app shows the same panel as a page, under the
machine's host name, kernel, uptime and process count, and its processes card switches between the top processes by
CPU and by memory. The Disk card shows read/write rates, IOPS and the busiest disk's busy share with the recent graph;
the Storage card lists every whole physical disk (rates, IOPS, busy bar) and every real filesystem's space
(`/`, `/boot`, …) with a usage bar that warns at 90% and turns red at 97%.

## For agents

Every session's agent gets this machine's hardware activity too, through the activity tools kind
(`pi-roam-activity-monitor.tools`, seeded in Pi as "Activity"; its switch is under Settings → Activity tools):

- `pi_roam_activity_monitor__tools__read` (in `tools`, code mode) answers a structured snapshot of the machine now:
  CPU usage and its user/system/io-wait split, load averages, frequency, memory and swap in bytes, temperatures in °C,
  GPU (VRAM, busy percent where the driver reports it), battery, disk rates and IOPS with the busiest disk's busy share
  and each whole physical disk (`disks[]`: bytes/s, IOPS, utilization), each real filesystem (`filesystems[]`: mount,
  device, type, total/used/available bytes, usage), network rates, process count, and the top 8 processes by CPU and by
  memory (pid, name, command, CPU percent with 100 = one core, memory bytes, threads).
- While the tool is callable the agent's prompt carries a short `<hardware>` section with a fixed text: the rule for
  sizing work to the machine — read the tool before heavy work (builds, test suites, model downloads or servers,
  many parallel tools, subagents or terminals), keep memory available, run one heavy job at a time while load is
  above the core count, and pause heavy jobs at 85°C or more. The machine's live numbers are not repeated in the
  prompt: a system prompt that changes anywhere invalidates the provider's prompt cache for the rest of the prompt
  and the whole conversation after it (every request re-billed as uncached input). The agent reads the live state
  through the tool when it needs it.

The worker reads the machine it runs on, in the same process as the session's agent; the page reads the server's
machine through the `ActivityMonitor` remote.

## What it reads

On Linux the server facet samples `/proc/stat`, `/proc/meminfo`, `/proc/loadavg`, `/proc/uptime`, `/proc/diskstats`
(bytes, operations and busy milliseconds per whole physical disk), `/proc/mounts` with `statfs` (real filesystems' space),
`/proc/net/dev`, and `/proc/<pid>/stat` (for the top processes' CPU and memory and their command lines), plus
`/sys/class/hwmon` for temperatures, `/sys/class/drm/card*/device` for GPUs (VRAM and busy percent where the driver
reports them), `/sys/class/power_supply` for batteries, and `cpu0/cpufreq` for the frequency. Elsewhere it falls back
to Node's `os` module: CPU usage and load, memory and uptime, without disks, filesystems, temperatures, GPUs,
batteries or processes.

A read is cached for 800 ms so several pages polling together cost one sample; history keeps the last 60 samples (at
most one every 900 ms). Only signed-in people may read the page's remote.

## Install

```sh
pi-roam plugin install git:github.com/ekajaya740/pi-roam-activity-monitor@v0.3.0
```

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```

`npm run test:page` runs the view in a page of a real browser: it needs Chrome or Chromium (`CHROMIUM_BIN` names one it
doesn't find by itself). `test/agent.test.ts` runs the agent's tool and prompt section through `testHarness` on a test
server built against a copy of Pi Roam's shipped plugins (its `builtIn` root), because a plugin outside the checkout
resolves the built-in contracts from the running Pi's files.
