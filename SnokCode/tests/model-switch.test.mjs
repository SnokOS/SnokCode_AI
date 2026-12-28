import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const temp = mkdtempSync(join(tmpdir(), 'snokcode-switch-tests-'));
process.env.PORTABLE_AI_DATA_DIR = join(temp, 'data');
const { saveProfile, readConfig } = await import('../lib/config.mjs');
const { PROVIDERS } = await import('../lib/providers.mjs');
const { SessionStore, profileFingerprint } = await import('../lib/sessions.mjs');
const { AgentManager, conversationHandoff } = await import('../lib/agent.mjs');
const { startDashboard } = await import('../dashboard/server.mjs');
test.after(() => rmSync(temp, { recursive: true, force: true }));

saveProfile({ provider: 'custom', model: 'model-a', auth: 'api', baseUrl: 'http://127.0.0.1:9099/v1', key: 'not-a-real-key' });
saveProfile({ provider: 'lmstudio', model: 'model-b', auth: 'api', baseUrl: PROVIDERS.lmstudio.baseUrl, key: 'not-a-real-key' });
const profiles = () => readConfig().profiles;
const fakeSdk = calls => ({ executable: () => '/fixture/claude', sdkLoader: async () => ({ query: ({ prompt, options }) => {
  calls.push({ prompt, resume: options.resume });
  const n = calls.length, q = (async function* () { yield { type: 'system', subtype: 'init', session_id: `sdk-${n}` }; yield { type: 'assistant', message: { id: `a-${n}`, content: [{ type: 'text', text: `answer ${n}` }] } }; yield { type: 'result', is_error: false }; })();
  q.close = () => {}; return q;
} }) });

