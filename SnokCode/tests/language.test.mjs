import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const temp = mkdtempSync(join(tmpdir(), 'snokcode-language-tests-'));
process.env.PORTABLE_AI_DATA_DIR = join(temp, 'data');

const { detectLanguage, responseLanguageInstruction } = await import('../lib/language.mjs');
const { saveProfile, readConfig } = await import('../lib/config.mjs');
const { PROVIDERS } = await import('../lib/providers.mjs');
const { SessionStore } = await import('../lib/sessions.mjs');
const { AgentManager } = await import('../lib/agent.mjs');
const free = await import('../lib/autofree.mjs');
const skills = await import('../lib/skills.mjs');

test.after(() => rmSync(temp, { recursive: true, force: true }));

test('detectLanguage identifies RTL languages and direction', () => {
  assert.deepEqual(detectLanguage('لم يعجبني التصميم فيه الكثير من الأخطاء أصلحها'), { code: 'ar', name: 'Arabic', dir: 'rtl', detected: true });
  assert.deepEqual(detectLanguage('أصلح مشكلة in the UI في app.js'), { code: 'ar', name: 'Arabic', dir: 'rtl', detected: true });
  assert.equal(detectLanguage('سلام این طراحی را درست کن').code, 'fa');
  assert.equal(detectLanguage('سلام این طراحی را درست کن').dir, 'rtl');
  assert.equal(detectLanguage('یہ ڈیزائن ٹھیک کریں').code, 'ur');
  assert.equal(detectLanguage('תקן את העיצוב בבקשה').code, 'he');
  assert.equal(detectLanguage('תקן את העיצוב בבקשה').dir, 'rtl');
});

test('detectLanguage identifies LTR languages and ignores code-only text', () => {
  assert.deepEqual(detectLanguage('Fix the layout bugs in the dashboard'), { code: 'en', name: 'English', dir: 'ltr', detected: true });
  assert.equal(detectLanguage('Bonjour').code, 'fr');
  assert.equal(detectLanguage('Bonjour, pouvez-vous corriger les erreurs dans cette page pour moi ?').code, 'fr');
  assert.equal(detectLanguage('Hallo, bitte korrigiere die Fehler in der Datei und danke').code, 'de');
  assert.equal(detectLanguage('Hola, por favor corrige los errores en esta página gracias').code, 'es');
  assert.equal(detectLanguage('Olá, por favor corrija os erros na página obrigado').code, 'pt');
  assert.equal(detectLanguage('Ciao, per favore correggi gli errori in questa pagina grazie').code, 'it');
  assert.equal(detectLanguage('Исправь ошибки в дизайне пожалуйста').code, 'ru');
  assert.equal(detectLanguage('Виправ будь ласка помилки в дизайні').code, 'uk');
  assert.equal(detectLanguage('デザインのエラーを修正してください').code, 'ja');
  assert.equal(detectLanguage('请修复界面中的错误').code, 'zh');
  assert.equal(detectLanguage('디자인 오류를 수정해 주세요').code, 'ko');
  assert.equal(detectLanguage('कृपया डिज़ाइन की गलतियाँ ठीक करें').code, 'hi');
  assert.equal(detectLanguage('```js\nconst x = 1;\n```').detected, false);
  assert.equal(detectLanguage('').detected, false);
  assert.equal(detectLanguage('123 !!!').detected, false);
});

