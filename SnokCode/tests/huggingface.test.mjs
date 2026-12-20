import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const temp = mkdtempSync(join(tmpdir(), 'snokcode-hf-tests-'));
process.env.PORTABLE_AI_DATA_DIR = join(temp, 'data');
const hf = await import('../lib/huggingface.mjs');
const { pullModel, pullProgress } = await import('../lib/local-models.mjs');
const { readConfig } = await import('../lib/config.mjs');
const { SessionStore } = await import('../lib/sessions.mjs');
const { startDashboard } = await import('../dashboard/server.mjs');
const { APP } = await import('../lib/app-info.mjs');
test.after(() => rmSync(temp, { recursive: true, force: true }));

const reply = (body, status = 200) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('quantization labels are read from GGUF file names', () => {
  assert.equal(hf.quantFromFilename('Qwen3-8B-Q4_K_M.gguf'), 'Q4_K_M');
  assert.equal(hf.quantFromFilename('dir/model-IQ3_XS.gguf'), 'IQ3_XS');
  assert.equal(hf.quantFromFilename('x-Q8_0-00001-of-00002.gguf'), 'Q8_0');
  assert.equal(hf.quantFromFilename('llama.F16.gguf'), 'F16');
  assert.equal(hf.quantFromFilename('weights.gguf'), null);
});
test('repository ids are validated before they reach any URL', () => {
  assert.ok(hf.validRepoId('bartowski/Qwen_Qwen3-8B-GGUF'));
  for (const bad of ['../etc/passwd', 'a/b/c', 'a', '', null, 'a/b?x=1', 'a/b#c', 'a b/c']) assert.equal(hf.validRepoId(bad), false, String(bad));
});
test('search asks the Hub for most-downloaded GGUF models and normalises the answer', async () => {
  let url;
  const fetcher = async u => { url = new URL(u); return { ok: true, status: 200, json: async () => [{ id: 'u/model-GGUF', downloads: 1200, likes: 5, pipeline_tag: 'text-generation', tags: ['gguf'] }, { id: '../bad', downloads: 1 }, null] }; };
  const models = await hf.searchModels({ query: ' qwen coder ', limit: 500 }, { fetcher });
  assert.equal(url.host, 'huggingface.co'); assert.equal(url.pathname, '/api/models');
  assert.equal(url.searchParams.get('search'), 'qwen coder'); assert.equal(url.searchParams.get('filter'), 'gguf');
  assert.equal(url.searchParams.get('sort'), 'downloads'); assert.equal(url.searchParams.get('limit'), '50');
  assert.deepEqual(models.map(m => m.id), ['u/model-GGUF']); assert.equal(models[0].gguf, true);
  await hf.searchModels({ query: '', ggufOnly: false }, { fetcher }); assert.equal(url.searchParams.has('filter'), false); assert.equal(url.searchParams.has('search'), false);
});
test('model files are grouped per quantization, split files summed, vision projectors ignored', async () => {
  const siblings = [
    { rfilename: 'm-Q8_0.gguf', size: 8e9 }, { rfilename: 'm-Q4_K_M-00001-of-00002.gguf', size: 2e9 }, { rfilename: 'm-Q4_K_M-00002-of-00002.gguf', size: 1e9 },
    { rfilename: 'mmproj-F16.gguf', size: 9e8 }, { rfilename: 'README.md' }, { rfilename: 'untagged.gguf', size: 1 }
  ];
  const info = await hf.modelFiles('u/m', { fetcher: reply({ siblings }) });
  assert.deepEqual(info.quants.map(({ parts, ...q }) => q), [{ quant: 'Q4_K_M', size: 3e9, files: 2 }, { quant: 'Q8_0', size: 8e9, files: 1 }]);
  assert.deepEqual(info.quants[0].parts.map(p => p.name), ['m-Q4_K_M-00001-of-00002.gguf', 'm-Q4_K_M-00002-of-00002.gguf']);
  await assert.rejects(hf.modelFiles('../x'), /Invalid/);
  assert.equal(hf.ollamaName('u/m', 'Q4_K_M'), 'hf.co/u/m:Q4_K_M');
});
test('Hugging Face errors are explained in plain language', async () => {
  await assert.rejects(hf.modelFiles('u/m', { fetcher: reply({}, 404) }), /not found/i);
  await assert.rejects(hf.searchModels({}, { fetcher: reply({}, 429) }), /rate limit/i);
  await assert.rejects(hf.searchModels({}, { fetcher: reply({}, 500) }), /HTTP 500/);
  await assert.rejects(hf.searchModels({}, { fetcher: async () => { throw Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } }); } }), /Could not reach Hugging Face: ENOTFOUND/);
  await assert.rejects(hf.searchModels({}, { fetcher: reply({ not: 'array' }) }), /Unexpected response/);
});

