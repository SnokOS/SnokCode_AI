// Hardware detection and "can this model run here?" estimates (no dependencies; every probe is optional and time-limited).
import os from 'node:os';
import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

const GB = 1024 ** 3;
const runCommand = (file, args, timeout = 4000) => new Promise(resolve => {
  try { execFile(file, args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout) => resolve(error ? null : String(stdout))); }
  catch { resolve(null); }
});
const vendorOf = name => /nvidia|geforce|quadro|rtx|gtx|tesla/i.test(name) ? 'nvidia' : /amd|radeon|ati\b/i.test(name) ? 'amd' : /intel|iris|uhd|arc\b/i.test(name) ? 'intel' : /apple|\bm[1-9]\b/i.test(name) ? 'apple' : 'other';

export function parseNvidiaSmi(text) {
  return String(text || '').split(/\r?\n/).map(line => line.split(',').map(s => s.trim())).filter(p => p.length >= 3 && p[0] && Number.isFinite(Number(p[1])))
    .map(([name, total, free]) => ({ name, vendor: 'nvidia', vramTotal: Number(total) * 1024 * 1024, vramFree: Number.isFinite(Number(free)) ? Number(free) * 1024 * 1024 : null, accel: 'cuda' }));
}
export function parseWindowsGpus(text) {
  let data; try { data = JSON.parse(text); } catch { return []; }
  return (Array.isArray(data) ? data : [data]).filter(g => g?.Name).map(g => {
    const ram = Number(g.AdapterRAM);
    return { name: String(g.Name), vendor: vendorOf(g.Name), vramTotal: Number.isFinite(ram) && ram > 0 && ram < 0xFFFFFFFF ? ram : null, vramFree: null, accel: 'none' }; // AdapterRAM is capped at 4 GB by Windows, so only trust smaller values
  });
}
export function parseMacGpus(text, totalMem) {
  let data; try { data = JSON.parse(text); } catch { return []; }
  return (data?.SPDisplaysDataType || []).map(g => {
    const name = String(g.sppci_model || g._name || 'GPU'), apple = /apple/i.test(name) || /apple/i.test(String(g.spdisplays_vendor || ''));
    const vram = String(g.spdisplays_vram || g.spdisplays_vram_shared || '').match(/([\d.]+)\s*(GB|MB)/i);
    return { name, vendor: apple ? 'apple' : vendorOf(name), unified: apple, vramTotal: apple ? totalMem : vram ? Number(vram[1]) * (vram[2].toUpperCase() === 'GB' ? GB : 1024 * 1024) : null, vramFree: null, accel: apple ? 'metal' : 'none' };
  });
}
function linuxDrmGpus() {
  const gpus = [];
  try {
    for (const card of readdirSync('/sys/class/drm').filter(n => /^card\d+$/.test(n))) {
      const base = `/sys/class/drm/${card}/device`; let vendor = '', total = 0, used = 0;
      try { vendor = readFileSync(`${base}/vendor`, 'utf8').trim(); total = Number(readFileSync(`${base}/mem_info_vram_total`, 'utf8')); used = Number(readFileSync(`${base}/mem_info_vram_used`, 'utf8')); } catch { continue; }
      if (vendor === '0x1002' && total > 0) gpus.push({ name: 'AMD Radeon', vendor: 'amd', vramTotal: total, vramFree: Math.max(0, total - used), accel: 'rocm' });
    }
  } catch {}
  return gpus;
}

