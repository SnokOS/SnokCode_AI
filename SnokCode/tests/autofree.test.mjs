import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const temp = mkdtempSync(join(tmpdir(), 'snokcode-autofree-tests-'));
process.env.PORTABLE_AI_DATA_DIR = join(temp, 'data');
const free = await import('../lib/autofree.mjs');
const { saveProfile, readConfig } = await import('../lib/config.mjs');
const { SessionStore } = await import('../lib/sessions.mjs');
const { AgentManager } = await import('../lib/agent.mjs');
test.after(() => rmSync(temp, { recursive: true, force: true }));

const profiles = () => readConfig().profiles;
saveProfile({ provider: 'groq', model: 'x', auth: 'api', key: 'not-a-real-key' });
saveProfile({ provider: 'gemini', model: 'x', auth: 'api', key: 'not-a-real-key' });
saveProfile({ provider: 'openrouter', model: 'x', auth: 'api', key: 'not-a-real-key' });
saveProfile({ provider: 'ollama', model: 'x', auth: 'api' });
saveProfile({ provider: 'openai', model: 'x', auth: 'api', key: 'not-a-real-key' });
saveProfile({ provider: 'autofree', model: 'auto', auth: 'api' });

test('classification: quota, credit, credentials, missing model, outages and silence move on; unknown errors do not', () => {
  const f = (text, o) => free.classifyFailure(text, o);
  assert.equal(f('OpenRouter request returned HTTP 429').reason, 'free quota used up'); assert.equal(f('Quota exceeded for metric requests per day').reason, 'free quota used up');
  assert.equal(f('HTTP 402 insufficient credits').reason, 'out of credit'); assert.equal(f('HTTP 401 invalid api key').reason, 'credential rejected');
  assert.equal(f('HTTP 404 model not found').reason, 'model unavailable'); assert.equal(f('HTTP 503 service unavailable').reason, 'provider error'); assert.equal(f('HTTP 529 overloaded').reason, 'provider error');
  assert.equal(f('HTTP 400 context length exceeded').reason, 'request not accepted'); assert.equal(f('fetch failed ECONNREFUSED').reason, 'unreachable');
  assert.equal(f('', { timedOut: true }).reason, 'not answering'); assert.equal(f('The model said something odd').failover, false); assert.equal(f('').failover, false);
  assert.ok(f('HTTP 429').cooldownMs > f('HTTP 503').cooldownMs && f('HTTP 402').cooldownMs > f('HTTP 429').cooldownMs);
});
test('ranking prefers strong models and cloud free tiers over local ones', () => {
  const s = free.scoreModel;
  assert.ok(s('gemini-2.5-pro', 'tier') > s('gemini-2.5-flash', 'tier')); assert.ok(s('llama-3.3-70b-versatile', 'tier') > s('llama-3.1-8b-instant', 'tier'));
  assert.ok(s('qwen3-coder-480b', 'free') > s('llama-3.2-1b-instruct', 'free')); assert.ok(s('llama-3.1-8b', 'tier') > s('llama-3.3-70b', 'local'), 'local is the safety net, ranked last');
  assert.ok(s('openai/gpt-oss-120b:free', 'free') > 0);
});
test('discovery keeps only free options of the providers you saved and tolerates a failing provider', async () => {
  const listModels = async p => {
    if (p.provider === 'gemini') return [{ id: 'models/gemini-2.5-flash' }, { id: 'models/text-embedding-004' }];
    if (p.provider === 'groq') return [{ id: 'llama-3.3-70b-versatile' }, { id: 'whisper-large-v3' }, { id: 'meta-llama/llama-guard-4-12b' }];
    if (p.provider === 'ollama') return [{ id: 'qwen3:4b' }];
    throw new Error('should not be asked');
  };
  const fetcher = async url => { assert.match(String(url), /openrouter\.ai\/api\/v1\/models$/); return { ok: true, json: async () => ({ data: [{ id: 'a/b:free' }, { id: 'c/d', pricing: { prompt: '0', completion: '0' } }, { id: 'e/f', pricing: { prompt: '0.1', completion: '0.2' } }] }) }; };
  const { found, errors } = await free.discoverFree(readConfig(), { listModels, fetcher });
  const ids = found.map(m => `${m.provider}:${m.model}`).sort();
  assert.deepEqual(ids, ['gemini:gemini-2.5-flash', 'groq:llama-3.3-70b-versatile', 'ollama:qwen3:4b', 'openrouter:a/b:free', 'openrouter:c/d']);
  assert.deepEqual(errors, []);
  const broken = await free.discoverFree(readConfig(), { listModels: async p => { if (p.provider === 'groq') throw new Error('HTTP 401'); return []; }, fetcher });
  assert.deepEqual(broken.errors, [{ provider: 'groq', message: 'HTTP 401' }]);
});
test('refresh ranks, keeps manual order and enabled flags, and removes vanished models', async () => {
  const listModels = async p => p.provider === 'groq' ? [{ id: 'llama-3.3-70b-versatile' }, { id: 'llama-3.1-8b-instant' }] : p.provider === 'ollama' ? [{ id: 'qwen3:4b' }] : [];
  const fetcher = async () => ({ ok: true, json: async () => ({ data: [] }) });
  let { state } = await free.refresh({ listModels, fetcher });
  assert.deepEqual(state.models.map(m => m.model), ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'qwen3:4b']);
  free.setOrder([{ provider: 'ollama', model: 'qwen3:4b', enabled: true }, { provider: 'groq', model: 'llama-3.1-8b-instant', enabled: false }]);
  const again = await free.refresh({ listModels: async p => p.provider === 'groq' ? [{ id: 'llama-3.3-70b-versatile' }, { id: 'llama-3.1-8b-instant' }, { id: 'gpt-oss-120b' }] : p.provider === 'ollama' ? [{ id: 'qwen3:4b' }] : [], fetcher });
  assert.equal(again.state.models[0].model, 'qwen3:4b', 'manual order wins'); assert.equal(again.state.models.find(m => m.model === 'llama-3.1-8b-instant').enabled, false);
  assert.ok(again.state.models.some(m => m.model === 'gpt-oss-120b'), 'new models are appended');
  const gone = await free.refresh({ listModels: async () => [], fetcher }); assert.ok(!gone.state.models.some(m => m.provider === 'groq'));
});
test('candidates skip disabled, paused, tried and unsaved providers; pauses expire', () => {
  free.saveState({ version: 1, updated: 'x', manual: true, cooldowns: {}, models: [
    { provider: 'groq', model: 'a', kind: 'tier', enabled: true, score: 9 }, { provider: 'groq', model: 'b', kind: 'tier', enabled: false, score: 8 },
    { provider: 'cerebras', model: 'c', kind: 'tier', enabled: true, score: 7 }, { provider: 'gemini', model: 'd', kind: 'tier', enabled: true, score: 6 }, { provider: 'ollama', model: 'e', kind: 'local', enabled: true, score: 1 }] });
  const keys = o => free.candidates(readConfig(), o).map(c => c.model);
  assert.deepEqual(keys({}), ['a', 'd', 'e'], 'disabled and unsaved-provider models are not used');
  free.markCooldown('groq|a', 60000); assert.deepEqual(keys({}), ['d', 'e']);
  assert.deepEqual(keys({ now: Date.now() + 120000 }), ['a', 'd', 'e'], 'the pause expires');
  assert.deepEqual(keys({ skip: new Set(['gemini|d']) }), ['e']);
  const first = free.nextCandidate(readConfig(), {}); assert.equal(first.profile.model, 'd'); assert.equal(first.profile.provider, 'gemini'); assert.equal(first.profile.contextWindow, undefined);
  assert.match(free.noCandidateMessage(), /no free model ready|paused/);
  const pub = free.publicState(readConfig()); assert.equal(pub.enabled, true); assert.ok(pub.models.find(m => m.model === 'a').pausedUntil);
  free.clearCooldowns(); assert.deepEqual(keys({}), ['a', 'd', 'e']);
});

