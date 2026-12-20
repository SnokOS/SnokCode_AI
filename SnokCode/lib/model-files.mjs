// Your own model files: every .gguf inside SnokCode/models is listed; choosing one registers it with the bundled Ollama
// (ollama create from a Modelfile) and loads it into memory, then it can be used like any other Ollama model.
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep, basename } from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, DATA } from './paths.mjs';
import { localStatus, startLocal, ollamaExecutable } from './local-models.mjs';

export const modelsDir = () => process.env.PORTABLE_AI_MODELS_DIR || join(ROOT, 'models');
const MAX_DEPTH = 3, MAX_FILES = 500;
export const ollamaNameFor = relPath => {
  const stem = basename(relPath).replace(/\.gguf$/i, '').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '').slice(0, 80) || 'model';
  return `local-${stem}`;
};

export function scanModelFiles(dir = modelsDir()) {
  const files = [];
  const walk = (folder, depth) => {
    let entries = []; try { entries = readdirSync(folder, { withFileTypes: true }); } catch { return; }
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (files.length >= MAX_FILES) return;
      const path = join(folder, entry.name);
      if (entry.isDirectory() && depth < MAX_DEPTH && !entry.name.startsWith('.')) walk(path, depth + 1);
      else if (entry.isFile() && /\.gguf$/i.test(entry.name)) {
        const shard = entry.name.match(/-(\d{5})-of-\d{5}\.gguf$/i);
        if (/^mmproj/i.test(entry.name) || (shard && shard[1] !== '00001')) continue; // vision projectors and later shards are not models of their own
        let size = 0; try { size = statSync(path).size; } catch { continue; }
        const id = relative(dir, path).split(sep).join('/');
        files.push({ id, name: entry.name, size, model: ollamaNameFor(id) });
      }
    }
  };
  if (existsSync(dir)) walk(dir, 0);
  return files;
}

// A file id comes from the browser: it must name a scanned file, never an arbitrary path.
export function resolveModelFile(id, dir = modelsDir()) {
  const found = scanModelFiles(dir).find(f => f.id === id);
  if (!found) throw new Error('That model file was not found in the models folder');
  const path = resolve(dir, ...found.id.split('/'));
  if (!path.startsWith(resolve(dir) + sep)) throw new Error('Invalid model file');
  return { ...found, path };
}

const runOllama = (exe, args, { timeoutMs = 30 * 60 * 1000 } = {}) => new Promise((resolveRun, reject) => {
  const child = spawn(exe, args, { env: { ...process.env, OLLAMA_MODELS: join(DATA, 'ollama/data'), OLLAMA_HOST: '127.0.0.1:11434' }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let output = ''; const keep = chunk => { output = (output + chunk).slice(-4000); };
  child.stdout.on('data', keep); child.stderr.on('data', keep);
  const timer = setTimeout(() => { child.kill(); reject(new Error('Ollama took too long to import the file.')); }, timeoutMs);
  child.once('error', error => { clearTimeout(timer); reject(error); });
  child.once('exit', code => { clearTimeout(timer); code === 0 ? resolveRun(output) : reject(new Error(output.split(/\r?\n/).filter(Boolean).pop() || `ollama exited with code ${code}`)); });
});

async function waitForOllama(status, attempts = 40) {
  for (let i = 0; i < attempts; i++) { if ((await status()).online) return true; await new Promise(r => setTimeout(r, 500)); }
  return false;
}

export async function useModelFile(id, { dir = modelsDir(), status = localStatus, start = startLocal, exe = ollamaExecutable(), run = runOllama, fetcher = fetch, host = 'http://127.0.0.1:11434', wait = waitForOllama } = {}) {
  const file = resolveModelFile(id, dir);
  if (!exe) throw new Error('Portable Ollama is not installed yet. Install it from System → Ollama, then choose the file again.');
  let state = await status();
  if (!state.online) { await start(); if (!await wait(status)) throw new Error('Ollama did not start. Start the server in System → Ollama and try again.'); state = await status(); }
  let created = false;
  if (!state.models.some(m => m.name === file.model || m.name === `${file.model}:latest`)) {
    const folder = join(DATA, 'modelfiles'); mkdirSync(folder, { recursive: true });
    const modelfile = join(folder, `${file.model}.Modelfile`);
    writeFileSync(modelfile, `FROM ${file.path.split(sep).join('/')}\n`);
    await run(exe, ['create', file.model, '-f', modelfile]); created = true;
  }
  let res;
  try { res = await fetcher(`${host}/api/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: file.model, prompt: '', stream: false, keep_alive: '30m' }), signal: AbortSignal.timeout(180000) }); }
  catch (error) { throw new Error(`The model was imported but could not be loaded: ${error?.message || 'no response from Ollama'}`); }
  if (!res.ok) { let detail = ''; try { detail = (await res.json()).error || ''; } catch {} throw new Error(`The model was imported but could not be loaded${detail ? `: ${detail}` : ` (HTTP ${res.status})`}. It may need more memory than is free.`); }
  return { model: file.model, created, loaded: true, file: file.name };
}

export async function listWithState(dir = modelsDir(), status = localStatus) {
  const installed = new Set((await status()).models.map(m => m.name.replace(/:latest$/, '')));
  return { dir, files: scanModelFiles(dir).map(f => ({ ...f, registered: installed.has(f.model) })) };
}
