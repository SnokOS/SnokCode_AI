import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const sites = await import('../lib/model-sites.mjs');
const { openTerminal, snokTerminalCommand, terminalKind } = await import('../lib/terminal.mjs');
const temp = mkdtempSync(join(tmpdir(), 'snokcode-sites-tests-'));
test.after(() => rmSync(temp, { recursive: true, force: true }));

const PAGE = `<ul>
<li x-test-model class="flex"><a href="/library/qwen3" class="group"><div><span x-test-search-response-title>qwen3</span><p class="desc">Qwen3 is the latest generation of large language models &amp; more.</p>
<span x-test-capability>tools</span><span x-test-capability>thinking</span><span x-test-size>0.6b</span><span x-test-size>8b</span><span x-test-size>235b</span>
<span x-test-pull-count>15.3M</span> Pulls <span x-test-tag-count>58</span> Tags <span x-test-updated>2 months ago</span></div></a></li>
<li x-test-model><a href="/library/gemma3"><span>gemma3</span><p>The current, most capable model that runs on a single GPU.</p><span>vision</span><span>270m</span><span>4b</span><span>27b</span><span>8.4M</span> Pulls <span>29</span> Tags</a></li>
<li><a href="/someuser/tiny-coder"><span>someuser/tiny-coder</span><p>A small coder.</p><span>1.5b</span> <span>12K</span> Pulls <span>3</span> Tags</a></li>
<li><a href="/library/qwen3">duplicate</a></li><li><a href="/blog/news">not a model</a></li>
</ul>`;

