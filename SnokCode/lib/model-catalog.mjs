// Ready-made model list shown in System → Recommended models.
// Every entry is pulled by Ollama as hf.co/<repo>:<quant>; repositories were checked on huggingface.co (LiquidAI, LFM Open License v1.0).
// `file` / `mmproj` describe what the quantization contains; sizes are the on-disk figures per role.
export const CATALOG = [
  { id: 'lfm3-text', role: 'text', title: 'LFM3 1.7B', repo: 'LiquidAI/LFM3-1.7B-GGUF', quant: 'Q4_K_M', file: 'LFM3-1.7B-Q4_K_M.gguf', mmproj: false, sizeGB: 1.10,
    does: 'Handles tasks and writing: chat, drafting and file tools. The only model you need for text-only chat.' },
  { id: 'lfm3-vl', role: 'vision', title: 'LFM3 VL 2B', repo: 'LiquidAI/LFM3-VL-2B-GGUF', quant: 'Q4_0', file: 'LFM3-VL-2B-QAD-Q4_0.gguf', mmproj: true, sizeGB: 1.25,
    does: 'Reads attached images (PNG, JPEG, WebP, GIF up to 20 MB). Q4_0 is the quantization-aware-distilled (QAD) build.' },
  { id: 'lfm3-audio', role: 'audio', title: 'LFM3 Audio 2B', repo: 'LiquidAI/LFM3-Audio-2B-GGUF', quant: 'Q4_K_M', file: 'LFM3-Audio-2B-Q4_K_M.gguf', mmproj: true, sizeGB: 1.40,
    does: 'Transcribes voice notes and speaks answers aloud, offline.',
    note: 'Audio is used through llama.cpp tools (llama-mtmd-cli, llama-tts), not as a chat model.' },
  { id: 'd1-2b', role: 'decision', title: 'd1 2B', repo: 'LiquidAI/d1-2B-GGUF', quant: 'Q4_K_M', file: 'd1-2B-Q4_K_M.gguf', mmproj: false, sizeGB: 1.10,
    does: 'Makes the decisions in each agent turn: routing, writing and evidence gates.',
    note: 'A decision model, not a chat model: it answers choice and score questions in one pass (llama.cpp /v1/systemone).' }
];
export const CATALOG_TOTAL_GB = Math.round(CATALOG.reduce((sum, m) => sum + m.sizeGB, 0) * 10) / 10;
export const catalogModelName = m => `hf.co/${m.repo}:${m.quant}`;
export const publicCatalog = () => ({ models: CATALOG.map(m => ({ ...m, model: catalogModelName(m) })), totalGB: CATALOG_TOTAL_GB,
  requirement: 'LFM3 models need a runtime with LFM3 support (llama.cpp build b11960 or newer). If Ollama reports an unknown architecture, update Ollama.' });
