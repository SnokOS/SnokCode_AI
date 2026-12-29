import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'snokcode-free-models-tests-'));
process.env.PORTABLE_AI_DATA_DIR = join(temp, 'data');

const { discoverModels } = await import('../lib/providers.mjs');
const { discoverFreeModels, freeModelsFromList, freeKindFor, isChatModel } = await import('../lib/free-models.mjs');
const { saveProfile } = await import('../lib/config.mjs');
const { SessionStore } = await import('../lib/sessions.mjs');
const { startDashboard } = await import('../dashboard/server.mjs');

test.after(() => rmSync(temp, { recursive: true, force: true }));

test('discoverModels strips models/ and marks free models from pricing or flags', async () => {
  const fetcher = async () => ({
    ok: true,
    json: async () => ({
      data: [
        { id: 'models/gemini-2.5-flash', display_name: 'Gemini 2.5 Flash', context_length: 1048576 },
        { id: 'deepseek/deepseek-r1:free', name: 'DeepSeek R1 (free)', context_length: 163840, pricing: { prompt: '0', completion: '0' } },
        { id: 'meta/llama-3.1-8b', pricing: { prompt: '0', completion: '0' } },
        { id: 'paid/model', pricing: { prompt: '0.001', completion: '0.002' } }
      ]
    })
  });
  const models = await discoverModels({ provider: 'gemini', baseUrl: 'https://example.com/v1', key: 'k' }, undefined, { fetcher });
  assert.deepEqual(models.map(m => m.id), ['gemini-2.5-flash', 'deepseek/deepseek-r1:free', 'meta/llama-3.1-8b', 'paid/model']);
  assert.equal(models[0].free, false);
  assert.equal(models[0].contextWindow, 1048576);
  assert.equal(models[1].free, true);
  assert.equal(models[2].free, true);
  assert.equal(models[3].free, false);
  assert.deepEqual(models[1].pricing, { prompt: 0, completion: 0 });
});

test('isChatModel filters embeddings, audio, image and guard models', () => {
  assert.equal(isChatModel('llama-3.3-70b-versatile'), true);
  assert.equal(isChatModel('models/gemini-2.5-flash'), true);
  assert.equal(isChatModel('text-embedding-004'), false);
  assert.equal(isChatModel('whisper-large-v3'), false);
  assert.equal(isChatModel('meta-llama/llama-guard-4-12b'), false);
  assert.equal(isChatModel('gemini-2.5-flash-preview-tts'), false);
  assert.equal(isChatModel(''), false);
});

test('OpenRouter keeps only free chat models and ranks them', async () => {
  const fetcher = async url => {
    assert.match(String(url), /\/models$/);
    return {
      ok: true,
      json: async () => ({
        data: [
          { id: 'deepseek/deepseek-r1:free', pricing: { prompt: '0', completion: '0' }, context_length: 163840 },
          { id: 'openai/gpt-4o', pricing: { prompt: '0.005', completion: '0.015' } },
          { id: 'qwen/qwen3-coder:free', pricing: { prompt: '0', completion: '0' } },
          { id: 'text-embedding-3-small', pricing: { prompt: '0', completion: '0' } }
        ]
      })
    };
  };
  const profile = { provider: 'openrouter', baseUrl: 'https://openrouter.ai/api', key: 'k' };
  const result = await discoverFreeModels(profile, { fetcher });
  assert.equal(result.kind, 'free');
  assert.equal(result.freeTier, true);
  assert.equal(result.local, false);
  assert.equal(result.totalCount, 4);
  assert.equal(result.freeCount, 2);
  assert.deepEqual(result.models.map(m => m.id), ['deepseek/deepseek-r1:free', 'qwen/qwen3-coder:free']);
  assert.ok(result.models.every(m => m.free && m.kind === 'free'));
});

