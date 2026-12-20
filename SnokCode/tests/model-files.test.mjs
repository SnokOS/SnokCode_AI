import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const temp = mkdtempSync(join(tmpdir(), 'snokcode-modelfiles-tests-'));
const models = join(temp, 'models');
process.env.PORTABLE_AI_DATA_DIR = join(temp, 'data'); process.env.PORTABLE_AI_MODELS_DIR = models;
const mf = await import('../lib/model-files.mjs');
const { saveProfile, readConfig } = await import('../lib/config.mjs');
const { SessionStore } = await import('../lib/sessions.mjs');
const { startDashboard } = await import('../dashboard/server.mjs');
test.after(() => rmSync(temp, { recursive: true, force: true }));

const put = (rel, size = 10) => { const path = join(models, ...rel.split('/')); mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, Buffer.alloc(size, 1)); };
put('Qwen3-4B-Q4_K_M.gguf', 100); put('vision/Gemma 3 4B QAT.gguf', 200); put('vision/mmproj-F16.gguf', 50); put('split/big-00001-of-00002.gguf', 30); put('split/big-00002-of-00002.gguf', 30);
put('notes.txt'); put('a/b/c/d/too-deep.gguf'); put('.hidden/secret.gguf');

test('every .gguf in the models folder is found; projectors, later shards, hidden and too-deep files are not', () => {
  const files = mf.scanModelFiles();
  assert.deepEqual(files.map(f => f.id), ['Qwen3-4B-Q4_K_M.gguf', 'split/big-00001-of-00002.gguf', 'vision/Gemma 3 4B QAT.gguf']);
  assert.deepEqual(files.map(f => f.model), ['local-qwen3-4b-q4_k_m', 'local-big-00001-of-00002', 'local-gemma-3-4b-qat']);
  assert.equal(files[0].size, 100); assert.deepEqual(mf.scanModelFiles(join(temp, 'missing')), []);
});
test('only scanned files can be selected, never arbitrary paths', () => {
  assert.equal(mf.resolveModelFile('Qwen3-4B-Q4_K_M.gguf').path, join(models, 'Qwen3-4B-Q4_K_M.gguf'));
  for (const bad of ['../outside.gguf', '/etc/passwd', 'vision/../../x.gguf', 'notes.txt', '', 'nope.gguf']) assert.throws(() => mf.resolveModelFile(bad), /not found/, bad);
});
function fakes({ online = true, registered = [], loadStatus = 200, exe = '/fixture/ollama' } = {}) {
  const log = { started: 0, runs: [], generate: [] }; let up = online;
  return { log, options: {
    exe, status: async () => ({ online: up, models: registered.map(name => ({ name })) }), start: async () => { log.started++; up = true; }, wait: async () => true,
    run: async (executable, args) => { log.runs.push([executable, ...args]); return ''; },
    fetcher: async (url, init) => { log.generate.push([String(url), JSON.parse(init.body)]); return { ok: loadStatus === 200, status: loadStatus, json: async () => ({ error: 'model requires more system memory' }) }; } } };
}
test('choosing a file imports it into Ollama from a Modelfile and loads it into memory', async () => {
  const { log, options } = fakes({ online: false });
  const result = await mf.useModelFile('vision/Gemma 3 4B QAT.gguf', options);
  assert.deepEqual(result, { model: 'local-gemma-3-4b-qat', created: true, loaded: true, file: 'Gemma 3 4B QAT.gguf' }); assert.equal(log.started, 1, 'Ollama is started when it is not running');
  const [exe, create, name, flag, modelfile] = log.runs[0]; assert.deepEqual([exe, create, name, flag], ['/fixture/ollama', 'create', 'local-gemma-3-4b-qat', '-f']);
  assert.equal(readFileSync(modelfile, 'utf8'), `FROM ${join(models, 'vision', 'Gemma 3 4B QAT.gguf').split('\\').join('/')}\n`);
  assert.match(log.generate[0][0], /\/api\/generate$/); assert.deepEqual(log.generate[0][1], { model: 'local-gemma-3-4b-qat', prompt: '', stream: false, keep_alive: '30m' });
});
test('a file that is already registered is only loaded, not imported again', async () => {
  const { log, options } = fakes({ registered: ['local-qwen3-4b-q4_k_m:latest'] });
  const result = await mf.useModelFile('Qwen3-4B-Q4_K_M.gguf', options); assert.equal(result.created, false); assert.equal(log.runs.length, 0); assert.equal(log.generate.length, 1);
});
test('clear errors: no Ollama, import failure, and a model that cannot be loaded', async () => {
  await assert.rejects(mf.useModelFile('Qwen3-4B-Q4_K_M.gguf', fakes({ exe: null }).options), /Portable Ollama is not installed/);
  await assert.rejects(mf.useModelFile('Qwen3-4B-Q4_K_M.gguf', { ...fakes().options, run: async () => { throw new Error('invalid file magic'); } }), /invalid file magic/);
  await assert.rejects(mf.useModelFile('Qwen3-4B-Q4_K_M.gguf', fakes({ loadStatus: 500 }).options), /imported but could not be loaded: model requires more system memory/);
  await assert.rejects(mf.useModelFile('Qwen3-4B-Q4_K_M.gguf', { ...fakes({ online: false }).options, wait: async () => false }), /did not start/);
});
test('HTTP: the list shows registration state and choosing a file selects it in the Ollama profile', async t => {
  const calls = [];
  const stub = { listWithState: async () => ({ dir: models, files: [{ id: 'Qwen3-4B-Q4_K_M.gguf', name: 'Qwen3-4B-Q4_K_M.gguf', size: 100, model: 'local-qwen3-4b-q4_k_m', registered: false }] }),
    useModelFile: async id => { calls.push(id); if (id === 'bad') throw new Error('That model file was not found in the models folder'); return { model: 'local-qwen3-4b-q4_k_m', created: true, loaded: true, file: id }; } };
  const app = await startDashboard({ port: 0, store: new SessionStore(join(temp, 'sessions')), modelFiles: stub }); t.after(() => app.close());
  const h = { 'X-Portable-Token': app.token, 'Content-Type': 'application/json' }, post = body => fetch(`${app.origin}/api/model-files/use`, { method: 'POST', headers: h, body: JSON.stringify(body) });
  assert.equal((await fetch(`${app.origin}/api/model-files`)).status, 401);
  assert.equal((await (await fetch(`${app.origin}/api/model-files`, { headers: h })).json()).files[0].registered, false);
  assert.equal((await post({ id: 'bad' })).status, 400);
  const ok = await post({ id: 'Qwen3-4B-Q4_K_M.gguf' }); assert.equal(ok.status, 200);
  const body = await ok.json(); assert.equal(body.config.active, 'ollama'); assert.equal(readConfig().profiles.ollama.model, 'local-qwen3-4b-q4_k_m');
});