// ---- failover through the real agent manager ----
const rankedState = names => free.saveState({ version: 1, updated: 'x', manual: true, cooldowns: {}, models: names.map(([provider, model], i) => ({ provider, model, kind: provider === 'ollama' ? 'local' : 'tier', enabled: true, score: 100 - i })) });
function fakeSdk(plan, calls) {
  return { executable: () => '/fixture/claude', responseTimeoutMs: 400, sdkLoader: async () => ({ query: ({ prompt, options }) => {
    const model = options.env.ANTHROPIC_MODEL, step = plan[model] || { ok: true }; calls.push({ model, prompt, resume: options.resume });
    const q = (async function* () {
      if (step.hang) { await new Promise(r => options.abortController.signal.addEventListener('abort', r, { once: true })); return; }
      yield { type: 'system', subtype: 'init', session_id: `sdk-${model}` };
      if (step.partial) yield { type: 'assistant', message: { id: `p-${model}`, content: [{ type: 'text', text: 'working on it' }] } };
      if (step.error) { options.stderr(step.error); return; }
      yield { type: 'assistant', message: { id: `a-${model}`, content: [{ type: 'text', text: `answer from ${model}` }] } }; yield { type: 'result', is_error: false };
    })(); q.close = () => {}; return q;
  } }) };
}
async function runTurn(name, plan, text = 'build it', { prior = [] } = {}) {
  const store = new SessionStore(join(temp, name)), calls = [], events = [], manager = new AgentManager(store, fakeSdk(plan, calls));
  const session = store.create({ workspace: temp, profile: profiles().autofree, trusted: true });
  if (prior.length) { session.messages.push(...prior); store.save(session); }
  const run = await manager.start(session.id, text, {}, e => events.push(e)); await run.promise;
  return { store, manager, calls, events, session: store.get(session.id) };
}

