import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, copyFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DATA, CONFIG } from './paths.mjs';
import { PROVIDERS } from './providers.mjs';

const PROFILE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const PERMISSION_MODES = ['default', 'acceptEdits', 'bypassPermissions'];
export const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
export const SEARCH_ENGINES = ['auto', 'anthropic', 'openrouter', 'exa', 'duckduckgo', 'searxng'];
export const DEFAULT_NOTIFICATION_DURATION_MS = 5000;
export const DEFAULT_NOTIFICATION_VOLUME = 70;

export function writeJSON(path, value) {
  const temp = `${path}.${randomUUID()}.tmp`;
  writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
  renameSync(temp, path);
  if (process.platform !== 'win32') chmodSync(path, 0o600);
}
export function parseLegacy(raw) {
  return Object.fromEntries(raw.split(/\r?\n/).filter(l => l.trim() && !l.trim().startsWith('#') && l.includes('=')).map(l => {
    const n = l.indexOf('='); return [l.slice(0,n).trim(), l.slice(n+1).trim()];
  }));
}
export function migrateLegacy(env) {
  const url = env.OPENAI_BASE_URL || '';
  let provider = env.AI_PROVIDER;
  if (provider === 'openai') {
    provider = url.includes('openrouter.ai') ? 'openrouter' : url.includes('nvidia.com') ? 'nvidia' : url.includes('deepseek.com') ? 'deepseek' : url.includes(':1234') ? 'lmstudio' : url.includes('api.openai.com') || !url ? 'openai' : 'custom';
  }
  if (!PROVIDERS[provider]) return null;
  const p = PROVIDERS[provider];
  let baseUrl=env.ANTHROPIC_BASE_URL||url||p.baseUrl;
  if(provider==='openrouter'&&baseUrl==='https://openrouter.ai/api/v1')baseUrl=p.baseUrl;
  if(provider==='deepseek'&&/^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/.test(baseUrl))baseUrl=p.baseUrl;
  if(['lmstudio','ollama'].includes(provider))baseUrl=baseUrl.replace(/\/v1\/?$/,'');
  return { provider, auth: 'api', model: env.AI_DISPLAY_MODEL || env.OPENAI_MODEL || env.GEMINI_MODEL || env.OLLAMA_MODEL || '',
    baseUrl,
    key: env.ANTHROPIC_API_KEY || env.OPENAI_API_KEY || env.GEMINI_API_KEY || '' };
}