test('switching model keeps the same session and its history', async () => {
  const store = new SessionStore(join(temp, 's1')), calls = [], manager = new AgentManager(store, fakeSdk(calls));
  const session = store.create({ workspace: temp, profile: profiles().custom, trusted: true });
  await (await manager.start(session.id, 'my name is Usaram')).promise;
  const before = store.get(session.id); assert.equal(before.sdkSessionId, 'sdk-1');
  const after = store.switchProfile(session.id, profiles().lmstudio);
  assert.equal(after.id, session.id); assert.equal(store.list().length, 1, 'no second session is created');
  assert.deepEqual([after.provider, after.model, after.fingerprint], ['lmstudio', 'model-b', profileFingerprint(profiles().lmstudio)]);
  assert.deepEqual(after.messages.map(m => m.content), ['my name is Usaram', 'answer 1'], 'history is kept');
  assert.equal(after.sdkSessionId, null); assert.equal(after.handoff, true);
  await (await manager.start(session.id, 'what is my name?')).promise;
  assert.equal(calls[1].resume, undefined, 'a different provider cannot resume the old native conversation');
  assert.match(calls[1].prompt, /User: my name is Usaram/); assert.match(calls[1].prompt, /Assistant: answer 1/); assert.match(calls[1].prompt, /New message from the user:\nwhat is my name\?$/);
  const done = store.get(session.id);
  assert.deepEqual(done.messages.map(m => m.content), ['my name is Usaram', 'answer 1', 'what is my name?', 'answer 2'], 'the stored user message has no injected history');
  assert.equal(done.handoff, false); assert.equal(done.sdkSessionId, 'sdk-2');
  await (await manager.start(session.id, 'thanks')).promise;
  assert.equal(calls[2].resume, 'sdk-2'); assert.equal(calls[2].prompt, 'thanks', 'later turns resume normally without replaying history');
});
test('the handoff is repeated if the first request on the new model fails before it starts', async () => {
  const store = new SessionStore(join(temp, 's2')), session = store.create({ workspace: temp, profile: profiles().custom, trusted: true });
  session.messages.push({ role: 'user', content: 'earlier question' }, { role: 'assistant', content: 'earlier answer' }); store.save(session);
  store.switchProfile(session.id, profiles().lmstudio);
  const calls = [], manager = new AgentManager(store, { executable: () => '/fixture/claude', sdkLoader: async () => ({ query: ({ prompt }) => { calls.push(prompt); const q = (async function* () { throw new Error('endpoint down'); })(); q.close = () => {}; return q; } }) });
  await (await manager.start(session.id, 'first try')).promise; assert.equal(store.get(session.id).handoff, true);
  await (await manager.start(session.id, 'second try')).promise;
  assert.match(calls[0], /earlier question/); assert.match(calls[1], /earlier question/);
});
test('switching is refused while a turn is running and for providers that cannot be used', () => {
  const store = new SessionStore(join(temp, 's3')), session = store.create({ workspace: temp, profile: profiles().custom, trusted: true });
  session.status = 'running'; store.save(session);
  assert.throws(() => store.switchProfile(session.id, profiles().lmstudio), /Stop this session/);
  session.status = 'idle'; store.save(session);
  assert.throws(() => store.switchProfile(session.id, { ...profiles().lmstudio, auth: 'login' }), /works in the dashboard/);
  assert.throws(() => store.switchProfile(session.id, undefined), /works in the dashboard/);
  assert.throws(() => store.switchProfile('11111111-2222-4333-8444-555555555555', profiles().lmstudio), /Session not found/);
  assert.equal(store.get(session.id).provider, 'custom', 'a refused switch changes nothing');
});
test('HTTP: POST /api/sessions/:id/model switches the session in place', async t => {
  const store = new SessionStore(join(temp, 's4')), session = store.create({ workspace: temp, profile: profiles().custom, trusted: true });
  const app = await startDashboard({ port: 0, store }); t.after(() => app.close());
  const h = { 'X-Portable-Token': app.token, 'Content-Type': 'application/json' }, post = body => fetch(`${app.origin}/api/sessions/${session.id}/model`, { method: 'POST', headers: h, body: JSON.stringify(body) });
  assert.equal((await fetch(`${app.origin}/api/sessions/${session.id}/model`, { method: 'POST', body: '{}' })).status, 401);
  assert.equal((await post({ provider: 'nope' })).status, 400);
  const ok = await post({ provider: 'lmstudio' }); assert.equal(ok.status, 200);
  const body = await ok.json(); assert.deepEqual([body.id, body.provider, body.model], [session.id, 'lmstudio', 'model-b']);
  assert.equal((await (await fetch(`${app.origin}/api/sessions`, { headers: h })).json()).sessions.length, 1);
});
test('HTTP: POST /api/models discovers models for the selected provider profile', async t => {
  const { createServer } = await import('node:http');
  const fake = createServer((req, res) => {
    if (req.url === '/v1/models') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ data: [{ id: 'remote-1' }, { id: 'remote-2' }] })); }
    res.writeHead(404); res.end();
  });
  await new Promise(resolve => fake.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => fake.close(resolve)));
  const port = fake.address().port;
  saveProfile({ provider: 'custom', profileId: 'custom-2', newAccount: true, name: 'Second API', model: 'remote-1', models: ['remote-1'], auth: 'api', baseUrl: `http://127.0.0.1:${port}/v1`, key: 'k2' });
  const store = new SessionStore(join(temp, 's5'));
  const app = await startDashboard({ port: 0, store }); t.after(() => app.close());
  const h = { 'X-Portable-Token': app.token, 'Content-Type': 'application/json' };
  const res = await fetch(`${app.origin}/api/models`, { method: 'POST', headers: h, body: JSON.stringify({ profileId: 'custom-2' }) });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.models.map(m => m.id), ['remote-1', 'remote-2']);
});
test('conversation handoff keeps the newest turns within its size limit', () => {
  assert.equal(conversationHandoff([]), ''); assert.equal(conversationHandoff([{ role: 'tool', content: 'x' }, { role: 'user', content: '  ' }]), '');
  const many = Array.from({ length: 200 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `turn ${i} ${'x'.repeat(300)}` }));
  const text = conversationHandoff(many, 3000);
  assert.ok(text.length < 3600); assert.match(text, /turn 199/); assert.doesNotMatch(text, /turn 0 /); assert.ok(text.indexOf('turn 197') < text.indexOf('turn 199'), 'order preserved');
});