test('Ollama library results are read from the search page (names, capabilities, sizes, pulls)', () => {
  const r = sites.parseOllamaSearch(PAGE);
  assert.deepEqual(r.map(x => x.id), ['qwen3', 'gemma3', 'someuser/tiny-coder']);
  assert.deepEqual([r[0].capabilities, r[0].sizes, r[0].pulls, r[0].tags], [['tools', 'thinking'], ['0.6b', '8b', '235b'], '15.3M', 58]);
  assert.match(r[0].description, /^Qwen3 is the latest generation of large language models & more\.$/);
  assert.deepEqual([r[1].capabilities, r[1].sizes, r[1].pulls], [['vision'], ['270m', '4b', '27b'], '8.4M'], '270m is a model size, 8.4M is a pull count');
  assert.deepEqual([r[2].sizes, r[2].url], [['1.5b'], 'https://ollama.com/someuser/tiny-coder']);
  assert.deepEqual(sites.parseOllamaSearch('<html>nothing</html>'), []);
});
test('search asks ollama.com, falls back to the registry for an exact name, and reports failures plainly', async () => {
  let url; const ok = async u => { url = String(u); return { ok: true, status: 200, text: async () => PAGE }; };
  assert.equal((await sites.searchOllama('qwen', { fetcher: ok })).length, 3); assert.equal(url, 'https://ollama.com/search?q=qwen');
  await sites.searchOllama('', { fetcher: ok }); assert.equal(url, 'https://ollama.com/search');
  const fallback = async u => String(u).includes('/tags/list') ? { ok: true, status: 200, json: async () => ({ tags: ['latest', '8b', '14b', '8b-q4_K_M'] }) } : { ok: true, status: 200, text: async () => '<html></html>' };
  const exact = await sites.searchOllama('llama3', { fetcher: fallback }); assert.deepEqual([exact[0].id, exact[0].sizes], ['llama3', ['8b', '14b']]);
  await assert.rejects(sites.searchOllama('x', { fetcher: async () => ({ ok: false, status: 503 }) }), /HTTP 503/); await assert.rejects(sites.searchOllama('x', { fetcher: async () => ({ ok: false, status: 429 }) }), /rate limit/);
  await assert.rejects(sites.searchOllama('x', { fetcher: async () => { throw Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } }); } }), /Could not reach ollama\.com: ENOTFOUND/);
});
test('exact tag sizes come from the registry manifest; bad names are refused', async () => {
  const urls = []; const fetcher = async u => { urls.push(String(u)); if (String(u).endsWith('/manifests/bad')) return { ok: false, status: 404 }; return { ok: true, status: 200, json: async () => ({ config: { size: 500 }, layers: [{ size: 4_000_000_000 }, { size: 1000 }, { size: 20 }] }) }; };
  const r = await sites.ollamaTagSizes('qwen3', ['8b', 'bad', '8b', '../x'], { fetcher });
  assert.deepEqual(r, [{ tag: '8b', size: 4_000_001_520 }, { tag: 'bad', size: null }]); assert.equal(urls[0], 'https://registry.ollama.ai/v2/library/qwen3/manifests/8b');
  await sites.ollamaTagSizes('user/model', ['1b'], { fetcher }); assert.match(urls.at(-1), /\/v2\/user\/model\/manifests\/1b$/);
  await assert.rejects(sites.ollamaTagSizes('../etc', ['x']), /Invalid model name`?/); await assert.rejects(sites.ollamaTags('a b'), /Invalid model name/);
});
test('searching all sites merges the results and keeps going when one site is down', async () => {
  const hf = { fetcher: async () => ({ ok: true, status: 200, json: async () => [{ id: 'u/m-GGUF', downloads: 5, likes: 1, tags: ['gguf'], pipeline_tag: 'text-generation' }] }) };
  const down = async () => { throw new Error('offline'); };
  const both = await sites.searchSites({ query: 'q' }, { hf, ollama: { fetcher: async () => ({ ok: true, status: 200, text: async () => PAGE }) } });
  assert.deepEqual(both.results.map(r => `${r.site}:${r.id}`), ['huggingface:u/m-GGUF', 'ollama:qwen3', 'ollama:gemma3', 'ollama:someuser/tiny-coder']); assert.equal(both.results[0].downloadable, 'file'); assert.equal(both.results[1].downloadable, 'ollama');
  const partial = await sites.searchSites({ query: 'q' }, { hf, ollama: { fetcher: down } }); assert.equal(partial.results.length, 1); assert.equal(partial.errors[0].site, 'ollama'); assert.match(partial.errors[0].message, /Could not reach ollama\.com/);
  assert.deepEqual((await sites.searchSites({ query: 'q', sites: ['huggingface'] }, { hf })).errors, []);
});

const fakeSpawn = (works, log) => (bin, args, opts) => { log.push([bin, args, opts.cwd]); const e = new EventEmitter(); e.unref = () => {}; setImmediate(() => works.includes(bin) ? e.emit('spawn') : e.emit('error', Object.assign(new Error('ENOENT'), { code: 'ENOENT' }))); return e; };
test('the terminal opens in the folder with the host system program, trying alternatives in order', async () => {
  let log = []; assert.deepEqual(await openTerminal(temp, { platform: 'win32', spawnFn: fakeSpawn(['wt.exe'], log) }), { terminal: 'Windows Terminal' }); assert.deepEqual(log[0], ['wt.exe', ['-d', temp], temp]);
  log = []; assert.deepEqual(await openTerminal(temp, { platform: 'win32', spawnFn: fakeSpawn(['cmd.exe'], log) }), { terminal: 'PowerShell' }); assert.deepEqual(log.map(l => l[0]), ['wt.exe', 'cmd.exe']); assert.deepEqual(log[1][1], ['/c', 'start', 'SnokCode AI', '/D', temp, 'powershell.exe', '-NoExit']);
  log = []; assert.deepEqual(await openTerminal(temp, { platform: 'darwin', spawnFn: fakeSpawn(['open'], log) }), { terminal: 'Terminal' }); assert.deepEqual(log[0], ['open', ['-a', 'Terminal', temp], temp]);
  log = []; assert.deepEqual(await openTerminal(temp, { platform: 'linux', spawnFn: fakeSpawn(['konsole'], log) }), { terminal: 'konsole' }); assert.deepEqual(log.map(l => l[0]), ['x-terminal-emulator', 'gnome-terminal', 'konsole']); assert.deepEqual(log[2][1], ['--workdir', temp]);
  await assert.rejects(openTerminal(temp, { platform: 'linux', spawnFn: fakeSpawn([], []) }), /No terminal program was found/); await assert.rejects(openTerminal(join(temp, 'missing'), { platform: 'linux', spawnFn: fakeSpawn(['xterm'], []) }), /does not exist/);
  assert.deepEqual(['win32', 'darwin', 'linux', 'freebsd'].map(terminalKind), ['windows', 'macos', 'linux', 'linux']);
});
test('the terminal can launch the Snok Code AI CLI command in the workspace', async () => {
  const command = ['bash', '/app/start.sh', 'cli'];
  let log = []; assert.deepEqual(await openTerminal(temp, { platform: 'linux', spawnFn: fakeSpawn(['konsole'], log), command }), { terminal: 'konsole' });
  assert.deepEqual(log[0][1], ['-e', ...command]); assert.deepEqual(log[2][1], ['--workdir', temp, '-e', ...command]);
  log = []; await openTerminal(temp, { platform: 'linux', spawnFn: fakeSpawn(['gnome-terminal'], log), command }); assert.deepEqual(log[1][1], [`--working-directory=${temp}`, '--', ...command]);
  log = []; assert.deepEqual(await openTerminal(temp, { platform: 'win32', spawnFn: fakeSpawn(['wt.exe'], log), command: ['powershell.exe', '-NoExit'] }), { terminal: 'Windows Terminal' }); assert.deepEqual(log[0][1], ['-d', temp, 'powershell.exe', '-NoExit']);
  log = []; assert.deepEqual(await openTerminal(temp, { platform: 'darwin', spawnFn: fakeSpawn(['osascript'], log), command }), { terminal: 'Terminal' }); assert.equal(log[0][0], 'osascript'); assert.match(log[0][1].join(' '), /start\.sh/);
  const linux = snokTerminalCommand('linux'), windows = snokTerminalCommand('win32');
  assert.equal(linux[0], 'bash'); assert.match(linux[1], /start\.sh$/); assert.equal(linux[2], 'cli');
  assert.equal(windows[0], 'powershell.exe'); assert.match(windows.at(-1), /START\.bat.* cli$/);
});