test('a free quota error switches to the next free model within the same turn, without showing a failure', async () => {
  rankedState([['groq', 'model-a'], ['gemini', 'model-b'], ['ollama', 'model-c']]);
  const r = await runTurn('f1', { 'model-a': { error: 'API Error: HTTP 429 rate limit exceeded' } }, 'build it', { prior: [{ role: 'user', content: 'earlier question' }, { role: 'assistant', content: 'earlier answer' }] });
  assert.deepEqual(r.calls.map(c => c.model), ['model-a', 'model-b']);
  assert.match(r.calls[0].prompt, /earlier question/); assert.match(r.calls[1].prompt, /earlier question/); assert.match(r.calls[1].prompt, /New message from the user:\nbuild it$/);
  assert.equal(r.session.status, 'completed'); assert.equal(r.session.error, null); assert.equal(r.session.model, 'Google Gemini · model-b');
  const results = r.events.filter(e => e.type === 'result'); assert.equal(results.length, 1); assert.equal(results[0].status, 'completed'); assert.equal(r.events.filter(e => e.type === 'end').length, 1);
  const marks = r.events.filter(e => e.type === 'autofree'); assert.deepEqual(marks.map(m => [m.model, m.switched, m.reason]), [['model-a', false, 'selected'], ['model-b', true, 'free quota used up']]);
  assert.deepEqual(r.session.messages.map(m => m.content), ['earlier question', 'earlier answer', 'build it', 'answer from model-b'], 'no duplicated user message');
  assert.ok(free.publicState(readConfig()).models.find(m => m.model === 'model-a').pausedUntil, 'the exhausted model is paused');
  const next = new Map(); const again = await r.manager.start(r.session.id, 'continue'); await again.promise;
  assert.equal(r.calls[2].model, 'model-b', 'later turns skip the paused model'); assert.equal(r.calls[2].resume, 'sdk-model-b'); assert.equal(r.calls[2].prompt, 'continue');
});
test('a model that never answers is replaced, and a model that is gone is skipped', async () => {
  rankedState([['groq', 'slow'], ['cerebras', 'gone'], ['gemini', 'fine']]);
  saveProfile({ provider: 'cerebras', model: 'x', auth: 'api', key: 'not-a-real-key' });
  const r = await runTurn('f2', { slow: { hang: true }, gone: { error: 'API Error: HTTP 404 model not found' } });
  assert.deepEqual(r.calls.map(c => c.model), ['slow', 'gone', 'fine']); assert.equal(r.session.status, 'completed');
  assert.deepEqual(r.events.filter(e => e.type === 'autofree').map(e => e.reason), ['selected', 'not answering', 'model unavailable']);
});
test('when every free model fails the turn fails once with a clear message', async () => {
  rankedState([['groq', 'm1'], ['gemini', 'm2'], ['ollama', 'm3']]);
  const r = await runTurn('f3', { m1: { error: 'API Error: HTTP 429' }, m2: { error: 'API Error: HTTP 503 overloaded' }, m3: { error: 'fetch failed ECONNREFUSED' } });
  assert.equal(r.calls.length, 3); assert.equal(r.session.status, 'failed'); assert.match(r.session.error, /tried 3 free models/);
  assert.equal(r.events.filter(e => e.type === 'result').length, 1); assert.equal(r.events.filter(e => e.type === 'end').length, 1);
  const none = await r.manager.start(r.session.id, 'again'); await none.promise; assert.match(r.store.get(r.session.id).error, /paused/);
});
test('errors that are not about availability are shown, not retried', async () => {
  rankedState([['groq', 'm1'], ['gemini', 'm2']]);
  const r = await runTurn('f4', { m1: { error: 'API Error: the tool call was malformed' } });
  assert.equal(r.calls.length, 1); assert.equal(r.session.status, 'failed');
});
test('a model that already started working is paused but not retried, so no action is repeated', async () => {
  rankedState([['groq', 'm1'], ['gemini', 'm2']]);
  const r = await runTurn('f5', { m1: { partial: true, error: 'API Error: HTTP 429' } });
  assert.equal(r.calls.length, 1); assert.equal(r.session.status, 'failed'); assert.match(r.session.error, /did not retry automatically/);
  assert.ok(free.publicState(readConfig()).models.find(m => m.model === 'm1').pausedUntil);
});
test('with no saved free provider the turn explains what to do', async () => {
  free.saveState({ version: 1, updated: 'x', manual: false, cooldowns: {}, models: [] });
  const store = new SessionStore(join(temp, 'f6')), session = store.create({ workspace: temp, profile: profiles().autofree, trusted: true });
  const manager = new AgentManager(store, { ...fakeSdk({}, []), discover: async () => {} }); // discovery finds nothing
  const run = await manager.start(session.id, 'hi'); await run.promise;
  assert.equal(store.get(session.id).status, 'failed'); assert.match(store.get(session.id).error, /Auto:FREE/);
});
