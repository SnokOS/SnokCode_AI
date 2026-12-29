// Free-model discovery for a single provider profile.
// Shared by /api/models and Auto:FREE so both agree on what counts as a free chat model.
import { PROVIDERS, discoverModels } from './providers.mjs';

export const NON_CHAT = /embed|whisper|tts|audio|speech|transcri|moderat|guard|rerank|image|diffusion|flux|stable-|dall|clip|ocr|safety|translat|classif|bge-|e5-|sdxl/i;
const SCORES = [[/gpt-oss-120b/, 18], [/gpt-oss/, 12], [/gemini-(2\.5|3(\.\d)?)-pro/, 20], [/gemini-(2\.5|3(\.\d)?)-flash(?!-lite)/, 16], [/flash-lite/, 8], [/gemini-(2\.0|1\.5-pro)/, 8],
  [/deepseek-(r1|v3)/, 14], [/kimi-k2|moonshot/, 14], [/qwen3-coder|qwen2\.5-coder/, 12], [/qwen3/, 9], [/glm-4/, 9], [/llama-?3\.3|llama-?4/, 9], [/llama-?3\.1/, 5],
  [/mistral-large|devstral|codestral|magistral/, 10], [/nemotron/, 6], [/coder/, 5], [/instruct|chat/, 1]];

export const isLoopback = url => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])([:/]|$)/i.test(String(url || ''));

export function isChatModel(model) {
  const id = String(model || '').replace(/^models\//, '').trim();
  return !!id && !NON_CHAT.test(id);
}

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

function baseProviderOf(profile) {
  return profile?.provider && PROVIDERS[profile.provider] ? profile.provider : (PROVIDERS[profile?.id] ? profile.id : profile?.provider || profile?.id);
}

const zeroPriced = pricing => !!(pricing && typeof pricing === 'object' && Number.isFinite(Number(pricing.prompt)) && Number.isFinite(Number(pricing.completion)) && Number(pricing.prompt) === 0 && Number(pricing.completion) === 0);
const explicitFree = (item, id) => item?.free === true || item?.is_free === true || item?.isFree === true || /:free$/i.test(id) || zeroPriced(item?.pricing);

// Returns 'tier' (provider with a free tier), 'free' (OpenRouter-style free-only filter), 'local' (local server), or null (no free models expected).
export function freeKindFor(profile) {
  const baseProvider = baseProviderOf(profile);
  const preset = PROVIDERS[baseProvider];
  if (!preset || preset.virtual) return null;
  const baseUrl = profile?.baseUrl || preset.baseUrl;
  if (baseProvider === 'ollama' || baseProvider === 'lmstudio' || (preset.local && isLoopback(baseUrl))) return 'local';
  if (preset.freeModels) return 'free';
  if (preset.freeTier) return 'tier';
  return null;
}

export function freeModelsFromList(profile, allModels = []) {
  const kind = freeKindFor(profile);
  if (!Array.isArray(allModels)) return [];
  const seen = new Set(), out = [];
  for (const raw of allModels) {
    const item = typeof raw === 'string' ? { id: raw } : raw;
    const id = String(item?.id || '').replace(/^models\//, '').trim();
    if (!id || seen.has(id) || !isChatModel(id)) continue;
    if ((kind === 'free' || kind === null) && !explicitFree(item, id)) continue;
    const contextWindow = Number(item?.contextWindow);
    seen.add(id);
    out.push({
      id,
      name: item?.name || item?.display_name || id,
      ...(Number.isSafeInteger(contextWindow) && contextWindow > 0 ? { contextWindow } : {}),
      free: true,
      kind: kind || 'free',
      score: scoreModel(id, kind || 'free')
    });
  }
  return out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

export function freeDiscoverySummary(profile, allModels = [], models = null) {
  const baseProvider = baseProviderOf(profile);
  const preset = PROVIDERS[baseProvider];
  const kind = freeKindFor(profile);
  const all = Array.isArray(allModels) ? allModels : [];
  const free = Array.isArray(models) ? models : freeModelsFromList(profile, all);
  return {
    provider: baseProvider,
    profileId: profile?.id || baseProvider,
    kind,
    freeTier: !!(preset?.freeTier || preset?.freeModels),
    local: kind === 'local',
    totalCount: all.length,
    freeCount: free.length,
    models: free
  };
}

export async function discoverFreeModels(profile, { fetcher = fetch, signal, models = null } = {}) {
  const baseProvider = baseProviderOf(profile);
  const preset = PROVIDERS[baseProvider];
  if (!preset) throw new Error('Unknown provider');
  if (preset.virtual || profile?.auth === 'login') return freeDiscoverySummary(profile, [], []);
  const all = Array.isArray(models) ? models : await discoverModels(profile, signal, { fetcher });
  return freeDiscoverySummary(profile, all);
}
