// Data Manager: export and import all settings, provider accounts, saved API keys,
// model counts per provider, and preferences. Optional password encryption uses
// scrypt key derivation with AES-256-GCM authenticated encryption.
import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';
import { readConfig, writeJSON, publicConfig, validateBaseURL, normalizeModels, cleanModel } from './config.mjs';
import { CONFIG } from './paths.mjs';
import { PROVIDERS } from './providers.mjs';
import { APP } from './app-info.mjs';

export const DATA_FORMAT = 'snokcode-data';
export const DATA_VERSION = 1;
const PROFILE_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function profileModels(profile) {
  if (Array.isArray(profile?.models) && profile.models.length) return profile.models;
  return profile?.model ? [profile.model] : [];
}

function serializeProfile(id, profile) {
  const models = profileModels(profile);
  const out = {
    id,
    provider: profile.provider || id,
    name: profile.name || PROVIDERS[profile.provider || id]?.name || id,
    auth: profile.auth === 'login' ? 'login' : 'api',
    model: profile.model || models[0] || '',
    modelCount: models.length,
    baseUrl: profile.baseUrl || '',
    key: profile.auth === 'login' ? '' : String(profile.key || ''),
    adapter: profile.adapter || 'builtin',
    toolFormat: profile.toolFormat || 'native'
  };
  if (profile.contextWindow) out.contextWindow = profile.contextWindow;
  if (profile.modelAliases && typeof profile.modelAliases === 'object' && Object.keys(profile.modelAliases).length) {
    out.modelAliases = { ...profile.modelAliases };
  }
  return out;
}

function sanitizeUi(ui) {
  if (!ui || typeof ui !== 'object' || Array.isArray(ui)) return {};
  const out = {};
  if (['dark', 'light'].includes(ui.theme)) out.theme = ui.theme;
  if (typeof ui.palette === 'string' && /^[a-z0-9-]{1,40}$/i.test(ui.palette)) out.palette = ui.palette;
  if (typeof ui.accent === 'string' && /^#[0-9a-f]{6}$/i.test(ui.accent)) out.accent = ui.accent;
  return out;
}

function cloneSafe(value, depth = 0) {
  if (depth > 8) throw new Error('Invalid backup preferences');
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
  if (Array.isArray(value)) return value.slice(0, 1000).map(item => cloneSafe(item, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
      const clean = cloneSafe(item, depth + 1);
      if (clean !== undefined) out[key] = clean;
    }
    return out;
  }
  return undefined;
}

function deriveKey(password, salt) {
  return scryptSync(String(password), salt, 32, SCRYPT_PARAMS);
}

export function encryptEnvelope(payload, password) {
  if (typeof password !== 'string' || !password) throw new Error('Enter a password to encrypt the backup');
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = deriveKey(password, salt);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    format: DATA_FORMAT,
    version: DATA_VERSION,
    encrypted: true,
    alg: 'aes-256-gcm',
    kdf: 'scrypt',
    kdfParams: { N: SCRYPT_PARAMS.N, r: SCRYPT_PARAMS.r, p: SCRYPT_PARAMS.p },
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    exportedAt: payload.exportedAt
  };
}

export function decryptEnvelope(envelope, password = '') {
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) throw new Error('Invalid backup file');
  if (envelope.format !== DATA_FORMAT) throw new Error('This file is not a SnokCode data backup');
  if (Number(envelope.version) !== DATA_VERSION) throw new Error('Unsupported backup version');
  if (!envelope.encrypted) return envelope;
  if (typeof password !== 'string' || !password) throw new Error('This backup is password-protected. Enter its password to import.');
  try {
    const salt = Buffer.from(String(envelope.salt || ''), 'base64');
    const iv = Buffer.from(String(envelope.iv || ''), 'base64');
    const tag = Buffer.from(String(envelope.tag || ''), 'base64');
    const ciphertext = Buffer.from(String(envelope.ciphertext || ''), 'base64');
    if (salt.length < 8 || iv.length !== 12 || tag.length !== 16 || !ciphertext.length) throw new Error('bad envelope');
    const key = deriveKey(password, salt);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    const parsed = JSON.parse(plain);
    if (!parsed || parsed.format !== DATA_FORMAT || Number(parsed.version) !== DATA_VERSION) throw new Error('bad payload');
    return parsed;
  } catch {
    throw new Error('Incorrect password or damaged backup file');
  }
}

