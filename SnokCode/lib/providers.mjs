import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { DATA, profileDirectory } from './paths.mjs';

export const PROVIDERS = {
  anthropic: { name: 'Anthropic', short: 'AN', description: 'Claude models · API or terminal login', transport: 'anthropic', baseUrl: 'https://api.anthropic.com', defaultModel: 'sonnet' },
  openrouter: { name: 'OpenRouter', short: 'OR', description: 'A unified model marketplace', transport: 'anthropic', freeModels: true, baseUrl: 'https://openrouter.ai/api', modelsUrl: 'https://openrouter.ai/api/v1/models' },
  deepseek: { name: 'DeepSeek', short: 'DS', description: 'Direct Anthropic-compatible API', transport: 'anthropic', baseUrl: 'https://api.deepseek.com/anthropic', modelsUrl: 'https://api.deepseek.com/models' },
  nvidia: { name: 'NVIDIA NIM', short: 'NV', description: 'Cloud inference · free credits · local adapter', transport: 'openai', freeTier: true, baseUrl: 'https://integrate.api.nvidia.com/v1' },
  gemini: { name: 'Google Gemini', short: 'GE', description: 'Google AI · free tier · local adapter', transport: 'openai', freeTier: true, baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai' },
  openai: { name: 'OpenAI', short: 'OA', description: 'Chat Completions · local adapter', transport: 'openai', baseUrl: 'https://api.openai.com/v1' },
  groq: { name: 'Groq', short: 'GQ', description: 'Very fast inference · free tier · local adapter', transport: 'openai', freeTier: true, baseUrl: 'https://api.groq.com/openai/v1' },
  cerebras: { name: 'Cerebras', short: 'CB', description: 'Fast inference · free tier · local adapter', transport: 'openai', freeTier: true, baseUrl: 'https://api.cerebras.ai/v1' },
  mistral: { name: 'Mistral AI', short: 'MI', description: 'Mistral models · free tier · local adapter', transport: 'openai', freeTier: true, baseUrl: 'https://api.mistral.ai/v1' },
  sambanova: { name: 'SambaNova', short: 'SN', description: 'Open models · free tier · local adapter', transport: 'openai', freeTier: true, baseUrl: 'https://api.sambanova.ai/v1' },
  huggingface: { name: 'Hugging Face', short: 'HF', description: 'Inference router · monthly free credits', transport: 'openai', freeTier: true, baseUrl: 'https://router.huggingface.co/v1' },
  together: { name: 'Together AI', short: 'TG', description: 'Open models · local adapter', transport: 'openai', baseUrl: 'https://api.together.xyz/v1' },
  fireworks: { name: 'Fireworks AI', short: 'FW', description: 'Open models · local adapter', transport: 'openai', baseUrl: 'https://api.fireworks.ai/inference/v1' },
  xai: { name: 'xAI', short: 'XA', description: 'Grok models · local adapter', transport: 'openai', baseUrl: 'https://api.x.ai/v1' },
  ollama: { name: 'Ollama', short: 'OL', description: 'Local models · offline inference', transport: 'anthropic', baseUrl: 'http://127.0.0.1:11434', local: true },
  lmstudio: { name: 'LM Studio', short: 'LM', description: 'Your local model server', transport: 'anthropic', baseUrl: 'http://127.0.0.1:1234', local: true },
  custom: { name: 'Custom API', short: '</>', description: 'Any compatible Chat Completions API', transport: 'openai', baseUrl: 'http://127.0.0.1:8080/v1', local: true },
  // Virtual: not an endpoint. Each turn runs on the best available free model of your other providers (see lib/autofree.mjs).
  autofree: { name: 'Auto:FREE', short: 'AF', description: 'Best free model from your providers, switching automatically', transport: 'anthropic', baseUrl: 'http://127.0.0.1:9', local: true, virtual: true, defaultModel: 'auto' }
};

export const ADAPTER_CHOICES = ['builtin', 'external', 'responses'];

function tierModel(profile, tier) {
  // Opus/sonnet/haiku aliases only apply to the external adapter, which maps
  // Claude tiers to upstream models. The built-in adapter always sends one model.
  if (profile.adapter !== 'external') return profile.model;
  const alias = profile.modelAliases?.[tier];
  return typeof alias === 'string' && alias.trim() ? alias.trim() : profile.model;
}

export function providerEnvironment(profile, { adapter, dashboard = false, parent = process.env } = {}) {
  const env = { ...parent };
  // Do not allow ambient credentials or old OpenClaude switches to choose a different backend.
  for (const k of Object.keys(env)) if (/^(ANTHROPIC_|CLAUDE_CODE_|CLAUDE_CONFIG_DIR$|OPENAI_|GEMINI_|GOOGLE_API_KEY$|OPENROUTER_|DEEPSEEK_|NVIDIA_|AWS_|AZURE_)/.test(k)) delete env[k];
  const baseProvider = profile.provider || profile.id;
  const p = PROVIDERS[baseProvider];
  if (!p) throw new Error('Unknown provider');
  const directory = join(DATA, 'claude', profileDirectory(profile));
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  Object.assign(env, { CLAUDE_CONFIG_DIR: directory, XDG_CACHE_HOME: join(DATA, 'cache'), DISABLE_AUTOUPDATER: '1', DISABLE_UPDATES: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_TELEMETRY: '1', DISABLE_ERROR_REPORTING: '1' });
  if (profile.auth === 'login') {
    if (dashboard) throw new Error('Account login is terminal-only. Configure an API key for the dashboard.');
    if (baseProvider !== 'anthropic' || profile.baseUrl !== PROVIDERS.anthropic.baseUrl) throw new Error('Subscription credentials cannot be used with another endpoint');
    return env;
  }
  if (p.transport === 'openai' && !adapter) throw new Error('Provider adapter is not running');
  env.ANTHROPIC_BASE_URL = adapter?.url || profile.baseUrl;
  if (baseProvider === 'anthropic' && !adapter) env.ANTHROPIC_API_KEY = profile.key;
  else { env.ANTHROPIC_AUTH_TOKEN = adapter?.token || profile.key || baseProvider; env.ANTHROPIC_API_KEY = ''; }
  Object.assign(env, { ANTHROPIC_MODEL: profile.model, ANTHROPIC_DEFAULT_OPUS_MODEL: tierModel(profile, 'opus'), ANTHROPIC_DEFAULT_SONNET_MODEL: tierModel(profile, 'sonnet'), ANTHROPIC_DEFAULT_HAIKU_MODEL: tierModel(profile, 'haiku'), ANTHROPIC_SMALL_FAST_MODEL: tierModel(profile, 'haiku'), CLAUDE_CODE_SUBAGENT_MODEL: tierModel(profile, 'sonnet') });
  if (baseProvider !== 'anthropic') env.CLAUDE_CODE_ATTRIBUTION_HEADER = '0';
  return env;
}

function providerURL(profile) {
  const baseProvider=profile.provider||profile.id;const p=PROVIDERS[baseProvider];if(!p)throw new Error('Unknown provider');
  const base=profile.baseUrl||p.baseUrl;
  return baseProvider==='ollama'?`${base}/api/tags`:p.modelsUrl&&base===p.baseUrl?p.modelsUrl:`${base}${p.transport==='anthropic'&&['anthropic','lmstudio'].includes(baseProvider)?'/v1':''}/models`;
}
function providerHeaders(profile) {
  return (profile.provider||profile.id)==='anthropic'?{'x-api-key':profile.key||'','anthropic-version':'2023-06-01'}:profile.key?{Authorization:`Bearer ${profile.key}`} : {};
}

const stripModelPrefix = value => String(value || '').trim().replace(/^models\//, '');
const zeroPriced = pricing => !!(pricing && typeof pricing === 'object' && Number.isFinite(Number(pricing.prompt)) && Number.isFinite(Number(pricing.completion)) && Number(pricing.prompt) === 0 && Number(pricing.completion) === 0);

export async function discoverModels(profile, signal, { fetcher = fetch } = {}) {
  const baseProvider = profile.provider || profile.id;
  const p = PROVIDERS[baseProvider];
  if (!p) throw new Error('Unknown provider');
  const res = await fetcher(providerURL(profile), { headers:providerHeaders(profile), signal:signal||AbortSignal.timeout(15000), redirect:'error' });
  if (!res.ok) throw new Error(`Model discovery returned HTTP ${res.status}. Check the endpoint/credential or enter a model manually.`);
  const body = await res.json();
  return (Array.isArray(body) ? body : body.data || body.models || []).map(m => {
    if (!m || typeof m !== 'object') return null;
    const id = stripModelPrefix(m.id || m.name || m.model);
    if (!id) return null;
    const raw=m.context_length??m.context_window??m.max_context_length??m.max_input_tokens??m.inputTokenLimit;
    const contextWindow=Number(raw);
    const pricing=m.pricing&&typeof m.pricing==='object'?m.pricing:null;
    const free=m.free===true||m.is_free===true||m.isFree===true||/:free$/i.test(id)||zeroPriced(pricing);
    const name=m.display_name||m.displayName||(m.name?stripModelPrefix(m.name):id)||id;
    return { id, name, ...(Number.isSafeInteger(contextWindow)&&contextWindow>0?{contextWindow}:{}), free, ...(free&&pricing?{pricing:{prompt:Number(pricing.prompt),completion:Number(pricing.completion)}}:{}) };
  }).filter(m => m?.id);
}

export async function testConnection(profile,{fetcher=fetch,signal}={}) {
  const baseProvider=profile.provider||profile.id;const p=PROVIDERS[baseProvider];if(!p)throw new Error('Unknown provider');
  const base=profile.baseUrl||p.baseUrl;
  const responses=profile.adapter==='responses';
  const url=responses?`${base.replace(/\/+$/,'')}/responses`:baseProvider==='openrouter'&&base===p.baseUrl?`${base}/v1/auth/key`:providerURL(profile);
  let res;
  try{res=await fetcher(url,{method:responses?'POST':'GET',headers:{...providerHeaders(profile),...(responses?{'Content-Type':'application/json','User-Agent':'opencode/1.18.20','x-session-id':`session-${randomUUID()}`}:{})},...(responses?{body:JSON.stringify({model:profile.model,input:[{role:'user',content:[{type:'input_text',text:'Reply OK.'}]}]})}:{}),signal:signal||AbortSignal.timeout(15000),redirect:'error'});}catch(error){
    if(error.name==='TimeoutError')throw new Error('Connection timed out after 15 seconds. Check the endpoint and network.');
    throw new Error(`Could not reach the endpoint: ${error.message}`);
  }
  if(!res.ok){
    let detail='';try{const body=await res.json();detail=body?.error?.message||body?.message||body?.detail||'';}catch{}
    if(profile.key&&detail)detail=String(detail).split(profile.key).join('[REDACTED]');
    const reason=res.status===401||res.status===403?'The API credential was rejected.':'The endpoint returned an error.';
    throw new Error(`${reason} HTTP ${res.status}${detail?`: ${String(detail).slice(0,300)}`:''}`);
  }
  return {ok:true,message:profile.key?'Connection successful. The endpoint and API credential are valid.':'Connection successful. The endpoint is reachable.'};
}
