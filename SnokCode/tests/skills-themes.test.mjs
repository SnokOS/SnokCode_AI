import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const temp = mkdtempSync(join(tmpdir(), 'snokcode-skills-tests-'));
process.env.PORTABLE_AI_DATA_DIR = join(temp, 'data');
const skills = await import('../lib/skills.mjs');
const { saveProfile, readConfig } = await import('../lib/config.mjs');
const { PROVIDERS } = await import('../lib/providers.mjs');
const { SessionStore } = await import('../lib/sessions.mjs');
const { AgentManager } = await import('../lib/agent.mjs');
const { startDashboard } = await import('../dashboard/server.mjs');
const { CATALOG, CATALOG_TOTAL_GB, catalogModelName } = await import('../lib/model-catalog.mjs');
const { validRepoId } = await import('../lib/huggingface.mjs');
test.after(() => rmSync(temp, { recursive: true, force: true }));

const only = ids => { for (const s of skills.publicSkills()) skills.setSkillEnabled(s.id, ids.includes(s.id)); };
const addUserSkill = (id, text) => { const dir = join(temp, 'data', 'skills', id); mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, 'SKILL.md'), text); };

test('frontmatter parser handles quoted, plain and folded descriptions', () => {
  assert.deepEqual(skills.parseFrontmatter('---\nname: a\ndescription: "Say \\"hi\\" now"\n---\nbody'), { name: 'a', description: 'Say "hi" now' });
  assert.equal(skills.parseFrontmatter('---\nname: b\ndescription: plain text: with colon\n---').description, 'plain text: with colon');
  assert.equal(skills.parseFrontmatter('---\nname: c\ndescription: >\n  folded line one\n  line two\n---').description, 'folded line one line two');
  assert.deepEqual(skills.parseFrontmatter('no frontmatter'), {});
});
test('snok-designer-v1 ships built in and is enabled by default', () => {
  const skill = skills.publicSkills().find(s => s.id === 'snok-designer-v1');
  assert.ok(skill); assert.equal(skill.enabled, true); assert.equal(skill.source, 'bundled'); assert.match(skill.description, /Snok/);
  assert.equal(skill.folder, undefined); assert.equal(skill.file, undefined, 'absolute paths are not sent to the browser');
});
test('hallmark ships built in with 50 themes, working scripts and responsive review support', () => {
  const skill = skills.publicSkills().find(s => s.id === 'hallmark');
  assert.ok(skill); assert.equal(skill.enabled, true); assert.equal(skill.source, 'bundled'); assert.match(skill.description, /Hallmark/);
  const dir = fileURLToPath(new URL('../skills/hallmark', import.meta.url));
  assert.match(readFileSync(join(dir, 'SKILL.md'), 'utf8'), /## The Floor/);
  const themesDir = join(dir, 'references', 'themes');
  const themeFiles = readdirSync(themesDir).filter(f => f.endsWith('.md') && f !== 'README.md');
  const themeImages = readdirSync(themesDir).filter(f => f.endsWith('.jpg'));
  assert.equal(themeFiles.length, 50); assert.equal(themeImages.length, 50);
  const index = JSON.parse(readFileSync(join(themesDir, 'index.json'), 'utf8'));
  assert.equal(index.themes.length, 50);
  assert.ok(index.themes.some(t => t.slug === 'cobalt') && index.themes.some(t => t.slug === 'werkstatt'));
  const list = spawnSync(process.execPath, [join(dir, 'scripts', 'theme.mjs'), 'list'], { encoding: 'utf8' });
  assert.equal(list.status, 0, list.stderr); assert.match(list.stdout, /Almanac/); assert.match(list.stdout, /Werkstatt/);
  const deal = spawnSync(process.execPath, [join(dir, 'scripts', 'theme.mjs'), 'deal', '--genre', 'modern-minimal', '--prompt', 'landing page for a developer API', '--log', join(temp, 'deal-log.json')], { encoding: 'utf8' });
  assert.equal(deal.status, 0, deal.stderr); assert.match(deal.stdout, /^deal:/m); assert.match(deal.stdout, /Cobalt|Console|Lumen/);
  assert.ok(existsSync(join(dir, 'scripts', 'sloplint.mjs'))); assert.ok(existsSync(join(dir, 'scripts', 'sloplint-render.mjs')));
  assert.ok(existsSync(join(dir, 'node_modules', 'puppeteer-core', 'package.json')), 'puppeteer-core is bundled so --render works offline');
  const prompt = skills.skillsPrompt();
  assert.match(prompt.append, /hallmark: .*Never use it on an existing design/);
  const expanded = skills.expandSlashCommand('/hallmark build a landing page');
  assert.match(expanded, /skills\/hallmark\/SKILL\.md/); assert.match(expanded, /build a landing page/);
});
test('user skills are discovered; toggles persist; bad input is rejected', () => {
  addUserSkill('my-notes', '---\nname: my-notes\ndescription: Use for meeting notes.\n---\n# Notes');
  addUserSkill('no-skill-file-here', '');
  mkdirSync(join(temp, 'data', 'skills', 'empty-folder'), { recursive: true });
  let list = skills.publicSkills();
  assert.equal(list.find(s => s.id === 'my-notes').source, 'user'); assert.ok(!list.some(s => s.id === 'empty-folder')); assert.ok(!list.some(s => s.id === 'no-skill-file-here'), 'a SKILL.md without a description is ignored');
  list = skills.setSkillEnabled('my-notes', false);
  assert.equal(list.find(s => s.id === 'my-notes').enabled, false); assert.equal(list.find(s => s.id === 'snok-designer-v1').enabled, true);
  assert.equal(JSON.parse(readFileSync(join(temp, 'data', 'settings.json'), 'utf8')).preferences.skills['my-notes'], false);
  assert.throws(() => skills.setSkillEnabled('missing', true), /Unknown skill/);
  assert.throws(() => skills.setSkillEnabled('../etc', true), /Unknown skill/);
  assert.throws(() => skills.setSkillEnabled('my-notes', 'yes'), /true or false/);
  saveProfile({ provider: 'custom', model: 'm', auth: 'api', baseUrl: 'http://127.0.0.1:9099/v1', key: 'not-a-real-key' });
  assert.equal(readConfig().preferences.skills['my-notes'], false, 'saving a provider keeps skill switches');
  skills.setSkillEnabled('my-notes', true);
});
test('only enabled skills are announced to the agent', () => {
  only(['snok-designer-v1', 'my-notes']);
  let prompt = skills.skillsPrompt();
  assert.match(prompt.append, /snok-designer-v1/); assert.match(prompt.append, /my-notes/); assert.match(prompt.append, /SKILL\.md/); assert.equal(prompt.dirs.length, 2);
  skills.setSkillEnabled('my-notes', false); prompt = skills.skillsPrompt();
  assert.doesNotMatch(prompt.append, /my-notes/); assert.equal(prompt.dirs.length, 1);
  skills.setSkillEnabled('snok-designer-v1', false); assert.deepEqual(skills.skillsPrompt(), { append: '', dirs: [] });
  only(skills.publicSkills().map(s => s.id).filter(id => id !== 'my-notes'));
});
test('the skills list sent with every request stays small', () => {
  only(skills.publicSkills().map(s => s.id).filter(id => id !== 'my-notes'));
  const { append } = skills.skillsPrompt(); assert.ok(skills.publicSkills().length >= 22); assert.ok(append.length < 6500, `skills prompt is ${append.length} characters`);
});
test('the agent receives enabled skills in its system prompt and may read their folders', async () => {
  only(['snok-designer-v1']);
  saveProfile({ provider: 'lmstudio', model: 'm', auth: 'api', baseUrl: PROVIDERS.lmstudio.baseUrl, key: 'not-a-real-key' });
  const p = readConfig().profiles.lmstudio, store = new SessionStore(join(temp, 'sessions')), s = store.create({ workspace: temp, profile: p, trusted: true }), seen = [];
  const manager = new AgentManager(store, { executable: () => '/fixture/claude', sdkLoader: async () => ({ query: ({ options }) => (async function* () { seen.push(options); yield { type: 'result', is_error: false }; })() }) });
  await (await manager.start(s.id, 'hello')).promise;
  assert.equal(seen[0].systemPrompt.preset, 'claude_code'); assert.match(seen[0].systemPrompt.append, /snok-designer-v1/); assert.match(seen[0].systemPrompt.append, /same language/i); assert.ok(seen[0].additionalDirectories.some(d => d.endsWith('skills')));
  only([]);
  await (await manager.start(s.id, 'again')).promise;
  assert.match(seen[1].systemPrompt.append, /same language/i); assert.doesNotMatch(seen[1].systemPrompt.append, /snok-designer-v1/); assert.equal(seen[1].additionalDirectories, undefined);
  only(skills.publicSkills().map(s => s.id));
});
test('expandSlashCommand expands /DH and enabled skills case-insensitively', () => {
  only([]);
  const dh = skills.expandSlashCommand('/DH');
  assert.match(dh, /\/DH/);
  assert.match(dh, /facial features/i);
  assert.match(dh, /unchanged/i);
  const dhTask = skills.expandSlashCommand('/dh أصلح الألوان وأجعل الصورة أوضح');
  assert.match(dhTask, /facial features/i);
  assert.match(dhTask, /أصلح الألوان وأجعل الصورة أوضح/);
  only(['snok-designer-v1']);
  const skill = skills.expandSlashCommand('/Snok-Designer-V1 fix layout');
  assert.match(skill, /snok-designer-v1/);
  assert.match(skill, /fix layout/);
  assert.equal(skills.expandSlashCommand('/unknown-skill'), '/unknown-skill');
  only(skills.publicSkills().map(s => s.id));
});
test('dashboard serves skills, the model catalog and the SnokOS logo', async t => {
  const app = await startDashboard({ port: 0, store: new SessionStore(join(temp, 'http-sessions')) }); t.after(() => app.close());
  const h = { 'X-Portable-Token': app.token, 'Content-Type': 'application/json' };
  assert.equal((await fetch(`${app.origin}/api/skills`)).status, 401);
  const list = (await (await fetch(`${app.origin}/api/skills`, { headers: h })).json()).skills;
  assert.ok(list.find(s => s.id === 'snok-designer-v1').enabled);
  assert.ok(list.find(s => s.id === 'hallmark').enabled);
  const off = await fetch(`${app.origin}/api/skills`, { method: 'POST', headers: h, body: JSON.stringify({ id: 'snok-designer-v1', enabled: false }) });
  assert.equal((await off.json()).skills.find(s => s.id === 'snok-designer-v1').enabled, false);
  assert.equal((await fetch(`${app.origin}/api/skills`, { method: 'POST', headers: h, body: JSON.stringify({ id: 'nope', enabled: true }) })).status, 400);
  await fetch(`${app.origin}/api/skills`, { method: 'POST', headers: h, body: JSON.stringify({ id: 'snok-designer-v1', enabled: true }) });
  const catalog = await (await fetch(`${app.origin}/api/catalog`, { headers: h })).json();
  assert.deepEqual(catalog.models.map(m => m.role), ['text', 'vision', 'audio', 'decision']); assert.equal(catalog.totalGB, 4.9);
  const logo = await fetch(`${app.origin}/logo.png`); assert.equal(logo.status, 200); assert.equal(logo.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await logo.arrayBuffer()), readFileSync(new URL('../dashboard/assets/SnokOS.png', import.meta.url)));
  assert.match(await (await fetch(app.origin)).text(), /src="\/logo\.png"/);
  const enhancer = await fetch(`${app.origin}/image-enhance.js`);
  assert.equal(enhancer.status, 200);
  assert.match(await enhancer.text(), /export async function enhanceImageFile/);
});
test('model catalog entries are valid Ollama pulls', () => {
  assert.equal(CATALOG.length, 4); assert.equal(CATALOG_TOTAL_GB, 4.9);
  for (const m of CATALOG) { assert.ok(validRepoId(m.repo), m.repo); assert.match(catalogModelName(m), /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,180}$/); assert.match(m.file, /\.gguf$/); assert.ok(m.sizeGB > 1 && m.sizeGB < 2); }
  assert.deepEqual(CATALOG.map(m => m.file), ['LFM3-1.7B-Q4_K_M.gguf', 'LFM3-VL-2B-QAD-Q4_0.gguf', 'LFM3-Audio-2B-Q4_K_M.gguf', 'd1-2B-Q4_K_M.gguf']);
  assert.deepEqual(CATALOG.filter(m => m.mmproj).map(m => m.role), ['vision', 'audio']);
});
test('themes: six palettes with dark and light variants, snok-designer follows the skill tokens', () => {
  const css = readFileSync(new URL('../dashboard/styles.css', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../dashboard/app.js', import.meta.url), 'utf8');
  for (const id of ['ocean', 'forest', 'sunset', 'rose', 'midnight', 'snok-designer']) {
    assert.ok(css.includes(`[data-palette=${id}][data-theme=dark]{`), `${id} dark`); assert.ok(css.includes(`[data-palette=${id}][data-theme=light]{`), `${id} light`); assert.ok(js.includes(`id:'${id}'`), `${id} listed in settings`);
  }
  const spec = readFileSync(new URL('../skills/snok-designer-v1/references/design-spec.md', import.meta.url), 'utf8').toUpperCase();
  const block = css.match(/\[data-palette=snok-designer\]\[data-theme=dark\]\{([^}]*)\}/)[1].toUpperCase();
  for (const hex of block.match(/#[0-9A-F]{6}/g).filter(h => h !== '#1B2A55' && h !== '#1A1F2B')) assert.ok(spec.includes(hex), `${hex} comes from design-spec.md`);
});
