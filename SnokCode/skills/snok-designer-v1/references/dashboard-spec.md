# Dashboard spec

Order (top → bottom):
1. **Row of 4 ring cards**: CPU, RAM, GPU, Network. Rings are **slightly smaller** than a default gauge (≈128px) yet every number/label stays fully visible (no clipping; test with 100%).
2. **System information** card (table) with the **OS logo on the right**, at the bottom of the Dashboard area.
3. **Storage** section *under* System information: every disk/partition.

## Rings
- CPU / RAM / GPU: single ring, **blue** (`--primary`), stroke 9, round caps, track `--track`. Centre: big % (Nova Square), small label below. Sub-line: `3.2 / 16 GB` (RAM), freq (CPU), VRAM used/total (GPU).
- GPU unavailable → ring at 0 with "N/A" (never invent values).
- **Network** = two concentric rings, inner one smaller:
  - Outer ring (bigger) = **Download**, **green**.
  - Inner ring (smaller) = **Upload**, **red**.
  - Centre text stacked inside the circle (never overflowing): `↓ 12%` (green) on top, `↑ 3%` (red) below.
  - % = current throughput ÷ active link speed (psutil `net_if_stats().speed`; fallback 1 Gbps). Also show real rates under the card (`↓ 4.2 MB/s  ↑ 0.3 MB/s`).
- Refresh every 1 s, value transitions 600 ms.

## System information table
Rows: OS (name + version), Hostname, Architecture, CPU (model, cores/threads), RAM total, GPU (name), Uptime. Two-column table inside an 18px-radius card, labels in `--muted`. **OS logo** (Windows / Linux distro / macOS) on the right, vertically centred, ~72px, tinted.

## Disks (under System information)
- Show **all** mounted drives from the real system (`psutil.disk_partitions` + `disk_usage`).
- Each row: type icon (internal HDD/SSD → drive icon; removable USB flash → **USB key icon**; SD / memory card → **card icon**), name/mount, `used / total`, and an advanced progress bar:
  - Fill colour: **blue < 50 %**, **yellow ≥ 50 %**, **red ≥ 80 %**.
  - Bar height 22px, pill shape, track `--track`.
  - **Percentage centred in the middle of the bar**, bold `NN%`, readable over both fill and track.
- Refresh every 5 s. Sort: system drive first, then by mount name.

## Backend contract (`/api/stats`)
```json
{"cpu":{"percent":12.5,"cores":8,"threads":16,"freq_mhz":3600},
 "ram":{"percent":41.2,"used":6.6e9,"total":16e9},
 "gpu":{"percent":9,"name":"NVIDIA …","vram_used":1.2e9,"vram_total":8e9},
 "net":{"down_bps":123456,"up_bps":2345,"down_pct":1.0,"up_pct":0.02,"link_mbps":1000},
 "disks":[{"device":"C:","mount":"C:\\","kind":"ssd","used":1e11,"total":5e11,"percent":20.0}],
 "info":{"os":"…","os_id":"windows|linux|macos|ubuntu","hostname":"…","arch":"…","cpu":"…","ram_total":16e9,"gpu":"…","uptime_s":12345}}
```
`gpu` is `null` when unavailable.
