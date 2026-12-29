import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../dashboard/index.html'), js = read('../dashboard/app.js'), css = read('../dashboard/styles.css'), icons = read('../dashboard/icons.js');

test('every element id the dashboard script looks up exists in the page', () => {
  const dynamic = new Set(['dialog-confirm', 'dialog-content']); // created or filled at run time
  const used = [...js.matchAll(/\$\$?\('#([\w-]+)/g)].map(m => m[1]);
  const missing = [...new Set(used)].filter(id => !html.includes(`id="${id}"`) && !dynamic.has(id) && !js.includes(`id="${id}"`) && !js.includes(`id=\\"${id}\\"`));
  assert.deepEqual(missing, []);
});
test('every icon used in the page or script is defined', () => {
  const defined = new Set([...icons.matchAll(/['"]?([\w-]+)['"]?\s*:\s*'</g)].map(m => m[1]));
  const used = [...html.matchAll(/data-icon="([\w-]+)"/g), ...js.matchAll(/icon\('([\w-]+)'\)/g), ...js.matchAll(/icon\(`([\w-]+)`\)/g)].map(m => m[1]);
  assert.deepEqual([...new Set(used)].filter(n => !defined.has(n)), []);
  for (const os of ['windows', 'macos', 'linux']) assert.ok(defined.has(`terminal-${os}`), `terminal icon for ${os}`);
});
test('the new sections exist: hardware, Auto:FREE, models folder, multi-site search, tray, terminal, Agent Team', () => {
  for (const id of ['hardware-card', 'autofree-card', 'files-card', 'search-card', 'download-tray', 'open-terminal', 'team-card', 'catalog-card', 'skills-card']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /Snok Agent AI Team/); assert.match(html, /Under development/); assert.match(html, /قيد التطوير/);
  assert.doesNotMatch(html, /id="hf-/, 'the old Hugging Face-only card is replaced by the multi-site search');
});
test('lights are green, red and blue and the progress bar uses water colours', () => {
  assert.match(css, /\.light-ok\{background:#2ecc71/); assert.match(css, /\.light-no\{background:#ef4444/); assert.match(css, /\.light-run\{background:#3b9cff/);
  assert.match(css, /\.dl-fill\{[^}]*linear-gradient\(90deg,#22d3ee,#38bdf8/); assert.match(css, /@keyframes dl-wave/);
  assert.match(js, /LIGHT_EMOJI=\{ok:'🟢',no:'🔴',run:'🔵'/);
});
test('composer exposes deep thinking and effort controls, and Turbo replaces Unrestricted',()=>{
  for(const id of ['thinking-toggle','effort-picker','effort-menu'])assert.ok(html.includes(`id="${id}"`),id);
  for(const level of ['low','medium','high','xhigh','max'])assert.ok(html.includes(`data-effort="${level}"`),level);
  assert.match(html,/data-permission="bypassPermissions"[\s\S]*?<strong>Turbo<\/strong>/);
  assert.doesNotMatch(html,/Unrestricted/);
  assert.match(js,/thinkingEnabled/);assert.match(js,/thinking:state\.thinkingEnabled/);assert.match(js,/effort:state\.effort/);
  assert.match(css,/@keyframes turn-orb/);assert.match(css,/prefers-reduced-motion/);
  assert.match(css,/\.thinking-step\.streaming/);
});
test('composer exposes slash commands, web-search warning, resume, notifications and message actions',()=>{
  for(const id of ['capability-warning','capability-warning-text','capability-warning-continue','capability-warning-stop','slash-menu','resume','notifications','notifications-card','notifications-enabled','notification-duration','notifications-test','notification-sounds-enabled','notification-volume','notification-volume-label','notification-sound-test','notification-sound-preview','message-nav-tip','web-search-card','search-engine','searxng-url','exa-key','save-search','test-search','search-results'])assert.ok(html.includes(`id="${id}"`),id);
  assert.match(js,/SLASH_COMMANDS/);assert.match(js,/web_search_warning/);assert.match(js,/startEditUserMessage/);assert.match(js,/resumeRun/);
  assert.match(js,/token:DH_TOKEN/);assert.match(js,/token:'\/skills'/);assert.match(js,/group:'Actions'/);assert.match(js,/group:'Skills'/);
  assert.match(js,/from '\/image-enhance\.js'/);assert.match(js,/runDhEnhance/);assert.match(js,/isDhPrompt/);
  assert.match(js,/skipUserMessage:true/);assert.match(js,/message-actions/);assert.match(js,/playNotificationSound/);assert.match(js,/SOUND_CUES/);
  assert.match(css,/\.capability-warning\{/);assert.match(css,/\.slash-menu\{/);assert.match(css,/\.slash-group\{/);assert.match(css,/\.slash-group-wrap\{/);assert.match(css,/\.notifications\{/);assert.match(css,/@keyframes notification-timer/);assert.match(css,/\.message-actions\{/);assert.match(css,/\.resume-btn\{/);assert.match(css,/\.message-nav-tip\{/);
  assert.match(icons,/bell:/);
});
test('drag and drop, project actions, message jump dots, attachment previews and image editor exist',()=>{
  for(const id of ['drop-overlay','message-nav','project-menu','media-dialog','media-toolbar','media-viewbar','media-canvas-wrap','media-canvas','media-overlay','media-video','media-text','media-file','media-color','media-size','media-text-input','media-crop','media-rotate','media-undo','media-redo','media-clear','media-download','media-attach','media-save','media-zoom-out','media-zoom-range','media-zoom-label','media-zoom-in','media-zoom-fit','media-object-control','media-object-smaller','media-object-scale','media-object-scale-label','media-object-larger','media-delete-object','queued-messages','queued-list','queued-count','queued-toggle','media-close'])assert.ok(html.includes(`id="${id}"`),id);
  for(const tool of ['select','pen','text','rect','arrow','eraser','blur'])assert.ok(html.includes(`data-media-tool="${tool}"`),tool);
  for(const name of ['more','image','video','file','pen','text','crop','eraser','arrow','square','upload','rotate','blur','minus','redo','save','zoom-in','zoom-out','fit'])assert.match(icons,new RegExp(`['"]?${name}['"]?\\s*:`),name);
  assert.match(js,/addAttachmentFiles/);assert.match(js,/openMediaViewer/);assert.match(js,/mediaRotate/);assert.match(js,/mediaRedo/);assert.match(js,/compositeCanvas/);assert.match(js,/fitMediaZoom/);assert.match(js,/pixelate/);assert.match(js,/queueMessage/);assert.match(js,/renderQueuedMessages/);assert.match(js,/sendQueuedNow/);assert.match(js,/data-project-new/);assert.match(js,/projectDisplayName/);
  assert.match(css,/\.drop-overlay\{/);assert.match(css,/\.message-nav\{/);assert.match(css,/\.project-menu\{/);assert.match(css,/\.media-dialog\{/);assert.match(css,/\.media-viewbar\{/);assert.match(css,/\.attachment-preview\{/);assert.match(css,/\.queued-messages\{/);assert.match(css,/\.queued-item\{/);
});
test('writing direction is detected automatically per language and applied across the UI', () => {
  for (const id of ['prompt', 'session-search', 'media-text-input', 'workspace-picker', 'page-title', 'workspace-name', 'detail-workspace', 'account-name', 'site-query']) {
    assert.match(html, new RegExp(`id="${id}"[^>]*dir="auto"`), id);
  }
  for (const name of ['detectTextInfo', 'detectTextDirection', 'applyAutoDirection', 'stripCodeForDirection', 'isRtlCode', 'isLtrCode']) {
    assert.match(js, new RegExp(`function ${name}\\(`), name);
  }
  assert.match(js, /ignoreCode=true/);
  assert.match(js, /applyAutoDirection\(prompt,prompt\.value\)/);
  assert.match(js, /body\.querySelectorAll\('pre, code'\)\.forEach\(el=>el\.setAttribute\('dir','ltr'\)\)/);
  assert.match(js, /queued-text" dir="\$\{info\.dir\}"/);
  assert.match(js, /applyAutoDirection\(tip,text\)/);
  assert.match(js, /applyAutoDirection\(textEl,event\.text\)/);
  assert.match(css, /\.composer textarea\{text-align:start\}/);
  assert.match(css, /\.composer textarea\[dir="rtl"\]\{text-align:right\}/);
  assert.match(css, /\.message-body\[dir="rtl"\]/);
  assert.match(css, /\.message-body pre\{[^}]*direction:ltr/);
  assert.match(css, /\.message-body code\{[^}]*unicode-bidi:isolate/);
  assert.match(css, /\.queued-text\[dir="rtl"\]/);
  assert.match(css, /\.message-nav-tip\[dir="rtl"\]/);
  assert.match(css, /\.thinking-step>div\[dir="rtl"\]/);
});
test('composer has a separate AI provider picker that filters the model list by provider', () => {
  for (const id of ['composer-provider', 'composer-provider-menu', 'composer-provider-label', 'composer-model', 'composer-model-menu', 'composer-model-label']) assert.ok(html.includes(`id="${id}"`), id);
  for (const name of ['selectComposerProvider', 'ensureProviderModels', 'openProviderMenu', 'closeProviderMenu', 'selectedComposerProfile']) assert.match(js, new RegExp(`(?:async )?function ${name}\\(`), name);
  assert.match(js, /api\('\/api\/models',\{profileId\}\)/);
  assert.match(js, /data-profile-id=/);
  assert.match(js, /data-refresh-models/);
  assert.match(js, /discoveredFreeModelIds/);
  assert.match(js, /Free models/);
  assert.match(js, /composer-model-free-tag/);
  assert.match(js, /autoDiscoverFreeModelsForSettings/);
  assert.match(js, /freeOnly:true/);
  assert.match(css, /\.composer-provider-control\{/);
  assert.match(css, /\.composer-provider-menu\{/);
  assert.match(css, /\.composer-model-option-meta\{/);
  assert.match(css, /\.composer-model-free-tag\{/);
  assert.match(css, /\.model-free-tag\{/);
  assert.match(css, /\.composer-model-refresh\{/);
});
test('settings includes Data Manager with import/export and optional password encryption', () => {
  for (const id of ['data-manager-card', 'data-manager-summary', 'data-export-encrypt', 'data-export-password-field', 'data-export-password', 'data-export-btn', 'data-export-status', 'data-import-file', 'data-import-password', 'data-import-mode', 'data-import-btn', 'data-import-status']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(js, /\/api\/data\/export/);
  assert.match(js, /\/api\/data\/import/);
  assert.match(js, /renderDataManagerSummary/);
  assert.match(js, /dataManagerUiState/);
  assert.match(css, /\.data-manager-grid\{/);
  assert.match(css, /\.data-manager-section\{/);
});
test('the root of the project holds only the launchers and the markdown files; everything else is in SnokCode', () => {
  const root = new URL('../../', import.meta.url);
  const entries = readdirSyncSafe(root).filter(n => !n.startsWith('.'));
  assert.deepEqual(entries.sort(), ['CHANGELOG.md', 'LICENSE', 'README.md', 'RESUME.bat', 'START.bat', 'SnokCode', 'resume.sh', 'start.sh'].sort());
});
import { readdirSync } from 'node:fs';
function readdirSyncSafe(url) { try { return readdirSync(url); } catch { return []; } }
