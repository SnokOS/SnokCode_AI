"""Real system statistics for Snok-Designer_v1 (web backend + Qt). Needs: pip install psutil
Optional GPU: pip install nvidia-ml-py  (NVIDIA)  - falls back to nvidia-smi, else gpu=None."""
import os, platform, shutil, subprocess, time
import psutil

_net = {"t": None, "rx": 0, "tx": 0}
_nvml = None


def _gpu():
    global _nvml
    try:
        if _nvml is None:
            import pynvml
            pynvml.nvmlInit(); _nvml = pynvml
        h = _nvml.nvmlDeviceGetHandleByIndex(0)
        u = _nvml.nvmlDeviceGetUtilizationRates(h); m = _nvml.nvmlDeviceGetMemoryInfo(h)
        n = _nvml.nvmlDeviceGetName(h)
        return {"percent": float(u.gpu), "name": n.decode() if isinstance(n, bytes) else n,
                "vram_used": m.used, "vram_total": m.total}
    except Exception:
        pass
    if shutil.which("nvidia-smi"):
        try:
            out = subprocess.check_output(
                ["nvidia-smi", "--query-gpu=utilization.gpu,name,memory.used,memory.total",
                 "--format=csv,noheader,nounits"], text=True, timeout=2).splitlines()[0]
            p, name, mu, mt = [x.strip() for x in out.split(",")]
            return {"percent": float(p), "name": name, "vram_used": float(mu) * 2**20, "vram_total": float(mt) * 2**20}
        except Exception:
            pass
    return None  # AMD/Intel: add a vendor tool here (e.g. rocm-smi, Windows perf counters)


def _link_bytes_per_s():
    best = 0
    for s in psutil.net_if_stats().values():
        if s.isup and s.speed > best:
            best = s.speed
    return (best or 1000), (best or 1000) * 1_000_000 / 8


def network():
    c = psutil.net_io_counters(); now = time.time()
    mbps, cap = _link_bytes_per_s()
    if _net["t"] is None:
        down = up = 0.0
    else:
        dt = max(now - _net["t"], 1e-6)
        down = (c.bytes_recv - _net["rx"]) / dt; up = (c.bytes_sent - _net["tx"]) / dt
    _net.update(t=now, rx=c.bytes_recv, tx=c.bytes_sent)
    return {"down_bps": down, "up_bps": up, "down_pct": min(100.0, down / cap * 100),
            "up_pct": min(100.0, up / cap * 100), "link_mbps": mbps}


def _disk_kind(part):
    dev = part.device; opts = (part.opts or "").lower()
    if os.name == "nt":
        if "cdrom" in opts: return None
        return "usb" if "removable" in opts else "hdd"   # Windows can't tell SD vs USB here: use WMI MediaType if needed
    name = os.path.basename(dev)
    if name.startswith("mmcblk"): return "sd"
    base = name.rstrip("0123456789")
    if base.endswith("p") and base[:-1].startswith(("nvme", "mmcblk")): base = base[:-1]
    try:
        if open(f"/sys/block/{base}/removable").read().strip() == "1": return "usb"
        return "hdd" if open(f"/sys/block/{base}/queue/rotational").read().strip() == "1" else "ssd"
    except Exception:
        return "hdd"


def disks():
    out, seen = [], set()
    for p in psutil.disk_partitions(all=False):
        if not p.fstype or p.device in seen or p.mountpoint.startswith(("/snap", "/boot/efi")): continue
        kind = _disk_kind(p)
        if kind is None: continue
        try: u = psutil.disk_usage(p.mountpoint)
        except Exception: continue
        seen.add(p.device)
        out.append({"device": p.device, "mount": p.mountpoint, "kind": kind,
                    "used": u.used, "total": u.total, "percent": u.percent})
    out.sort(key=lambda d: (d["mount"] not in ("C:\\", "/"), d["mount"]))
    return out


def _cpu_name():
    try:
        if os.name == "nt":
            import winreg
            k = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0")
            return winreg.QueryValueEx(k, "ProcessorNameString")[0].strip()
        for l in open("/proc/cpuinfo"):
            if l.startswith("model name"): return l.split(":", 1)[1].strip()
    except Exception:
        pass
    return platform.processor() or platform.machine()


def info(gpu):
    sysname = platform.system(); os_id = sysname.lower(); pretty = f"{sysname} {platform.release()}"
    if sysname == "Linux":
        try:
            d = dict(l.strip().split("=", 1) for l in open("/etc/os-release") if "=" in l)
            os_id = d.get("ID", "linux").strip('"'); pretty = d.get("PRETTY_NAME", pretty).strip('"')
        except Exception: pass
    elif sysname == "Darwin": os_id, pretty = "macos", f"macOS {platform.mac_ver()[0]}"
    elif sysname == "Windows": os_id, pretty = "windows", f"Windows {platform.release()} ({platform.version()})"
    return {"os": pretty, "os_id": os_id, "hostname": platform.node(), "arch": platform.machine(),
            "cpu": _cpu_name(), "ram_total": psutil.virtual_memory().total,
            "gpu": gpu["name"] if gpu else "N/A", "uptime_s": int(time.time() - psutil.boot_time())}


def collect(with_disks=True):
    f = psutil.cpu_freq(); vm = psutil.virtual_memory(); g = _gpu()
    return {"cpu": {"percent": psutil.cpu_percent(None), "cores": psutil.cpu_count(False) or 0,
                    "threads": psutil.cpu_count(True) or 0, "freq_mhz": int(f.current) if f else 0},
            "ram": {"percent": vm.percent, "used": vm.used, "total": vm.total},
            "gpu": g, "net": network(), "disks": disks() if with_disks else [], "info": info(g)}


if __name__ == "__main__":
    import json; psutil.cpu_percent(None); network(); time.sleep(1); print(json.dumps(collect(), indent=1))
