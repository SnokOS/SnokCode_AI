import test from 'node:test';
import assert from 'node:assert/strict';
const hw = await import('../lib/hardware.mjs');
const GB = 1024 ** 3;
const fakeOs = { cpus: () => Array(8).fill({ model: 'Fake  CPU  3.0GHz' }), totalmem: () => 16 * GB, freemem: () => 9 * GB };

test('nvidia-smi, Windows, macOS and Linux GPU output is parsed', () => {
  assert.deepEqual(hw.parseNvidiaSmi('NVIDIA GeForce RTX 4060, 8188, 7090\nNVIDIA RTX A2000, 6144, 100\n'), [
    { name: 'NVIDIA GeForce RTX 4060', vendor: 'nvidia', vramTotal: 8188 * 1048576, vramFree: 7090 * 1048576, accel: 'cuda' }, { name: 'NVIDIA RTX A2000', vendor: 'nvidia', vramTotal: 6144 * 1048576, vramFree: 100 * 1048576, accel: 'cuda' }]);
  assert.deepEqual(hw.parseNvidiaSmi('garbage\n'), []); assert.deepEqual(hw.parseNvidiaSmi(null), []);
  const win = hw.parseWindowsGpus(JSON.stringify([{ Name: 'AMD Radeon RX 6600', AdapterRAM: 4293918720 }, { Name: 'Intel(R) UHD Graphics', AdapterRAM: 1073741824 }, { Name: 'Big GPU', AdapterRAM: 4294967295 }]));
  assert.deepEqual(win.map(g => [g.vendor, g.vramTotal]), [['amd', 4293918720], ['intel', 1073741824], ['other', null]]);
  assert.equal(hw.parseWindowsGpus(JSON.stringify({ Name: 'Single' })).length, 1); assert.deepEqual(hw.parseWindowsGpus('nope'), []);
  const mac = hw.parseMacGpus(JSON.stringify({ SPDisplaysDataType: [{ sppci_model: 'Apple M2 Pro', spdisplays_vendor: 'sppci_vendor_Apple' }] }), 32 * GB);
  assert.deepEqual([mac[0].vendor, mac[0].unified, mac[0].vramTotal, mac[0].accel], ['apple', true, 32 * GB, 'metal']);
  assert.equal(hw.parseMacGpus(JSON.stringify({ SPDisplaysDataType: [{ sppci_model: 'AMD Radeon Pro 5500M', spdisplays_vram: '8 GB' }] }), 16 * GB)[0].vramTotal, 8 * GB);
});
test('detection combines CPU, memory and the probes that exist on this system', async () => {
  const run = async (file) => file === 'nvidia-smi' ? 'NVIDIA GeForce RTX 3060, 12288, 11000\n' : null;
  const result = await hw.detectHardware({ run, platform: 'linux', osModule: fakeOs, drm: () => [] });
  assert.equal(result.cpu.model, 'Fake CPU 3.0GHz'); assert.equal(result.cpu.cores, 8); assert.equal(result.memory.total, 16 * GB); assert.equal(result.acceleration, 'CUDA'); assert.match(result.summary, /RTX 3060 12 GB/);
  const win = await hw.detectHardware({ run: async f => f === 'nvidia-smi' ? 'NVIDIA GeForce RTX 3060, 12288, 11000\n' : JSON.stringify([{ Name: 'NVIDIA GeForce RTX 3060', AdapterRAM: 4294967295 }, { Name: 'Intel(R) UHD Graphics', AdapterRAM: 1073741824 }]), platform: 'win32', osModule: fakeOs });
  assert.deepEqual(win.gpus.map(g => g.vendor), ['nvidia', 'intel'], 'the NVIDIA card is not listed twice');
  const none = await hw.detectHardware({ run: async () => null, platform: 'linux', osModule: fakeOs, drm: () => [] }); assert.deepEqual(none.gpus, []); assert.equal(none.acceleration, 'CPU'); assert.match(none.summary, /no dedicated GPU/);
  const amd = await hw.detectHardware({ run: async () => null, platform: 'linux', osModule: fakeOs, drm: () => [{ name: 'AMD Radeon', vendor: 'amd', vramTotal: 8 * GB, vramFree: 7 * GB, accel: 'rocm' }] }); assert.equal(amd.acceleration, 'ROCm');
});
const machine = (gpus, ram = 16) => ({ gpus, memory: { total: ram * GB, free: ram * 0.6 * GB }, cpu: { model: 'x', cores: 8 } });
const rtx8 = { name: 'RTX', vendor: 'nvidia', vramTotal: 8 * GB, vramFree: 7.5 * GB, accel: 'cuda' };
test('green when the model fits the GPU, the GPU plus RAM, or RAM alone; red when nothing fits', () => {
  const a = (gb, m) => hw.assessModel(gb * GB, m);
  assert.deepEqual([a(4, machine([rtx8])).state, a(4, machine([rtx8])).where], ['ok', 'gpu']);
  assert.deepEqual([a(12, machine([rtx8])).state, a(12, machine([rtx8])).where], ['ok', 'split']);
  assert.deepEqual([a(8, machine([])).state, a(8, machine([])).where], ['ok', 'cpu']);
  const big = a(70, machine([rtx8])); assert.equal(big.state, 'no'); assert.match(big.note, /Choose a smaller/);
  assert.equal(a(20, machine([], 8)).state, 'no', 'a 20 GB file never runs on an 8 GB computer');
  assert.equal(a(1.1, machine([], 4)).state, 'ok', 'the 1.1 GB text model runs on a 4 GB computer');
  assert.equal(hw.assessModel(0, machine([])).state, 'unknown'); assert.equal(hw.assessModel(NaN, machine([])).state, 'unknown'); assert.equal(hw.assessModel(1e9, null).state, 'unknown');
});
test('Apple silicon counts about 70% of its unified memory as GPU memory; GPUs without compute support do not count', () => {
  const mac = machine([{ name: 'Apple M2', vendor: 'apple', unified: true, vramTotal: 16 * GB, accel: 'metal' }]);
  assert.equal(hw.assessModel(8 * GB, mac).where, 'gpu'); assert.notEqual(hw.assessModel(12 * GB, mac).where, 'gpu');
  const intel = machine([{ name: 'Intel UHD', vendor: 'intel', vramTotal: 1 * GB, accel: 'none' }]); assert.equal(hw.assessModel(4 * GB, intel).where, 'cpu');
  assert.equal(hw.memoryNeeded(GB), Math.round(1.1 * GB + 0.6 * GB));
});
