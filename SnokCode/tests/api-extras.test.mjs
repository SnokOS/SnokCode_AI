import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const temp = mkdtempSync(join(tmpdir(), 'snokcode-api-tests-'));
process.env.PORTABLE_AI_DATA_DIR = join(temp, 'data');
const { SessionStore } = await import('../lib/sessions.mjs');
const { startDashboard } = await import('../dashboard/server.mjs');
const free = await import('../lib/autofree.mjs');
const { saveProfile, readConfig } = await import('../lib/config.mjs');
test.after(() => rmSync(temp, { recursive: true, force: true }));
const GB = 1024 ** 3;
const hardware = async () => ({ platform: 'linux', arch: 'x64', cpu: { model: 'CPU', cores: 8 }, memory: { total: 16 * GB, free: 10 * GB }, gpus: [], acceleration: 'CPU', summary: 'CPU · 16 GB' });

async function boot(t, extra = {}) {
  const app = await startDashboard({ port: 0, store: new SessionStore(join(temp, `s${Math.random()}`)), hardware, ...extra }); t.after(() => app.close());
  const h = { 'X-Portable-Token': app.token, 'Content-Type': 'application/json' };
  return { app, get: path => fetch(`${app.origin}${path}`, { headers: h }), post: (path, body = {}) => fetch(`${app.origin}${path}`, { method: 'POST', headers: h, body: JSON.stringify(body) }) };
}
test('hardware endpoint and fit lights on catalog, HF versions and model files', async t => {
  const hf = { searchModels: async () => [], modelFiles: async id => ({ id, quants: [{ quant: 'Q4_K_M', size: 4 * GB, files: 1, parts: [] }, { quant: 'BF16', size: 60 * GB, files: 1, parts: [] }] }) };
  const { get } = await boot(t, { hf, modelFiles: { listWithState: async () => ({ dir: 'x', files: [{ id: 'a.gguf', name: 'a.gguf', size: 2 * GB, model: 'local-a', registered: false }] }) } });
  assert.equal((await (await get('/api/hardware')).json()).summary, 'CPU · 16 GB');
  const catalog = await (await get('/api/catalog')).json(); assert.ok(catalog.models.every(m => m.fit.state === 'ok'), 'all four LFM3 models fit a 16 GB computer');
  const quants = (await (await get('/api/hf/model?id=u/m')).json()).quants; assert.deepEqual(quants.map(q => q.fit.state), ['ok', 'no']); assert.match(quants[1].fit.note, /Choose a smaller/);
  assert.equal((await (await get('/api/model-files')).json()).files[0].fit.state, 'ok');
});
test('system status marks installed models with fit and running state', async t => {
  const { get } = await boot(t); const sys = await (await get('/api/system')).json();
  assert.equal(sys.hardware.summary, 'CPU · 16 GB'); assert.ok(Array.isArray(sys.local.models));
  const lights = await (await get('/api/local/lights')).json(); assert.equal(typeof lights.online, 'boolean'); assert.deepEqual(typeof lights.models, 'object');
});
test('downloads: starting a Hugging Face version creates one job per file; pause, resume and cancel are routed', async t => {
  const started = [], calls = [];
  const downloads = { start: job => { started.push(job); return { id: `job${started.length}`, ...job }; }, list: () => [{ id: 'job1', state: 'downloading', percent: 41.5 }], pause: id => { calls.push(['pause', id]); return { id, state: 'paused' }; }, resume: id => { calls.push(['resume', id]); return { id, state: 'queued' }; }, cancel: id => { calls.push(['cancel', id]); return { id, state: 'cancelled' }; } };
  const hf = { modelFiles: async id => ({ id, quants: [{ quant: 'Q4_K_M', size: 3e9, files: 2, parts: [{ name: 'm-Q4_K_M-00001-of-00002.gguf', size: 2e9, sha256: 'a'.repeat(64) }, { name: 'sub dir/m-Q4_K_M-00002-of-00002.gguf', size: 1e9, sha256: null }] }] }) };
  const { get, post } = await boot(t, { downloads, hf });
  assert.equal((await post('/api/downloads', { repo: 'u/m', quant: 'nope' })).status, 400);
  const res = await post('/api/downloads', { repo: 'u/m', quant: 'Q4_K_M' }); assert.equal(res.status, 200);
  assert.equal(started.length, 2); assert.equal(started[0].url, 'https://huggingface.co/u/m/resolve/main/m-Q4_K_M-00001-of-00002.gguf'); assert.equal(started[0].relPath, 'u__m/m-Q4_K_M-00001-of-00002.gguf');
  assert.equal(started[1].url, 'https://huggingface.co/u/m/resolve/main/sub%20dir/m-Q4_K_M-00002-of-00002.gguf'); assert.equal(started[1].relPath, 'u__m/m-Q4_K_M-00002-of-00002.gguf'); assert.match(started[1].label, /part 2 of 2/); assert.equal(started[0].sha256, 'a'.repeat(64));
  assert.equal((await (await get('/api/downloads')).json()).jobs[0].percent, 41.5);
  for (const action of ['pause', 'resume', 'cancel']) assert.equal((await post(`/api/downloads/job1/${action}`)).status, 200);
  assert.deepEqual(calls, [['pause', 'job1'], ['resume', 'job1'], ['cancel', 'job1']]); assert.equal((await post('/api/downloads/job1/explode')).status, 404);
});
test('site search, Ollama tag sizes and terminal are exposed, authenticated and validated', async t => {
  const seen = []; const sites = { searchSites: async o => { seen.push(o); return { results: [{ site: 'ollama', id: 'qwen3' }], errors: [] }; }, ollamaTagSizes: async (name, tags) => tags.map(tag => ({ tag, size: tag === '8b' ? 5 * GB : 90 * GB })) };
  const opened = []; const terminal = async cwd => { opened.push(cwd); return { terminal: 'Test Terminal' }; };
  const { app, get, post } = await boot(t, { sites, terminal });
  assert.equal((await fetch(`${app.origin}/api/sites/search?q=x`)).status, 401);
  await get('/api/sites/search?q=qwen&site=ollama&gguf=0'); assert.deepEqual(seen[0], { query: 'qwen', sites: ['ollama'], ggufOnly: false });
  await get('/api/sites/search?q=x&site=evil'); assert.deepEqual(seen[1].sites, []); await get('/api/sites/search?q=x'); assert.deepEqual(seen[2].sites, ['huggingface', 'ollama']);
  const tags = (await (await get('/api/sites/ollama-tags?name=qwen3&tags=8b,405b')).json()).tags; assert.deepEqual(tags.map(x => x.fit.state), ['ok', 'no']);
  assert.deepEqual(await (await post('/api/terminal', { workspace: temp })).json(), { terminal: 'Test Terminal' }); assert.equal(opened[0], temp);
  await post('/api/terminal', { workspace: '/definitely/not/here' }); assert.notEqual(opened[1], '/definitely/not/here', 'an invalid folder falls back to the app folder');
});
test('Auto:FREE endpoints: enable, discover, reorder, resume', async t => {
  saveProfile({ provider: 'groq', model: 'x', auth: 'api', key: 'not-a-real-key' });
  const refresh = async () => { const state = free.loadState(); state.models = [{ provider: 'groq', model: 'a', kind: 'tier', enabled: true, score: 30 }, { provider: 'groq', model: 'b', kind: 'tier', enabled: true, score: 20 }]; free.saveState(state); return { state, errors: [{ provider: 'gemini', message: 'HTTP 401' }] }; };
  const { get, post } = await boot(t, { autoFree: { ...free, refresh } });
  assert.equal((await (await get('/api/autofree')).json()).enabled, false);
  const enabled = await (await post('/api/autofree/enable')).json(); assert.equal(enabled.config.active, 'autofree'); assert.equal(readConfig().profiles.autofree.model, 'auto');
  const found = await (await post('/api/autofree/discover')).json(); assert.equal(found.enabled, true); assert.deepEqual(found.models.map(m => m.model), ['a', 'b']); assert.equal(found.errors[0].provider, 'gemini');
  const ordered = await (await post('/api/autofree/order', { models: [{ provider: 'groq', model: 'b', enabled: true }, { provider: 'groq', model: 'a', enabled: false }] })).json();
  assert.deepEqual(ordered.models.map(m => [m.model, m.enabled]), [['b', true], ['a', false]]); assert.equal(ordered.manual, true);
  assert.equal((await post('/api/autofree/order', { models: 'nope' })).status, 400);
  free.markCooldown('groq|b', 600000, 'free quota used up'); assert.ok((await (await get('/api/autofree')).json()).models[0].pausedUntil);
  assert.equal((await (await post('/api/autofree/resume')).json()).models[0].pausedUntil, undefined);
});