let cache = null;
export async function detectHardware({ run = runCommand, platform = process.platform, arch = process.arch, osModule = os, drm = linuxDrmGpus, force = false, now = Date.now() } = {}) {
  if (!force && cache && now - cache.at < 30000 && run === runCommand) return { ...cache.value, memory: memoryNow(osModule) };
  const cpus = osModule.cpus() || [], memory = memoryNow(osModule), gpus = [];
  const nvidia = parseNvidiaSmi(await run('nvidia-smi', ['--query-gpu=name,memory.total,memory.free', '--format=csv,noheader,nounits']));
  gpus.push(...nvidia);
  if (platform === 'darwin') gpus.push(...parseMacGpus(await run('system_profiler', ['SPDisplaysDataType', '-json'], 8000), memory.total));
  else if (platform === 'win32') {
    const names = parseWindowsGpus(await run('powershell.exe', ['-NoProfile', '-Command', 'Get-CimInstance Win32_VideoController | Select-Object Name,AdapterRAM | ConvertTo-Json -Compress'], 8000));
    for (const g of names) if (!(g.vendor === 'nvidia' && nvidia.length)) gpus.push(g);
  } else if (platform === 'linux') gpus.push(...drm());
  const value = { platform, arch, cpu: { model: (cpus[0]?.model || 'Unknown CPU').replace(/\s+/g, ' ').trim(), cores: cpus.length || 1 }, memory, gpus };
  value.acceleration = gpus.find(g => g.accel === 'cuda') ? 'CUDA' : gpus.find(g => g.accel === 'metal') ? 'Metal' : gpus.find(g => g.accel === 'rocm') ? 'ROCm' : 'CPU';
  value.summary = summarize(value);
  if (run === runCommand) cache = { at: now, value };
  return { ...value, memory: memoryNow(osModule) };
}
const memoryNow = osModule => ({ total: osModule.totalmem(), free: osModule.freemem() });
export const resetHardwareCache = () => { cache = null; };
const fmt = bytes => `${(bytes / GB).toFixed(bytes >= 10 * GB ? 0 : 1)} GB`;
export function summarize(hw) {
  const gpu = hw.gpus.find(g => g.vramTotal) || hw.gpus[0];
  return `${hw.cpu.model} · ${hw.cpu.cores} threads · ${fmt(hw.memory.total)} RAM${gpu ? ` · ${gpu.name}${gpu.vramTotal ? ` ${gpu.unified ? '(unified memory)' : fmt(gpu.vramTotal)}` : ''}` : ' · no dedicated GPU'}`;
}

// Memory a model needs while running: its weights plus the context cache and runtime overhead.
export const memoryNeeded = sizeBytes => Math.round(sizeBytes * 1.1 + 0.6 * GB);
// Green ("ok") when the machine can run it, red ("no") when it cannot. GPU first (fast), then split across GPU+RAM, then CPU only (slow).
export function assessModel(sizeBytes, hw) {
  const size = Number(sizeBytes); if (!Number.isFinite(size) || size <= 0 || !hw) return { state: 'unknown' };
  const need = memoryNeeded(size);
  const gpuBudget = hw.gpus.filter(g => g.accel !== 'none' || g.unified).reduce((sum, g) => sum + (g.unified ? g.vramTotal * 0.7 : (g.vramFree ?? g.vramTotal * 0.92) || 0), 0);
  const ramBudget = Math.max(0, hw.memory.total * 0.85 - 1.5 * GB);
  const result = (state, where, note) => ({ state, where, needBytes: need, budgetBytes: where === 'gpu' ? gpuBudget : ramBudget, note });
  if (gpuBudget && need <= gpuBudget) return result('ok', 'gpu', `Fits in GPU memory (${fmt(need)} needed). Runs fast.`);
  if (gpuBudget && need <= gpuBudget + ramBudget) return result('ok', 'split', `Needs ${fmt(need)}: runs partly on the GPU and partly in RAM, slower than GPU only.`);
  if (need <= ramBudget) return result('ok', 'cpu', `Needs ${fmt(need)} of ${fmt(hw.memory.total)} RAM. Runs on the CPU, slowly${need > hw.memory.free ? '; close other applications first' : ''}.`);
  return result('no', 'none', `Needs about ${fmt(need)} but this computer can offer ${fmt(gpuBudget + ramBudget)}. Choose a smaller or more compressed (lower Q) version.`);
}
