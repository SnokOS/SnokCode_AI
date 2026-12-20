// Auto:FREE — picks the best free model among the providers you saved and moves to the next one when a free quota is used up
// or a model stops answering. State (ranking, manual order, cool-downs) lives in data/autofree.json.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA } from './paths.mjs';
import { PROVIDERS, discoverModels } from './providers.mjs';
import { readConfig, writeJSON } from './config.mjs';

export const AUTOFREE_ID = 'autofree';
export const MAX_FAILOVERS = 6;
const file = () => join(DATA, 'autofree.json');
export const modelKey = (provider, model) => `${provider}|${model}`;

export function loadState() {
  try {
    const raw = JSON.parse(readFileSync(file(), 'utf8'));
    return { version: 1, updated: raw.updated || null, manual: !!raw.manual, autoSelect: raw.autoSelect !== false, models: Array.isArray(raw.models) ? raw.models.filter(m => m?.provider && m?.model) : [], cooldowns: raw.cooldowns && typeof raw.cooldowns === 'object' ? raw.cooldowns : {} };
  } catch { return { version: 1, updated: null, manual: false, autoSelect: true, models: [], cooldowns: {} }; }
}
export function saveState(state) { mkdirSync(DATA, { recursive: true }); writeJSON(file(), state); return state; }

const NON_CHAT = /embed|whisper|tts|audio|speech|transcri|moderat|guard|rerank|image|diffusion|flux|stable-|dall|clip|ocr|safety|translat|classif|bge-|e5-|sdxl/i;
const SCORES = [[/gpt-oss-120b/, 18], [/gpt-oss/, 12], [/gemini-(2\.5|3(\.\d)?)-pro/, 20], [/gemini-(2\.5|3(\.\d)?)-flash(?!-lite)/, 16], [/flash-lite/, 8], [/gemini-(2\.0|1\.5-pro)/, 8],
  [/deepseek-(r1|v3)/, 14], [/kimi-k2|moonshot/, 14], [/qwen3-coder|qwen2\.5-coder/, 12], [/qwen3/, 9], [/glm-4/, 9], [/llama-?3\.3|llama-?4/, 9], [/llama-?3\.1/, 5],
  [/mistral-large|devstral|codestral|magistral/, 10], [/nemotron/, 6], [/coder/, 5], [/instruct|chat/, 1]];
// Higher is better. Reliable cloud free tiers rank first, OpenRouter ":free" models (a shared pool) next, local models last (they never run out, so they are the safety net).
export function scoreModel(model, kind) {
  const id = String(model).toLowerCase(); let score = 0;
  const size = id.match(/(\d+(?:\.\d+)?)\s*b(?![a-z])/); if (size) score += Math.min(Number(size[1]), 400) / 5;
  for (const [pattern, value] of SCORES) if (pattern.test(id)) { score += value; break; }
  if (/preview|experimental|-exp\b/.test(id)) score -= 1;
  if (/(^|[^0-9.])[1-4](\.\d)?b\b/.test(id)) score -= 6;
  if (/mini|small|tiny|nano/.test(id)) score -= 2;
  return Math.round((score + (kind === 'tier' ? 20 : kind === 'free' ? 12 : 0)) * 10) / 10;
}

const isLoopback = url => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])([:/]|$)/i.test(String(url || ''));
const baseProviderOf = (id, profile) => profile?.provider && PROVIDERS[profile.provider] ? profile.provider : (PROVIDERS[id] ? id : profile?.provider || id);
async function openRouterFree(profile, fetcher) {
  const base = (profile.baseUrl || PROVIDERS.openrouter.baseUrl).replace(/\/+$/, '');
  const res = await fetcher(`${base}/v1/models`, { headers: profile.key ? { Authorization: `Bearer ${profile.key}` } : {}, signal: AbortSignal.timeout(15000), redirect: 'error' });
  if (!res.ok) throw new Error(`OpenRouter returned HTTP ${res.status}`);
  const body = await res.json();
  return (body.data || []).filter(m => m?.id && (/:free$/.test(m.id) || (m.pricing && Number(m.pricing.prompt) === 0 && Number(m.pricing.completion) === 0))).map(m => ({ id: m.id }));
}