test('responseLanguageInstruction matches the latest user language and falls back to session history', () => {
  const arabic = responseLanguageInstruction('لم يعجبني التصميم فيه الكثير من الأخطاء أصلحها');
  assert.match(arabic, /same language/i);
  assert.match(arabic, /written in Arabic \(ar\)/);
  assert.match(arabic, /Reply in Arabic/);
  assert.match(arabic, /Do not answer in a different language/);

  const english = responseLanguageInstruction('Fix the layout bugs');
  assert.match(english, /written in English \(en\)/);
  assert.match(english, /Reply in English/);

  const generic = responseLanguageInstruction('');
  assert.match(generic, /same language/i);
  assert.match(generic, /Match the user's language automatically/);
  assert.doesNotMatch(generic, /written in/);

  const session = { messages: [
    { role: 'user', content: 'أصلح التصميم الآن' },
    { role: 'assistant', content: 'Done.' }
  ] };
  assert.match(responseLanguageInstruction('', session), /written in Arabic \(ar\)/);
  assert.match(responseLanguageInstruction('```js\nconst x = 1;\n```', session), /written in Arabic \(ar\)/);
  assert.match(responseLanguageInstruction('/snok-designer-v1', session), /written in Arabic \(ar\)/);
  assert.match(responseLanguageInstruction('/snok-designer-v1 أصلح التصميم', session), /written in Arabic \(ar\)/);
  assert.match(responseLanguageInstruction('/DH', session), /written in Arabic \(ar\)/);
  assert.match(responseLanguageInstruction('/DH أصلح الألوان', session), /written in Arabic \(ar\)/);
  assert.match(responseLanguageInstruction('Fix the layout', session), /written in English \(en\)/);
  assert.match(responseLanguageInstruction('/snok-designer-v1 Fix the layout', session), /written in English \(en\)/);
  assert.match(responseLanguageInstruction('أصلح التصميم', { messages: [{ role: 'user', content: 'Fix the layout' }] }), /written in Arabic \(ar\)/);
});

test('the agent injects the detected response language into the system prompt', async () => {
  saveProfile({ provider: 'lmstudio', model: 'm', auth: 'api', baseUrl: PROVIDERS.lmstudio.baseUrl, key: 'not-a-real-key' });
  const store = new SessionStore(join(temp, 'sessions'));
  const seen = [];
  const manager = new AgentManager(store, {
    executable: () => '/fixture/claude',
    sdkLoader: async () => ({
      query: ({ prompt, options }) => (async function* () {
        seen.push({ prompt, options });
        yield { type: 'result', is_error: false };
      })()
    })
  });
  const profile = readConfig().profiles.lmstudio;
  const s = store.create({ workspace: temp, profile, trusted: true });
  await (await manager.start(s.id, 'لم يعجبني التصميم فيه الكثير من الأخطاء أصلحها')).promise;
  assert.equal(seen[0].options.systemPrompt.preset, 'claude_code');
  assert.match(seen[0].options.systemPrompt.append, /same language/i);
  assert.match(seen[0].options.systemPrompt.append, /written in Arabic \(ar\)/);
  if (skills.skillsPrompt().append) {
    assert.ok(seen[0].options.systemPrompt.append.indexOf('written in Arabic') > seen[0].options.systemPrompt.append.indexOf('snok-designer-v1'), 'language instruction follows skills');
  }

  await (await manager.start(s.id, 'Fix the layout bugs in the dashboard')).promise;
  assert.match(seen[1].options.systemPrompt.append, /written in English \(en\)/);

  const s2 = store.create({ workspace: temp, profile, trusted: true });
  await (await manager.start(s2.id, 'أصلح التصميم')).promise;
  await (await manager.start(s2.id, 'Continue from where you stopped. Do not repeat completed work; finish the remaining task.', { skipUserMessage: true, resume: true })).promise;
  assert.match(seen[3].options.systemPrompt.append, /written in Arabic \(ar\)/);
  assert.match(seen[3].prompt, /Continue from where you stopped/);

  const s3 = store.create({ workspace: temp, profile, trusted: true });
  await (await manager.start(s3.id, 'Fix the layout')).promise;
  await (await manager.start(s3.id, 'أصلح التصميم الآن', { skipUserMessage: true, resume: false })).promise;
  assert.match(seen[5].options.systemPrompt.append, /written in Arabic \(ar\)/);
});

test('Auto:FREE turns also receive the detected response language', async () => {
  saveProfile({ provider: 'groq', model: 'x', auth: 'api', key: 'not-a-real-key' });
  saveProfile({ provider: 'autofree', model: 'auto', auth: 'api' });
  free.saveState({ version: 1, updated: 'x', manual: true, cooldowns: {}, models: [
    { provider: 'groq', model: 'free-arabic', kind: 'tier', enabled: true, score: 9 }
  ] });
  const store = new SessionStore(join(temp, 'auto-sessions'));
  const seen = [];
  const manager = new AgentManager(store, {
    executable: () => '/fixture/claude',
    discover: async () => {},
    sdkLoader: async () => ({
      query: ({ options }) => (async function* () {
        seen.push(options);
        yield { type: 'result', is_error: false };
      })()
    })
  });
  const s = store.create({ workspace: temp, profile: readConfig().profiles.autofree, trusted: true });
  await (await manager.start(s.id, 'أصلح التصميم')).promise;
  assert.match(seen[0].systemPrompt.append, /written in Arabic \(ar\)/);
});
