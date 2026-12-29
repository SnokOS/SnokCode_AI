import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'snokcode-data-manager-'));
process.env.PORTABLE_AI_DATA_DIR = join(temp, 'data');

const { saveProfile, readConfig, writeJSON, savePreferences, publicConfig } = await import('../lib/config.mjs');
const { CONFIG } = await import('../lib/paths.mjs');
const { exportData, importData, decryptEnvelope } = await import('../lib/data-manager.mjs');
const { setSkillEnabled } = await import('../lib/skills.mjs');
const { SessionStore } = await import('../lib/sessions.mjs');
const { startDashboard } = await import('../dashboard/server.mjs');

test.after(() => rmSync(temp, { recursive: true, force: true }));

function seed() {
  saveProfile({ provider: 'custom', profileId: 'custom', name: 'My API', auth: 'api', baseUrl: 'http://127.0.0.1:8080/v1', key: 'sk-test-secret-key-123456', model: 'model-one', models: ['model-one', 'model-two', 'model-three'] });
  saveProfile({ provider: 'lmstudio', profileId: 'lmstudio', name: 'Local LM', auth: 'api', baseUrl: 'http://127.0.0.1:1234', model: 'local-a', models: ['local-a'] });
  savePreferences({ thinking: true, effort: 'high', notificationsEnabled: false, webSearchEngine: 'duckduckgo', exaApiKey: 'exa-secret-key' });
  setSkillEnabled('hallmark', false);
}

test('export includes all settings, provider accounts, saved API keys and model counts only', () => {
  seed();
  const backup = exportData({ ui: { theme: 'light', palette: 'ocean', accent: '#123456', ignored: 'x' } });
  assert.equal(backup.format, 'snokcode-data');
  assert.equal(backup.version, 1);
  assert.equal(backup.encrypted, false);
  assert.equal(backup.summary.profiles, 2);
  assert.equal(backup.summary.models, 4);
  assert.equal(backup.summary.keys, 1);
  assert.equal(backup.data.profiles.custom.key, 'sk-test-secret-key-123456');
  assert.equal(backup.data.profiles.custom.modelCount, 3);
  assert.equal(backup.data.profiles.custom.models, undefined, 'model list is summarized by count only');
  assert.equal(backup.data.profiles.lmstudio.modelCount, 1);
  assert.equal(backup.data.preferences.thinking, true);
  assert.equal(backup.data.preferences.effort, 'high');
  assert.equal(backup.data.preferences.exaApiKey, 'exa-secret-key');
  assert.equal(backup.data.preferences.skills.hallmark, false);
  assert.deepEqual(backup.data.ui, { theme: 'light', palette: 'ocean', accent: '#123456' });
});

test('optional password encryption hides credentials and requires the correct password', () => {
  seed();
  const encrypted = exportData({ password: 'correct horse battery staple' });
  assert.equal(encrypted.encrypted, true);
  assert.equal(encrypted.alg, 'aes-256-gcm');
  assert.equal(encrypted.kdf, 'scrypt');
  const serialized = JSON.stringify(encrypted);
  assert.ok(!serialized.includes('sk-test-secret-key-123456'));
  assert.ok(!serialized.includes('exa-secret-key'));
  assert.throws(() => decryptEnvelope(encrypted, 'wrong password'), /Incorrect password or damaged backup file/);
  assert.throws(() => decryptEnvelope(encrypted, ''), /password-protected/);
  const decrypted = decryptEnvelope(encrypted, 'correct horse battery staple');
  assert.equal(decrypted.data.profiles.custom.key, 'sk-test-secret-key-123456');
});

