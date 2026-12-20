// Search the best-known places to get local models: Hugging Face (GGUF files) and the Ollama library.
import { searchModels } from './huggingface.mjs';

const OLLAMA_SEARCH = 'https://ollama.com/search';
const OLLAMA_REGISTRY = 'https://registry.ollama.ai/v2';
const NAME = /^[a-z0-9][a-z0-9._-]{0,63}(\/[a-z0-9][a-z0-9._-]{0,63})?$/i;
const TAG = /^[\w.-]{1,64}$/;
const RESERVED = new Set(['blog', 'download', 'search', 'models', 'signin', 'signup', 'settings', 'public', 'pricing', 'docs', 'turbo', 'cloud', 'api', 'about', 'terms', 'privacy', 'library', 'help', 'login', 'logout', 'careers', 'support', 'account', 'connect', 'assets', 'static']);
const CAPS = new Set(['vision', 'tools', 'thinking', 'embedding', 'cloud', 'audio']);
const decode = t => t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ');

// The page has no public API, so each result block is reduced to its text and read by pattern; unknown layouts simply yield fewer fields.
export function parseOllamaSearch(html) {
  const results = [], seen = new Set();
  const blocks = String(html).match(/<li[\s\S]*?<\/li>/gi) || [];
  for (const block of blocks) {
    const href = block.match(/href="\/((?:library\/)?([a-z0-9][\w.-]*(?:\/[\w.-]+)?))"/i); if (!href) continue;
    const isLibrary = href[1].startsWith('library/'), name = isLibrary ? href[2] : href[1]; if (!NAME.test(name) || seen.has(name)) continue;
    if (!isLibrary && (RESERVED.has(name.split('/')[0].toLowerCase()) || !/\bPulls?\b/i.test(block.replace(/<[^>]+>/g, ' ')))) continue; // site pages and links that are not model cards
    const text = decode(block.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const tokens = text.split(' '), sizes = [], capabilities = [], description = [];
    let started = false;
    tokens.forEach((token, i) => {
      const next = tokens[i + 1] || '', lower = token.toLowerCase();
      if (CAPS.has(lower)) { capabilities.push(lower); started = true; }
      else if (/^e?\d+(\.\d+)?[bm]$/i.test(token) && !/^(pulls?|tags?|updated)$/i.test(next)) { sizes.push(lower); started = true; }
      else if (!started && i > 0) description.push(token);
    });
    const pulls = text.match(/([\d.,]+\s?[KMB]?)\s+Pulls/i), tagCount = text.match(/(\d+)\s+Tags?/i);
    seen.add(name);
    results.push({ site: 'ollama', id: name, title: name, description: description.join(' ').slice(0, 280), capabilities: [...new Set(capabilities)], sizes: [...new Set(sizes)], pulls: pulls ? pulls[1].replace(/\s/g, '') : '', tags: tagCount ? Number(tagCount[1]) : null, downloadable: 'ollama', url: `https://ollama.com/${href[1]}` });
  }
  return results;
}

async function fetchText(url, { fetcher = fetch, accept = 'text/html' } = {}) {
  let res;
  try { res = await fetcher(url, { headers: { Accept: accept, 'User-Agent': 'SnokCode-AI' }, signal: AbortSignal.timeout(15000), redirect: 'follow' }); }
  catch (error) { throw new Error(error?.name === 'TimeoutError' ? 'ollama.com did not respond within 15 seconds.' : `Could not reach ollama.com: ${error?.cause?.code || error?.message || 'network error'}`); }
  if (res.status === 429) throw new Error('ollama.com rate limit reached. Wait a minute and try again.');
  if (!res.ok) throw new Error(`ollama.com returned HTTP ${res.status}`);
  return res;
}
export async function searchOllama(query = '', options = {}) {
  const q = String(query).trim().slice(0, 100);
  const html = await (await fetchText(`${OLLAMA_SEARCH}${q ? `?q=${encodeURIComponent(q)}` : ''}`, options)).text();
  const results = parseOllamaSearch(html);
  if (!results.length && /^[a-z0-9][a-z0-9._-]*$/i.test(q)) { // the page layout may have changed: an exact model name can still be found through the registry
    try { const tags = await ollamaTags(q, options); if (tags.length) return [{ site: 'ollama', id: q, title: q, description: '', capabilities: [], sizes: tags.filter(t => /^e?\d+(\.\d+)?[bm]$/i.test(t)).slice(0, 12), pulls: '', tags: tags.length, downloadable: 'ollama', url: `https://ollama.com/library/${q}` }]; } catch {}
  }
  return results.slice(0, 30);
}
const registryPath = name => name.includes('/') ? name : `library/${name}`;
export async function ollamaTags(name, options = {}) {
  if (!NAME.test(name)) throw new Error('Invalid model name');
  const body = await (await fetchText(`${OLLAMA_REGISTRY}/${registryPath(name)}/tags/list`, { ...options, accept: 'application/json' })).json();
  return Array.isArray(body?.tags) ? body.tags.filter(t => TAG.test(t)) : [];
}
// Exact download size of each tag from its manifest (sum of all layers).
export async function ollamaTagSizes(name, tags, options = {}) {
  if (!NAME.test(name)) throw new Error('Invalid model name');
  const wanted = [...new Set(tags)].filter(t => TAG.test(t)).slice(0, 16);
  return Promise.all(wanted.map(async tag => {
    try {
      const body = await (await fetchText(`${OLLAMA_REGISTRY}/${registryPath(name)}/manifests/${tag}`, { ...options, accept: 'application/vnd.docker.distribution.manifest.v2+json' })).json();
      const size = (body?.layers || []).reduce((sum, l) => sum + (Number(l.size) || 0), Number(body?.config?.size) || 0);
      return { tag, size: size > 0 ? size : null };
    } catch { return { tag, size: null }; }
  }));
}

export async function searchSites({ query = '', sites = ['huggingface', 'ollama'], ggufOnly = true } = {}, options = {}) {
  const jobs = [];
  if (sites.includes('huggingface')) jobs.push(['huggingface', searchModels({ query, ggufOnly, limit: 20 }, options.hf).then(list => list.map(m => ({ site: 'huggingface', id: m.id, title: m.id, description: m.pipeline || '', downloads: m.downloads, likes: m.likes, gguf: m.gguf, downloadable: m.gguf ? 'file' : false, url: `https://huggingface.co/${m.id}` })))]);
  if (sites.includes('ollama')) jobs.push(['ollama', searchOllama(query, options.ollama)]);
  const settled = await Promise.allSettled(jobs.map(j => j[1])), results = [], errors = [];
  settled.forEach((r, i) => r.status === 'fulfilled' ? results.push(...r.value) : errors.push({ site: jobs[i][0], message: String(r.reason?.message || r.reason).slice(0, 200) }));
  return { results, errors };
}
