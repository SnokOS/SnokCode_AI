// Hugging Face model search for the local-model manager.
// Only huggingface.co is contacted, only from the local server (the dashboard CSP blocks direct browser calls).
const HF_API = 'https://huggingface.co/api/models';
const REPO_ID = /^[A-Za-z0-9][\w.-]{0,95}\/[A-Za-z0-9][\w.-]{0,95}$/;
const QUANT = /(?:^|[-_.])((?:IQ|Q)\d(?:_[A-Z0-9]+)*|BF16|F16|F32)(?=$|[-_.])/i;

export function validRepoId(id) { return typeof id === 'string' && REPO_ID.test(id); }

export function quantFromFilename(name) {
  const base = String(name).split('/').pop().replace(/\.gguf$/i, '');
  const match = base.match(QUANT);
  return match ? match[1].toUpperCase() : null;
}

async function getJSON(url, { fetcher = fetch, signal } = {}) {
  let res;
  try { res = await fetcher(url, { headers: { Accept: 'application/json', 'User-Agent': 'SnokCode-AI' }, signal: signal || AbortSignal.timeout(15000), redirect: 'error' }); }
  catch (error) {
    if (error?.name === 'TimeoutError') throw new Error('Hugging Face did not respond within 15 seconds. Check your internet connection.');
    throw new Error(`Could not reach Hugging Face: ${error?.cause?.code || error?.message || 'network error'}`);
  }
  if (res.status === 404) throw new Error('Model not found on Hugging Face');
  if (res.status === 429) throw new Error('Hugging Face rate limit reached. Wait a minute and try again.');
  if (!res.ok) throw new Error(`Hugging Face returned HTTP ${res.status}`);
  return res.json();
}

export async function searchModels({ query = '', ggufOnly = true, limit = 20 } = {}, options = {}) {
  const q = String(query).trim().slice(0, 100);
  const n = Math.min(Math.max(Number.parseInt(limit, 10) || 20, 1), 50);
  const params = new URLSearchParams({ sort: 'downloads', direction: '-1', limit: String(n) });
  if (q) params.set('search', q);
  if (ggufOnly) params.set('filter', 'gguf');
  const body = await getJSON(`${HF_API}?${params}`, options);
  if (!Array.isArray(body)) throw new Error('Unexpected response from Hugging Face');
  return body.filter(m => validRepoId(m?.id)).map(m => ({
    id: m.id, downloads: Number(m.downloads) || 0, likes: Number(m.likes) || 0,
    pipeline: typeof m.pipeline_tag === 'string' ? m.pipeline_tag : '',
    updated: m.lastModified || m.createdAt || '',
    gguf: Array.isArray(m.tags) ? m.tags.includes('gguf') : ggufOnly
  }));
}

export async function modelFiles(id, options = {}) {
  if (!validRepoId(id)) throw new Error('Invalid Hugging Face model id');
  const body = await getJSON(`${HF_API}/${id}?blobs=true`, options);
  const quants = new Map();
  for (const file of body?.siblings || []) {
    const name = String(file.rfilename || '');
    if (!/\.gguf$/i.test(name) || /^mmproj/i.test(name.split('/').pop())) continue;
    const quant = quantFromFilename(name);
    if (!quant) continue;
    const size = Number(file.size ?? file.lfs?.size) || 0;
    // Split GGUF files (…-00001-of-00003.gguf) are summed into one entry per quantization.
    const entry = quants.get(quant) || { quant, size: 0, files: 0, parts: [] };
    entry.size += size; entry.files += 1; entry.parts.push({ name, size, sha256: file.lfs?.sha256 || null }); quants.set(quant, entry);
  }
  return { id, gated: !!body?.gated, quants: [...quants.values()].sort((a, b) => a.size - b.size) };
}

export const ollamaName = (id, quant) => `hf.co/${id}${quant ? `:${quant}` : ''}`;