test('import restores encrypted backups and keeps credentials private in public config', () => {
  seed();
  const encrypted = exportData({ password: 'lock-1234', ui: { theme: 'light', palette: 'forest', accent: '#abcdef' } });
  writeJSON(CONFIG, { version: 2, active: null, profiles: {}, preferences: {} });
  assert.throws(() => importData(encrypted, { password: 'nope' }), /Incorrect password or damaged backup file/);
  assert.deepEqual(readConfig().profiles, {}, 'failed import must not overwrite settings');
  const result = importData(encrypted, { password: 'lock-1234' });
  assert.equal(result.summary.profiles, 2);
  assert.equal(result.summary.keys, 1);
  assert.equal(result.summary.encrypted, true);
  assert.deepEqual(result.ui, { theme: 'light', palette: 'forest', accent: '#abcdef' });
  const restored = readConfig();
  assert.equal(restored.profiles.custom.key, 'sk-test-secret-key-123456');
  assert.equal(restored.profiles.custom.model, 'model-one');
  assert.deepEqual(restored.profiles.custom.models, ['model-one']);
  assert.equal(restored.profiles.lmstudio.model, 'local-a');
  assert.equal(restored.preferences.thinking, true);
  assert.equal(restored.preferences.exaApiKey, 'exa-secret-key');
  assert.equal(restored.preferences.skills.hallmark, false);
  const safe = publicConfig(restored);
  assert.equal(safe.profiles.custom.key, undefined);
  assert.equal(safe.profiles.custom.hasKey, true);
});

test('plain import supports merge mode and rejects invalid backup files', () => {
  seed();
  const backup = exportData();
  writeJSON(CONFIG, { version: 2, active: null, profiles: {}, preferences: {} });
  saveProfile({ provider: 'groq', profileId: 'groq', auth: 'api', key: 'groq-key-123456789', model: 'llama', models: ['llama'] });
  const merged = importData(backup, { mode: 'merge' });
  assert.equal(merged.summary.mode, 'merge');
  assert.equal(merged.summary.totalProfiles, 3);
  const config = readConfig();
  assert.ok(config.profiles.groq, 'existing account is kept in merge mode');
  assert.equal(config.profiles.custom.key, 'sk-test-secret-key-123456');
  assert.throws(() => importData({ format: 'other', version: 1 }, {}), /not a SnokCode data backup/);
  assert.throws(() => importData({ format: 'snokcode-data', version: 1, data: { profiles: { bad: { provider: 'unknown', model: 'x' } } } }, {}), /Unknown provider/);
});

test('HTTP endpoints require the dashboard token and round-trip encrypted data', async t => {
  seed();
  const app = await startDashboard({ port: 0, store: new SessionStore(join(temp, `s${Math.random()}`)) });
  t.after(() => app.close());
  const headers = { 'X-Portable-Token': app.token, 'Content-Type': 'application/json' };
  const post = (path, body = {}) => fetch(`${app.origin}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
  assert.equal((await fetch(`${app.origin}/api/data/export`)).status, 401);
  const exportedRes = await post('/api/data/export', { password: 'http-secret', ui: { theme: 'dark', palette: 'midnight' } });
  assert.equal(exportedRes.status, 200);
  const exported = await exportedRes.json();
  assert.equal(exported.encrypted, true);
  assert.ok(!JSON.stringify(exported).includes('sk-test-secret-key-123456'));
  writeJSON(CONFIG, { version: 2, active: null, profiles: {}, preferences: {} });
  const wrong = await post('/api/data/import', { payload: exported, password: 'wrong' });
  assert.equal(wrong.status, 400);
  assert.match((await wrong.json()).error, /Incorrect password/);
  const imported = await post('/api/data/import', { payload: exported, password: 'http-secret' });
  assert.equal(imported.status, 200);
  const result = await imported.json();
  assert.equal(result.config.profiles.custom.hasKey, true);
  assert.equal(result.config.profiles.custom.key, undefined);
  assert.equal(result.ui.palette, 'midnight');
  const configRes = await (await fetch(`${app.origin}/api/config`, { headers })).json();
  assert.equal(configRes.profiles.custom.key, undefined);
  assert.equal(configRes.profiles.custom.hasKey, true);
  assert.equal(readConfig().profiles.custom.key, 'sk-test-secret-key-123456');
});