export async function discoverFree(config = readConfig(), { listModels = discoverModels, fetcher = fetch } = {}) {
  const jobs = Object.entries(config.profiles || {}).flatMap(([id, profile]) => {
    const baseId = baseProviderOf(id, profile);
    const preset = PROVIDERS[baseId]; if (!preset || preset.virtual || profile.auth === 'login') return [];
    const local = !!preset.local && isLoopback(profile.baseUrl) || baseId === 'ollama' || baseId === 'lmstudio';
    if (!(preset.freeTier || preset.freeModels || local)) return [];
    const kind = local ? 'local' : preset.freeModels ? 'free' : 'tier';
    return [{ id, baseId, kind, run: () => baseId === 'openrouter' ? openRouterFree(profile, fetcher) : listModels(profile) }];
  });
  const settled = await Promise.allSettled(jobs.map(job => job.run()));
  const found = [], errors = [];
  settled.forEach((result, index) => {
    const { id, baseId, kind } = jobs[index];
    if (result.status === 'rejected') { errors.push({ provider: id, message: String(result.reason?.message || result.reason).slice(0, 200) }); return; }
    for (const m of result.value) {
      const model = String(m.id).replace(/^models\//, '');
      if (!model || NON_CHAT.test(model)) continue;
      found.push({ provider: id, providerType: baseId, model, kind, enabled: true, score: scoreModel(model, kind) });
    }
  });
  return { found, errors };
}

export function mergeRanking(previous, found, manual, autoSelect = true) {
  const byKey = new Map(found.map(m => [modelKey(m.provider, m.model), m]));
  const kept = previous.filter(m => byKey.has(modelKey(m.provider, m.model))).map(m => ({ ...byKey.get(modelKey(m.provider, m.model)), enabled: m.enabled !== false }));
  const have = new Set(kept.map(m => modelKey(m.provider, m.model)));
  const added = found.filter(m => !have.has(modelKey(m.provider, m.model))).map(m => ({ ...m, enabled: autoSelect !== false }));
  const merged = manual ? [...kept, ...added.sort((a, b) => b.score - a.score)] : [...kept, ...added];
  return manual ? merged : merged.sort((a, b) => b.score - a.score);
}

export async function refresh(options = {}) {
  const config = options.config || readConfig(), state = loadState();
  const { found, errors } = await discoverFree(config, options);
  state.models = mergeRanking(state.models, found, state.manual, state.autoSelect !== false); state.updated = new Date().toISOString();
  saveState(state); return { state, errors };
}
export async function ensureDiscovered(options = {}) { if (!loadState().models.length) await refresh(options); }

export function setOrder(list) {
  const state = loadState(), byKey = new Map(state.models.map(m => [modelKey(m.provider, m.model), m]));
  if (!Array.isArray(list)) throw new Error('Send the model list');
  const ordered = []; for (const item of list) { const model = byKey.get(modelKey(item?.provider, item?.model)); if (model && !ordered.includes(model)) ordered.push({ ...model, enabled: item.enabled !== false }); }
  const rest = state.models.filter(m => !ordered.some(o => modelKey(o.provider, o.model) === modelKey(m.provider, m.model)));
  state.models = [...ordered, ...rest]; state.manual = true; return saveState(state);
}
export function setAutoSelect(enabled) {
  if (typeof enabled !== 'boolean') throw new Error('Choose whether Auto:FREE selects models automatically');
  const state = loadState(); state.autoSelect = enabled;
  if (enabled) state.models = state.models.map(m => ({ ...m, enabled: true }));
  return saveState(state);
}
export function setAllEnabled(enabled) {
  if (typeof enabled !== 'boolean') throw new Error('Choose whether to enable the free models');
  const state = loadState(); state.models = state.models.map(m => ({ ...m, enabled }));
  return saveState(state);
}
export function markCooldown(key, ms, reason, now = Date.now()) { const state = loadState(); state.cooldowns[key] = { until: now + ms, reason }; saveState(state); }
export function clearCooldowns() { const state = loadState(); state.cooldowns = {}; return saveState(state); }

// Models that can be used right now: enabled, their provider is saved, not cooling down. `skip` holds keys already tried in this turn.
export function candidates(config = readConfig(), { skip = new Set(), now = Date.now() } = {}) {
  const state = loadState();
  return state.models.filter(m => m.enabled !== false && !skip.has(modelKey(m.provider, m.model)) && config.profiles[m.provider] && !(state.cooldowns[modelKey(m.provider, m.model)]?.until > now))
    .map(m => { const { contextWindow, ...base } = config.profiles[m.provider]; return { ...m, key: modelKey(m.provider, m.model), profile: { ...base, model: m.model } }; });
}
export function nextCandidate(config, options) { return candidates(config, options)[0] || null; }
export function noCandidateMessage(config = readConfig(), now = Date.now()) {
  const state = loadState(), paused = Object.values(state.cooldowns).filter(c => c.until > now);
  if (paused.length && state.models.length) { const minutes = Math.max(1, Math.ceil((Math.min(...paused.map(c => c.until)) - now) / 60000)); return `Auto:FREE: every free model is paused (quota used up or not answering). The next one is available in about ${minutes} minute${minutes === 1 ? '' : 's'}. You can also add another provider with a free tier.`; }
  return 'Auto:FREE has no free model ready. Save a provider with a free tier (Groq, Google Gemini, OpenRouter, Cerebras…), then press "Discover free models" in System → Auto:FREE.';
}

export function classifyFailure(text = '', { timedOut = false } = {}) {
  const t = String(text), code = Number((t.match(/HTTP\s+(\d{3})/i) || [])[1]) || 0, min = 60000;
  if (timedOut) return { failover: true, cooldownMs: 5 * min, reason: 'not answering' };
  if (code === 429 || /rate.?limit|too many requests|quota|resource.?exhausted|exceeded your|free.?tier|requests per (day|minute)|tokens per (day|minute)/i.test(t)) return { failover: true, cooldownMs: 30 * min, reason: 'free quota used up' };
  if (code === 402 || /insufficient|credit|billing|payment required|balance/i.test(t)) return { failover: true, cooldownMs: 360 * min, reason: 'out of credit' };
  if (code === 401 || code === 403 || /authentication|unauthori[sz]ed|invalid api key|permission denied/i.test(t)) return { failover: true, cooldownMs: 360 * min, reason: 'credential rejected' };
  if (code === 404 || /model.{0,40}(not found|does not exist|unavailable|decommission|deprecated)|no endpoints found/i.test(t)) return { failover: true, cooldownMs: 720 * min, reason: 'model unavailable' };
  if (code >= 500 || /overloaded|capacity|bad gateway|gateway timeout|internal server|service unavailable/i.test(t)) return { failover: true, cooldownMs: 5 * min, reason: 'provider error' };
  if ([400, 413, 422].includes(code) || /context.{0,30}(length|window)|too long|invalid_request/i.test(t)) return { failover: true, cooldownMs: 10 * min, reason: 'request not accepted' };
  if (/ECONNREFUSED|ENOTFOUND|ECONNRESET|EAI_AGAIN|fetch failed/i.test(t)) return { failover: true, cooldownMs: 5 * min, reason: 'unreachable' };
  return { failover: false };
}

export function publicState(config = readConfig(), now = Date.now()) {
  const state = loadState();
  return { enabled: !!config.profiles[AUTOFREE_ID], updated: state.updated, manual: state.manual, autoSelect: state.autoSelect !== false,
    models: state.models.map(m => { const cool = state.cooldowns[modelKey(m.provider, m.model)];
      const account = config.profiles[m.provider], baseId = m.providerType || baseProviderOf(m.provider, account);
      const presetName = PROVIDERS[baseId]?.name || baseId;
      const providerName = account && account.name && account.name !== presetName ? `${presetName} · ${account.name}` : presetName;
      return { provider: m.provider, providerType: baseId, providerName, model: m.model, kind: m.kind, enabled: m.enabled !== false, score: m.score, saved: !!account, ...(cool?.until > now ? { pausedUntil: cool.until, pausedReason: cool.reason } : {}) }; }) };
}