async function fakeOllama(handler) {
  const server = createServer(handler); await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { host: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) };
}
test('pullModel streams Ollama progress, reports success and clears its progress entry', async () => {
  let requested, seen;
  const ollama = await fakeOllama((req, res) => {
    let raw = ''; req.on('data', c => raw += c); req.on('end', async () => {
      requested = JSON.parse(raw); res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
      res.write('{"status":"pulling manifest"}\n'); res.write('{"status":"pulling abc","total":1000,"completed":400}\n');
      await new Promise(r => setTimeout(r, 40)); seen = pullProgress().map(p => ({ ...p }));
      res.write('{"status":"pulling abc","total":1000,"completed":1000}\n{"status":"succ'); await new Promise(r => setTimeout(r, 10)); res.end('ess"}\n');
    });
  });
  try {
    const result = await pullModel('hf.co/u/m:Q4_K_M', undefined, { host: ollama.host });
    assert.deepEqual(result, { status: 'success' }); assert.equal(requested.stream, true); assert.equal(requested.model, 'hf.co/u/m:Q4_K_M');
    assert.equal(seen[0].completed, 400); assert.equal(seen[0].total, 1000); assert.deepEqual(pullProgress(), []);
  } finally { await ollama.close(); }
});
test('pullModel surfaces Ollama errors, truncated streams, bad names and a stopped server', async () => {
  const bad = await fakeOllama((req, res) => { req.resume(); res.writeHead(200); res.end('{"status":"pulling manifest"}\n{"error":"pull model manifest: file does not exist"}\n'); });
  const cut = await fakeOllama((req, res) => { req.resume(); res.writeHead(200); res.end('{"status":"pulling manifest"}\n'); });
  try {
    await assert.rejects(pullModel('hf.co/u/missing', undefined, { host: bad.host }), /file does not exist/);
    await assert.rejects(pullModel('hf.co/u/cut', undefined, { host: cut.host }), /ended before Ollama reported success/);
    assert.deepEqual(pullProgress(), []);
  } finally { await bad.close(); await cut.close(); }
  await assert.rejects(pullModel('bad name; rm -rf /'), /Invalid Ollama model name/);
  await assert.rejects(pullModel('qwen3', undefined, { host: 'http://127.0.0.1:1' }), /Ollama is not running/);
});

test('dashboard exposes authenticated Hugging Face endpoints and the app version', async t => {
  const calls = [];
  const stub = { searchModels: async o => { calls.push(['search', o]); return [{ id: 'u/m', downloads: 1, likes: 0, pipeline: '', gguf: true }]; }, modelFiles: async id => { calls.push(['files', id]); return hf.modelFiles(id, { fetcher: reply({ siblings: [] }) }); } };
  const app = await startDashboard({ port: 0, store: new SessionStore(join(temp, 'sessions')), hf: stub }); t.after(() => app.close());
  const h = { 'X-Portable-Token': app.token };
  assert.equal((await fetch(`${app.origin}/api/hf/search?q=qwen`)).status, 401);
  const found = await fetch(`${app.origin}/api/hf/search?q=qwen&gguf=0`, { headers: h }); assert.equal(found.status, 200);
  assert.equal((await found.json()).models[0].id, 'u/m'); assert.deepEqual(calls[0][1], { query: 'qwen', ggufOnly: false });
  assert.equal((await fetch(`${app.origin}/api/hf/model?id=u/m`, { headers: h })).status, 200);
  assert.equal((await fetch(`${app.origin}/api/hf/model?id=${encodeURIComponent('../x')}`, { headers: h })).status, 400);
  const progress = await (await fetch(`${app.origin}/api/local/progress`, { headers: h })).json(); assert.deepEqual(progress.pulls, []); assert.ok(Array.isArray(progress.jobs));
  const boot = await (await fetch(`${app.origin}/api/bootstrap`, { headers: h })).json();
  assert.equal(boot.app.version, APP.version); assert.equal(boot.app.name, 'SnokCode AI');
  const page = await (await fetch(app.origin)).text(); assert.match(page, /SnokCode AI/); assert.doesNotMatch(page, /ClaudeCode-Portable/);
});

test('a corrupt settings file is set aside instead of locking the dashboard', () => {
  const dir = join(temp, 'data'); mkdirSync(dir, { recursive: true });
  const file = join(dir, 'settings.json'); writeFileSync(file, '{"version":2,"profiles":{');
  const config = readConfig();
  assert.deepEqual(config.profiles, {}); assert.equal(config.active, null);
  assert.ok(readdirSync(dir).some(n => n.startsWith('settings.json.corrupt-')));
  writeFileSync(file, '[]'); assert.deepEqual(readConfig().profiles, {});
});
test('app version comes from package.json and the brand colour is applied', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.name, 'snokcode-ai'); assert.equal(APP.version, pkg.version); assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  const css = readFileSync(new URL('../dashboard/styles.css', import.meta.url), 'utf8');
  assert.equal((css.match(/--accent:#6073ff/g) || []).length, 2); assert.doesNotMatch(css, /#7cdec7|#14715e/);
});