test('free-tier providers return chat models as free and exclude non-chat models', async () => {
  const fetcher = async () => ({
    ok: true,
    json: async () => ({
      data: [
        { id: 'models/gemini-2.5-pro', context_window: 1048576 },
        { id: 'models/gemini-2.5-flash' },
        { id: 'models/text-embedding-004' },
        { id: 'models/gemini-2.5-flash-preview-tts' }
      ]
    })
  });
  const result = await discoverFreeModels({ provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', key: 'k' }, { fetcher });
  assert.equal(result.kind, 'tier');
  assert.equal(result.freeTier, true);
  assert.equal(result.freeCount, 2);
  assert.deepEqual(result.models.map(m => m.id), ['gemini-2.5-pro', 'gemini-2.5-flash']);
  assert.ok(result.models.every(m => m.free && m.kind === 'tier'));
});

test('local providers and custom loopback endpoints treat all chat models as free', () => {
  const ollama = freeModelsFromList({ provider: 'ollama', baseUrl: 'http://127.0.0.1:11434' }, [{ id: 'qwen3:4b', contextWindow: 32768 }, { id: 'nomic-embed-text' }]);
  assert.deepEqual(ollama.map(m => m.id), ['qwen3:4b']);
  assert.equal(ollama[0].kind, 'local');
  assert.equal(ollama[0].free, true);
  assert.equal(ollama[0].contextWindow, 32768);
  assert.equal(freeKindFor({ provider: 'lmstudio', baseUrl: 'http://127.0.0.1:1234' }), 'local');
  assert.equal(freeKindFor({ provider: 'custom', baseUrl: 'http://localhost:8080/v1' }), 'local');
  assert.equal(freeKindFor({ provider: 'custom', baseUrl: 'https://api.example.com/v1' }), null);
  const custom = freeModelsFromList({ provider: 'custom', baseUrl: 'http://127.0.0.1:8080/v1' }, [{ id: 'local-chat', contextWindow: 8192 }, { id: 'local-embed' }]);
  assert.deepEqual(custom.map(m => m.id), ['local-chat']);
  assert.equal(custom[0].kind, 'local');
  assert.equal(custom[0].free, true);
});

test('paid providers expose no free models and terminal login profiles skip discovery', async () => {
  const fetcher = async () => { throw new Error('should not fetch'); };
  const login = await discoverFreeModels({ provider: 'anthropic', auth: 'login' }, { fetcher });
  assert.equal(login.freeCount, 0);
  assert.equal(login.totalCount, 0);
  const paid = await discoverFreeModels(
    { provider: 'openai', baseUrl: 'https://api.openai.com/v1', key: 'k' },
    { fetcher: async () => ({ ok: true, json: async () => ({ data: [{ id: 'gpt-4o' }, { id: 'text-embedding-3-small' }] }) }) }
  );
  assert.equal(paid.kind, null);
  assert.equal(paid.freeTier, false);
  assert.equal(paid.freeCount, 0);
  assert.equal(paid.totalCount, 2);
  const explicit = freeModelsFromList(
    { provider: 'custom', baseUrl: 'https://api.example.com/v1' },
    [{ id: 'community/model:free', contextWindow: 32768 }, { id: 'paid/model', pricing: { prompt: '0.01', completion: '0.02' } }]
  );
  assert.deepEqual(explicit.map(m => m.id), ['community/model:free']);
  assert.equal(explicit[0].free, true);
  assert.equal(explicit[0].kind, 'free');
});

test('HTTP: POST /api/models returns free models and supports freeOnly', async t => {
  const fake = createServer((req, res) => {
    if (req.url === '/models') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({
        data: [
          { id: 'deepseek/deepseek-r1:free', pricing: { prompt: '0', completion: '0' }, context_length: 163840 },
          { id: 'openai/gpt-4o', pricing: { prompt: '0.005', completion: '0.015' } },
          { id: 'text-embedding-3-small', pricing: { prompt: '0', completion: '0' } }
        ]
      }));
    }
    res.writeHead(404); res.end();
  });
  await new Promise(resolve => fake.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => fake.close(resolve)));
  const port = fake.address().port;
  saveProfile({
    provider: 'openrouter', profileId: 'openrouter-local', newAccount: true, name: 'OR local',
    model: 'deepseek/deepseek-r1:free', models: ['deepseek/deepseek-r1:free'], auth: 'api',
    baseUrl: `http://127.0.0.1:${port}`, key: 'test-key'
  });
  const store = new SessionStore(join(temp, 's-http'));
  const app = await startDashboard({ port: 0, store });
  t.after(() => app.close());
  const h = { 'X-Portable-Token': app.token, 'Content-Type': 'application/json' };

  const allRes = await fetch(`${app.origin}/api/models`, { method: 'POST', headers: h, body: JSON.stringify({ profileId: 'openrouter-local' }) });
  assert.equal(allRes.status, 200);
  const all = await allRes.json();
  assert.deepEqual(all.models.map(m => m.id), ['deepseek/deepseek-r1:free', 'openai/gpt-4o', 'text-embedding-3-small']);
  assert.deepEqual(all.freeModels.map(m => m.id), ['deepseek/deepseek-r1:free']);
  assert.equal(all.freeCount, 1);
  assert.equal(all.totalCount, 3);
  assert.equal(all.freeKind, 'free');
  assert.equal(all.freeTier, true);
  assert.equal(all.freeOnly, false);

  const freeRes = await fetch(`${app.origin}/api/models`, { method: 'POST', headers: h, body: JSON.stringify({ profileId: 'openrouter-local', freeOnly: true }) });
  assert.equal(freeRes.status, 200);
  const onlyFree = await freeRes.json();
  assert.deepEqual(onlyFree.models.map(m => m.id), ['deepseek/deepseek-r1:free']);
  assert.equal(onlyFree.freeOnly, true);
});