export function exportData({ password = '', ui = null } = {}) {
  const config = readConfig();
  const profiles = {};
  for (const [id, profile] of Object.entries(config.profiles || {})) {
    profiles[id] = serializeProfile(id, profile);
  }
  const totalModels = Object.values(profiles).reduce((sum, profile) => sum + Number(profile.modelCount || 0), 0);
  const keyCount = Object.values(profiles).filter(profile => profile.key).length;
  const preferences = config.preferences && typeof config.preferences === 'object' && !Array.isArray(config.preferences)
    ? cloneSafe(config.preferences)
    : {};
  const payload = {
    format: DATA_FORMAT,
    version: DATA_VERSION,
    encrypted: false,
    exportedAt: new Date().toISOString(),
    app: { name: APP.name, version: APP.version },
    summary: { profiles: Object.keys(profiles).length, models: totalModels, keys: keyCount },
    data: {
      active: config.active && profiles[config.active] ? config.active : (Object.keys(profiles)[0] || null),
      preferences,
      profiles,
      ui: sanitizeUi(ui)
    }
  };
  if (password) return encryptEnvelope(payload, password);
  return payload;
}

function normalizeImportedProfile(rawId, raw) {
  const id = String(rawId || '').trim().toLowerCase();
  if (!PROFILE_ID_RE.test(id)) throw new Error(`Invalid account identifier: ${id || '(empty)'}`);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Invalid account data for ${id}`);
  const baseProvider = PROVIDERS[raw.provider] ? raw.provider : (PROVIDERS[id] ? id : null);
  if (!baseProvider) throw new Error(`Unknown provider for account ${id}`);
  const preset = PROVIDERS[baseProvider];
  const rawName = String(raw.name ?? '').trim();
  if (rawName.length > 80 || /[\r\n\0]/.test(rawName)) throw new Error('Enter a valid account name');
  const name = rawName || preset.name || id;
  const auth = baseProvider === 'anthropic' && raw.auth === 'login' ? 'login' : 'api';
  let models = [];
  if (raw.models !== undefined) models = normalizeModels(raw.models);
  let model = String(raw.model ?? '').trim();
  if (model) model = cleanModel(model);
  if (model && !models.includes(model)) models.unshift(model);
  if (!models.length) throw new Error(`Enter a valid model identifier for ${id}`);
  if (!model) model = models[0];
  let baseUrl;
  try {
    baseUrl = validateBaseURL(raw.baseUrl || preset.baseUrl);
  } catch {
    throw new Error(`Invalid base URL for ${id}`);
  }
  if (baseProvider === 'openrouter' && baseUrl === 'https://openrouter.ai/api/v1') baseUrl = PROVIDERS.openrouter.baseUrl;
  if (auth === 'login' && baseUrl !== PROVIDERS.anthropic.baseUrl) throw new Error('Account login is only allowed with Anthropic');
  const key = auth === 'login' ? '' : String(raw.key ?? '');
  if (/[\r\n\0]/.test(key)) throw new Error('Invalid credential');
  if (auth === 'api' && !preset.local && !key && baseProvider !== 'custom') throw new Error(`An API credential is required for ${id}`);
  const adapter = raw.adapter === undefined ? 'builtin' : String(raw.adapter);
  if (!['builtin', 'external', 'responses'].includes(adapter)) throw new Error('Unknown adapter choice');
  if (adapter !== 'builtin' && preset.transport !== 'openai') throw new Error('This adapter is only available for OpenAI-compatible providers');
  const toolFormat = raw.toolFormat === undefined ? 'native' : String(raw.toolFormat);
  if (!['native', 'xml'].includes(toolFormat)) throw new Error('Unknown tool format');
  let contextWindow;
  if (raw.contextWindow !== undefined && raw.contextWindow !== null && String(raw.contextWindow).trim() !== '') {
    contextWindow = Number(raw.contextWindow);
    if (!Number.isSafeInteger(contextWindow) || contextWindow < 1024 || contextWindow > 100000000) {
      throw new Error('Context window must be between 1,024 and 100,000,000 tokens');
    }
  }
  const modelAliases = {};
  if (raw.modelAliases && typeof raw.modelAliases === 'object' && !Array.isArray(raw.modelAliases)) {
    for (const tier of ['opus', 'sonnet', 'haiku']) {
      const alias = raw.modelAliases[tier];
      if (alias === undefined || alias === null || String(alias).trim() === '') continue;
      const text = String(alias).trim();
      if (text.length > 250 || /[\r\n\0]/.test(text)) throw new Error('Enter a valid model identifier');
      modelAliases[tier] = text;
    }
  }
  return {
    id,
    provider: baseProvider,
    name,
    auth,
    model,
    models,
    ...(contextWindow ? { contextWindow } : {}),
    baseUrl,
    key,
    adapter,
    toolFormat,
    ...(Object.keys(modelAliases).length ? { modelAliases } : {})
  };
}

export function importData(input, { password = '', mode = 'replace' } = {}) {
  const wasEncrypted = !!(input && typeof input === 'object' && input.encrypted === true);
  const payload = decryptEnvelope(input, password);
  const data = payload?.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid backup data');
  const rawProfiles = data.profiles;
  if (!rawProfiles || typeof rawProfiles !== 'object' || Array.isArray(rawProfiles)) throw new Error('Invalid backup profiles');
  const importedProfiles = {};
  for (const [rawId, rawProfile] of Object.entries(rawProfiles)) {
    const profile = normalizeImportedProfile(rawId, rawProfile);
    importedProfiles[profile.id] = profile;
  }
  const existing = readConfig();
  const merge = mode === 'merge';
  let profiles;
  let active;
  if (merge) {
    profiles = { ...existing.profiles, ...importedProfiles };
    for (const [id, profile] of Object.entries(importedProfiles)) {
      const raw = rawProfiles[id] || rawProfiles[Object.keys(rawProfiles).find(key => String(key).toLowerCase() === id)];
      const old = existing.profiles[id];
      if (old && !Array.isArray(raw?.models) && Number(raw?.modelCount) > 1 && Array.isArray(old.models) && old.models.length > 1) {
        profiles[id] = { ...profile, models: normalizeModels([...old.models, ...profile.models]) };
      }
    }
    active = data.active && profiles[data.active]
      ? data.active
      : (existing.active && profiles[existing.active] ? existing.active : (Object.keys(profiles)[0] || null));
  } else {
    profiles = importedProfiles;
    active = data.active && profiles[data.active] ? data.active : (Object.keys(profiles)[0] || null);
  }
  const importedPreferences = data.preferences && typeof data.preferences === 'object' && !Array.isArray(data.preferences)
    ? cloneSafe(data.preferences)
    : {};
  const preferences = merge
    ? { ...cloneSafe(existing.preferences || {}), ...importedPreferences }
    : importedPreferences;
  const config = { version: 2, active, profiles, preferences };
  writeJSON(CONFIG, config);
  const importedList = Object.values(importedProfiles);
  return {
    config: publicConfig(config),
    ui: sanitizeUi(data.ui),
    summary: {
      profiles: importedList.length,
      totalProfiles: Object.keys(profiles).length,
      models: importedList.reduce((sum, profile) => sum + profile.models.length, 0),
      keys: importedList.filter(profile => profile.key).length,
      encrypted: wasEncrypted,
      mode: merge ? 'merge' : 'replace'
    }
  };
}