export function cleanModel(value) {
  const model = String(value ?? '').trim();
  if (!model || model.length > 250 || /[\r\n\0]/.test(model)) throw new Error('Enter a valid model identifier');
  return model;
}
export function normalizeModels(value) {
  const models = [];
  const add = raw => {
    const text = String(raw ?? '').trim();
    if (!text) return;
    if (text.length > 250 || /[\r\n\0]/.test(text)) throw new Error('Enter a valid model identifier');
    if (!models.includes(text)) models.push(text);
  };
  if (Array.isArray(value)) for (const item of value) add(item);
  else if (typeof value === 'string') for (const item of value.split(/[\n,]+/)) add(item);
  else if (value !== undefined && value !== null) throw new Error('Invalid model list');
  return models;
}
function profileNameFor(id, baseProvider, profile) {
  const preset = PROVIDERS[baseProvider] || {};
  const raw = String(profile?.name ?? '').trim();
  if (raw) {
    if (raw.length > 80 || /[\r\n\0]/.test(raw)) throw new Error('Enter a valid account name');
    return raw;
  }
  if (id === baseProvider) return preset.name || id;
  const suffix = id.startsWith(`${baseProvider}-`) ? id.slice(baseProvider.length + 1) : id;
  return `${preset.name || baseProvider} ${suffix}`;
}
function normalizeProfile(id, profile) {
  const baseProvider = PROVIDERS[profile?.provider] ? profile.provider : (PROVIDERS[id] ? id : profile?.provider || id);
  const preset = PROVIDERS[baseProvider] || {};
  const model = String(profile?.model || '').trim();
  let models = [];
  try { models = normalizeModels(profile?.models); } catch { models = []; }
  if (model && !models.includes(model)) models.unshift(model);
  const normalized = { ...profile, id, provider: baseProvider };
  if (!normalized.name) normalized.name = preset.name || id;
  if (models.length) normalized.models = models;
  return normalized;
}
export function nextProfileId(baseProvider, config) {
  if (!config.profiles[baseProvider]) return baseProvider;
  for (let n = 2; n < 10000; n++) {
    const candidate = `${baseProvider}-${n}`;
    if (!config.profiles[candidate]) return candidate;
  }
  throw new Error('Too many accounts for this provider');
}
export function readConfig() {
  mkdirSync(DATA, { recursive: true, mode: 0o700 });
  if (existsSync(CONFIG)) {
    try {
      const parsed = JSON.parse(readFileSync(CONFIG, 'utf8'));
      if (parsed && typeof parsed === 'object' && parsed.profiles && typeof parsed.profiles === 'object') {
        parsed.profiles = Object.fromEntries(Object.entries(parsed.profiles).map(([id, profile]) => [id, normalizeProfile(id, profile)]));
        parsed.preferences = parsed.preferences && typeof parsed.preferences === 'object' && !Array.isArray(parsed.preferences) ? parsed.preferences : {};
        return parsed;
      }
      throw new Error('Unexpected settings structure');
    } catch {
      // A corrupt settings file (interrupted write, manual edit) must not lock the user out of the dashboard.
      // Keep the damaged copy for recovery and start from empty settings.
      try { renameSync(CONFIG, `${CONFIG}.corrupt-${Date.now()}`); } catch {}
      return { version: 2, active: null, profiles: {}, preferences: {} };
    }
  }
  const old = join(DATA, 'ai_settings.env');
  const config = { version: 2, active: null, profiles: {}, preferences: {} };
  if (existsSync(old)) {
    copyFileSync(old, `${old}.pre-claude-code.bak`);
    if (process.platform !== 'win32') chmodSync(`${old}.pre-claude-code.bak`, 0o600);
    const profile = migrateLegacy(parseLegacy(readFileSync(old, 'utf8')));
    if (profile) { config.active = profile.provider; config.profiles[profile.provider] = normalizeProfile(profile.provider, profile); }
    config.migrated = true;
    writeJSON(CONFIG, config);
  }
  return config;
}
export function saveProfile(input) {
  if (!input || typeof input !== 'object') throw new Error('Invalid provider settings');
  const config = readConfig();
  let baseProvider, existingId = null;
  if (PROVIDERS[input.provider]) baseProvider = input.provider;
  else if (config.profiles[input.provider]) { existingId = input.provider; baseProvider = config.profiles[input.provider].provider || input.provider; }
  else if (input.providerType && PROVIDERS[input.providerType]) baseProvider = input.providerType;
  if (!baseProvider || !PROVIDERS[baseProvider]) throw new Error('Unknown provider');
  const preset = PROVIDERS[baseProvider];
  const requestedId = String(input.profileId || input.id || '').trim().toLowerCase();
  const createNew = input.newAccount === true || input.createNew === true;
  let targetId;
  if (createNew) {
    if (requestedId && PROFILE_ID_RE.test(requestedId) && !config.profiles[requestedId]) targetId = requestedId;
    else targetId = nextProfileId(baseProvider, config);
  } else if (requestedId) {
    if (!PROFILE_ID_RE.test(requestedId)) throw new Error('Invalid account identifier');
    targetId = requestedId;
  } else if (existingId) targetId = existingId;
  else targetId = baseProvider;
  const old = config.profiles[targetId] || {};
  const auth = baseProvider === 'anthropic' && input.auth === 'login' ? 'login' : 'api';
  let models = input.models === undefined
    ? (Array.isArray(old.models) ? normalizeModels(old.models) : [])
    : normalizeModels(input.models);
  const modelInput = String(input.model || '').trim();
  const model = modelInput || models[0] || '';
  if (!model || model.length > 250 || /[\r\n\0]/.test(model)) throw new Error('Enter a valid model identifier');
  if (!models.includes(model)) models.unshift(model);
  models = normalizeModels(models);
  const rawContext=input.contextWindow===undefined?old.contextWindow:input.contextWindow;let contextWindow;
  if(rawContext!==undefined&&rawContext!==null&&String(rawContext).trim()!==''){contextWindow=Number(rawContext);if(!Number.isSafeInteger(contextWindow)||contextWindow<1024||contextWindow>100000000)throw new Error('Context window must be between 1,024 and 100,000,000 tokens');}
  let baseUrl = validateBaseURL(input.baseUrl || old.baseUrl || preset.baseUrl);
  if(baseProvider==='openrouter'&&baseUrl==='https://openrouter.ai/api/v1')baseUrl=PROVIDERS.openrouter.baseUrl;
  if (auth === 'login' && baseUrl !== PROVIDERS.anthropic.baseUrl) throw new Error('Account login is only allowed with Anthropic');
  const key = input.key === undefined ? old.key || '' : String(input.key);
  if (/[\r\n\0]/.test(key)) throw new Error('Invalid credential');
  if (auth === 'api' && !preset.local && !key && baseProvider !== 'custom') throw new Error('An API credential is required');
  const adapter = input.adapter === undefined ? old.adapter || 'builtin' : String(input.adapter);
  if (!['builtin', 'external', 'responses'].includes(adapter)) throw new Error('Unknown adapter choice');
  if (adapter !== 'builtin' && preset.transport !== 'openai') throw new Error('This adapter is only available for OpenAI-compatible providers');
  const toolFormat = input.toolFormat === undefined ? old.toolFormat || 'native' : String(input.toolFormat);
  if (!['native', 'xml'].includes(toolFormat)) throw new Error('Unknown tool format');
  const rawAliases = input.modelAliases === undefined ? old.modelAliases || {} : input.modelAliases || {};
  if (typeof rawAliases !== 'object' || Array.isArray(rawAliases)) throw new Error('Invalid model aliases');
  const modelAliases = {};
  for (const tier of ['opus', 'sonnet', 'haiku']) {
    if (rawAliases[tier] === undefined || rawAliases[tier] === null || String(rawAliases[tier]).trim() === '') continue;
    const alias = String(rawAliases[tier]).trim();
    if (alias.length > 250 || /[\r\n\0]/.test(alias)) throw new Error('Enter a valid model identifier');
    modelAliases[tier] = alias;
  }
  const name = profileNameFor(targetId, baseProvider, { name: input.name === undefined ? old.name : input.name });
  config.profiles[targetId] = { id: targetId, provider: baseProvider, name, auth, model, models, ...(contextWindow?{contextWindow}:{}), baseUrl, key: auth === 'login' ? '' : key, adapter, toolFormat, ...(Object.keys(modelAliases).length ? { modelAliases } : {}) };
  config.active = targetId;
  writeJSON(CONFIG, config);
  return publicConfig(config);
}
export function deleteProfile(profileId) {
  const config = readConfig();
  const id = String(profileId || '');
  if (!config.profiles[id]) throw new Error('Profile not found');
  delete config.profiles[id];
  if (config.active === id) {
    const next = Object.keys(config.profiles).find(key => config.profiles[key].auth !== 'login') || Object.keys(config.profiles)[0] || null;
    config.active = next;
  }
  writeJSON(CONFIG, config);
  return publicConfig(config);
}
export function activateProfile(provider) {
  const config = readConfig();
  const id = String(provider || '');
  const profile = config.profiles[id];
  if (!profile) {
    if (PROVIDERS[id]) throw new Error('Configure this provider before selecting it');
    throw new Error('Unknown provider');
  }
  if (profile.auth === 'login') throw new Error('Account login profiles are terminal-only. Use an API credential in the dashboard.');
  config.active = id;
  writeJSON(CONFIG, config);
  return publicConfig(config);
}
export function validateBaseURL(value) {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Use an HTTP(S) base URL without credentials, query, or fragment');
  if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('Remote endpoints require HTTPS');
  return url.href.replace(/\/+$/, '');
}
export function publicPreferences(config = readConfig()) {
  const raw = config?.preferences && typeof config.preferences === 'object' && !Array.isArray(config.preferences) ? config.preferences : {};
  const engine = String(raw.webSearchEngine || '').toLowerCase();
  const duration = Number(raw.notificationDurationMs);
  const volume = Number(raw.notificationVolume);
  return {
    ...raw,
    permissionMode: PERMISSION_MODES.includes(raw.permissionMode) ? raw.permissionMode : 'default',
    thinking: raw.thinking === true,
    effort: EFFORT_LEVELS.includes(raw.effort) ? raw.effort : 'medium',
    webSearchEngine: SEARCH_ENGINES.includes(engine) ? engine : 'auto',
    searxngUrl: typeof raw.searxngUrl === 'string' ? raw.searxngUrl : '',
    exaApiKey: '',
    hasExaKey: typeof raw.exaApiKey === 'string' && raw.exaApiKey.length > 0,
    notificationsEnabled: raw.notificationsEnabled !== false,
    notificationDurationMs: Number.isSafeInteger(duration) && duration >= 1000 && duration <= 60000 ? duration : DEFAULT_NOTIFICATION_DURATION_MS,
    notificationSoundsEnabled: raw.notificationSoundsEnabled !== false,
    notificationVolume: Number.isSafeInteger(volume) && volume >= 0 && volume <= 100 ? volume : DEFAULT_NOTIFICATION_VOLUME
  };
}
export function savePreferences(patch = {}) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Invalid preferences');
  const config = readConfig();
  const current = config.preferences && typeof config.preferences === 'object' && !Array.isArray(config.preferences) ? { ...config.preferences } : {};
  if (patch.permissionMode !== undefined) {
    if (!PERMISSION_MODES.includes(patch.permissionMode)) throw new Error('Unsupported permission mode');
    current.permissionMode = patch.permissionMode;
  }
  if (patch.thinking !== undefined) {
    if (typeof patch.thinking !== 'boolean') throw new Error('Thinking preference must be true or false');
    current.thinking = patch.thinking;
  }
  if (patch.effort !== undefined) {
    const effort = String(patch.effort).toLowerCase();
    if (!EFFORT_LEVELS.includes(effort)) throw new Error('Unsupported effort level');
    current.effort = effort;
  }
  if (patch.webSearchEngine !== undefined) {
    const engine = String(patch.webSearchEngine).toLowerCase();
    if (!SEARCH_ENGINES.includes(engine)) throw new Error('Unsupported web search engine');
    current.webSearchEngine = engine;
  }
  if (patch.searxngUrl !== undefined) {
    const raw = String(patch.searxngUrl ?? '').trim();
    if (!raw) delete current.searxngUrl;
    else {
      let url;
      try { url = new URL(raw); } catch { throw new Error('Enter a valid SearXNG URL'); }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Use an HTTP(S) SearXNG URL without credentials, query, or fragment');
      if (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('Remote SearXNG endpoints require HTTPS');
      current.searxngUrl = url.href.replace(/\/+$/, '');
    }
  }
  if (patch.clearExaKey === true) delete current.exaApiKey;
  if (patch.exaApiKey !== undefined) {
    const key = String(patch.exaApiKey ?? '').trim();
    if (key.length > 500 || /[\r\n\0]/.test(key)) throw new Error('Invalid Exa API key');
    if (key) current.exaApiKey = key;
    else delete current.exaApiKey;
  }
  if (patch.notificationsEnabled !== undefined) {
    if (typeof patch.notificationsEnabled !== 'boolean') throw new Error('Notification preference must be true or false');
    current.notificationsEnabled = patch.notificationsEnabled;
  }
  if (patch.notificationDurationMs !== undefined) {
    const ms = Number(patch.notificationDurationMs);
    if (!Number.isSafeInteger(ms) || ms < 1000 || ms > 60000) throw new Error('Notification duration must be between 1 and 60 seconds');
    current.notificationDurationMs = ms;
  }
  if (patch.notificationSoundsEnabled !== undefined) {
    if (typeof patch.notificationSoundsEnabled !== 'boolean') throw new Error('Notification sound preference must be true or false');
    current.notificationSoundsEnabled = patch.notificationSoundsEnabled;
  }
  if (patch.notificationVolume !== undefined) {
    const volume = Number(patch.notificationVolume);
    if (!Number.isSafeInteger(volume) || volume < 0 || volume > 100) throw new Error('Notification volume must be between 0 and 100');
    current.notificationVolume = volume;
  }
  config.preferences = current;
  mkdirSync(DATA, { recursive: true, mode: 0o700 });
  writeJSON(CONFIG, config);
  return publicConfig(config);
}
export function publicConfig(config = readConfig()) {
  return { ...config, preferences: publicPreferences(config), profiles: Object.fromEntries(Object.entries(config.profiles).map(([k,v]) => {
    const { key, ...safe } = v;
    const models = Array.isArray(v.models) && v.models.length ? v.models : (v.model ? [v.model] : []);
    return [k, { ...safe, id: v.id || k, provider: v.provider || k, models, hasKey: !!key }];
  })) };
}
export function redact(value, config = readConfig()) {
  let text = String(value);
  for (const p of Object.values(config.profiles)) if (p.key) text = text.split(p.key).join('[REDACTED]');
  return text.replace(/(?:sk-ant-|sk-or-|sk-)[A-Za-z0-9_-]{12,}/g, '[REDACTED]');
}
