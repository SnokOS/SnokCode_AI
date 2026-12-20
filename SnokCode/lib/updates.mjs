// Application updates for Snok Code AI.
// Updates are fetched from https://github.com/SnokOS/SnokCode_AI. A portable folder
// (no .git) is updated by downloading the branch archive and replacing app files while
// keeping data, engine, models and node_modules untouched.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync, copyFileSync, rmSync, statSync, chmodSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { ROOT } from './paths.mjs';
import { APP } from './app-info.mjs';
import { run as runCommand } from './runtime.mjs';

export const UPDATE_REPO = 'SnokOS/SnokCode_AI';
export const UPDATE_REPO_URL = 'https://github.com/SnokOS/SnokCode_AI';
export const UPDATE_BRANCH = 'main';
export const UPDATE_ARCHIVE_URL = `https://github.com/${UPDATE_REPO}/archive/refs/heads/${UPDATE_BRANCH}.tar.gz`;

export function compareVersions(a, b) {
  const parse = value => String(value || '').trim().replace(/^v/i, '').split(/[.-]/).map(part => Number.parseInt(part, 10) || 0);
  const left = parse(a), right = parse(b), length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) {
    const x = left[i] || 0, y = right[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

function repoUrlFor(repo) { return `https://github.com/${repo}`; }
function archiveUrlFor(repo, branch) { return `https://github.com/${repo}/archive/refs/heads/${branch}.tar.gz`; }

export async function checkForUpdate({ fetcher = fetch, repo = UPDATE_REPO, branch = UPDATE_BRANCH } = {}) {
  const currentVersion = APP.version;
  const rawUrl = `https://raw.githubusercontent.com/${repo}/${branch}/SnokCode/package.json`;
  let response;
  try {
    response = await fetcher(rawUrl, { headers: { 'User-Agent': 'SnokCode-AI' }, signal: AbortSignal.timeout(15000), redirect: 'follow' });
  } catch (error) {
    throw new Error(`Could not check for updates: ${error.message}`);
  }
  if (!response?.ok) throw new Error(`Could not check for updates: GitHub returned HTTP ${response?.status || 0}`);
  let pkg;
  try { pkg = await response.json(); } catch { throw new Error('Update check returned an invalid response'); }
  const latestVersion = String(pkg?.version || '').trim();
  if (!/^\d+\.\d+\.\d+/.test(latestVersion)) throw new Error('Update check returned an invalid version');
  let latestCommit = null, latestMessage = null, publishedAt = null;
  try {
    const commitRes = await fetcher(`https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`, { headers: { 'User-Agent': 'SnokCode-AI', Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000), redirect: 'follow' });
    if (commitRes?.ok) {
      const commit = await commitRes.json();
      const data = Array.isArray(commit) ? commit[0] : commit;
      latestCommit = data?.sha || null;
      latestMessage = data?.commit?.message || null;
      publishedAt = data?.commit?.author?.date || data?.commit?.committer?.date || null;
    }
  } catch { /* commit details are optional */ }
  return {
    currentVersion,
    latestVersion,
    updateAvailable: compareVersions(latestVersion, currentVersion) > 0,
    latestCommit,
    latestMessage,
    publishedAt,
    repoUrl: repoUrlFor(repo),
    archiveUrl: archiveUrlFor(repo, branch),
    branch,
    checkedAt: new Date().toISOString()
  };
}

function safeRelativePath(raw) {
  const parts = String(raw || '').replace(/\\/g, '/').split('/').filter(part => part && part !== '.');
  if (!parts.length || parts.some(part => part === '..')) return null;
  return parts.join('/');
}

// Minimal tar.gz extractor used when the system tar command is unavailable.
export function extractTarGz(buffer, destination) {
  const tar = gunzipSync(buffer);
  let offset = 0, longName = null, paxPath = null;
  const readString = (start, length) => tar.subarray(start, start + length).toString('utf8').replace(/\0.*$/, '');
  while (offset + 512 <= tar.length) {
    const headerOffset = offset;
    const header = tar.subarray(headerOffset, headerOffset + 512);
    if (header.every(byte => byte === 0)) break;
    const sizeText = readString(headerOffset + 124, 12).trim();
    const size = Number.parseInt(sizeText || '0', 8) || 0;
    const type = String.fromCharCode(header[156] || 48);
    const mode = Number.parseInt(readString(headerOffset + 100, 8).trim() || '0', 8);
    const dataStart = headerOffset + 512, dataEnd = dataStart + size;
    const data = tar.subarray(dataStart, Math.min(dataEnd, tar.length));
    offset = dataStart + Math.ceil(size / 512) * 512;
    if (type === 'L') { longName = data.toString('utf8').replace(/\0.*$/, ''); continue; }
    if (type === 'x' || type === 'g') {
      if (type === 'x') {
        const text = data.toString('utf8');
        let cursor = 0;
        while (cursor < text.length) {
          const space = text.indexOf(' ', cursor); if (space < 0) break;
          const length = Number.parseInt(text.slice(cursor, space), 10); if (!length || length <= 0) break;
          const record = text.slice(space + 1, cursor + length).replace(/\n$/, '');
          const eq = record.indexOf('=');
          if (eq > 0 && record.slice(0, eq) === 'path') paxPath = record.slice(eq + 1);
          cursor += length;
        }
      }
      continue;
    }
    const prefix = readString(headerOffset + 345, 155);
    const base = readString(headerOffset, 100);
    const name = paxPath || longName || (prefix ? `${prefix}/${base}` : base);
    longName = null; paxPath = null;
    const relative = safeRelativePath(name);
    if (!relative) continue;
    const target = join(destination, ...relative.split('/'));
    if (!target.startsWith(destination)) continue;
    if (type === '5') { mkdirSync(target, { recursive: true }); continue; }
    if (type === '0' || type === '\0' || type === '7') {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, data);
      if (mode & 0o111) { try { chmodSync(target, mode & 0o777); } catch {} }
    }
  }
}

function findExtractedRoot(directory) {
  if (!existsSync(directory)) return null;
  const entries = readdirSync(directory, { withFileTypes: true }).filter(entry => entry.isDirectory());
  if (entries.length === 1) return join(directory, entries[0].name);
  return entries.length ? directory : null;
}

function isProtectedPath(relative, appRoot) {
  const normalized = relative.replace(/\\/g, '/');
  const protectedPaths = appRoot
    ? ['data', 'engine', 'models', 'node_modules', '.git']
    : ['SnokCode/data', 'SnokCode/engine', 'SnokCode/models', 'SnokCode/node_modules', '.git', 'SnokCode/.git'];
  return protectedPaths.some(prefix => normalized === prefix || normalized.startsWith(`${prefix}/`));
}

function copyTree(source, destination, { appRoot = false, relative = '' } = {}) {
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const rel = relative ? `${relative}/${entry.name}` : entry.name;
    if (isProtectedPath(rel, appRoot)) continue;
    const from = join(source, entry.name), to = join(destination, entry.name);
    if (entry.isDirectory()) {
      mkdirSync(to, { recursive: true });
      copyTree(from, to, { appRoot, relative: rel });
    } else if (entry.isFile()) {
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(from, to);
      try { const mode = statSync(from).mode; if (mode & 0o111) chmodSync(to, mode & 0o777); } catch {}
    }
  }
}

function readTargetVersion(target, appRoot) {
  const candidates = appRoot ? [join(target, 'package.json')] : [join(target, 'SnokCode', 'package.json'), join(target, 'package.json')];
  for (const file of candidates) {
    try { const pkg = JSON.parse(readFileSync(file, 'utf8')); if (pkg?.version) return pkg.version; } catch {}
  }
  return null;
}

export async function applyUpdate({ fetcher = fetch, runner, target = dirname(ROOT), repo = UPDATE_REPO, branch = UPDATE_BRANCH, onOutput = () => {} } = {}) {
  let output = '';
  const log = text => { if (!text) return; output += text; onOutput(text); };
  const targetIsAppRoot = (() => { try { return JSON.parse(readFileSync(join(target, 'package.json'), 'utf8')).name === 'snokcode-ai'; } catch { return basename(target) === 'SnokCode'; } })();

  if (existsSync(join(target, '.git'))) {
    const exec = runner || runCommand;
    try {
      log(`Updating ${repo} (${branch}) with git…\n`);
      const fetchOut = await exec('git', ['-C', target, 'fetch', '--all', '--prune'], { onOutput: log });
      if (typeof fetchOut === 'string') log(fetchOut);
      const pullOut = await exec('git', ['-C', target, 'pull', '--ff-only', 'origin', branch], { onOutput: log });
      if (typeof pullOut === 'string') log(pullOut);
      return { ok: true, method: 'git', version: readTargetVersion(target, targetIsAppRoot), branch, repoUrl: repoUrlFor(repo), output };
    } catch (error) {
      log(`Git update failed (${error.message}); trying the release archive instead…\n`);
    }
  }

  const archiveUrl = archiveUrlFor(repo, branch);
  log(`Downloading ${archiveUrl}…\n`);
  let response;
  try {
    response = await fetcher(archiveUrl, { headers: { 'User-Agent': 'SnokCode-AI' }, signal: AbortSignal.timeout(120000), redirect: 'follow' });
  } catch (error) {
    throw new Error(`Could not download the update: ${error.message}`);
  }
  if (!response?.ok) throw new Error(`Could not download the update: GitHub returned HTTP ${response?.status || 0}`);
  let buffer;
  if (typeof response.arrayBuffer === 'function') buffer = Buffer.from(await response.arrayBuffer());
  else if (typeof response.buffer === 'function') buffer = Buffer.from(await response.buffer());
  else throw new Error('Update download returned an invalid response');

  const workRoot = join(targetIsAppRoot ? target : join(target, 'SnokCode'), 'data', 'updates');
  const stamp = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  const archivePath = join(workRoot, `update-${stamp}.tar.gz`);
  const extractDir = join(workRoot, `extract-${stamp}`);
  mkdirSync(extractDir, { recursive: true });
  writeFileSync(archivePath, buffer);
  let extractedRoot = null, runnerError = null;
  try {
    if (runner) {
      try {
        const tarOutput = await runner(process.platform === 'win32' ? 'tar.exe' : 'tar', ['-xzf', archivePath, '-C', extractDir], { onOutput: log });
        if (typeof tarOutput === 'string') log(tarOutput);
      } catch (error) { runnerError = error; log(`System tar failed (${error.message}); using the built-in extractor…\n`); }
    }
    extractedRoot = findExtractedRoot(extractDir);
    if (!extractedRoot) {
      try { extractTarGz(buffer, extractDir); } catch (error) { throw runnerError || error; }
      extractedRoot = findExtractedRoot(extractDir);
    }
    if (!extractedRoot) throw new Error('The update archive did not contain any files');
    const sourceBase = targetIsAppRoot && existsSync(join(extractedRoot, 'SnokCode')) ? join(extractedRoot, 'SnokCode') : extractedRoot;
    log('Applying updated files…\n');
    copyTree(sourceBase, target, { appRoot: targetIsAppRoot });
    const version = readTargetVersion(target, targetIsAppRoot);
    log(`Update applied${version ? ` (v${version})` : ''}.\n`);
    return { ok: true, method: 'archive', version, branch, repoUrl: repoUrlFor(repo), archiveUrl, output };
  } finally {
    try { rmSync(extractDir, { recursive: true, force: true }); } catch {}
    try { rmSync(archivePath, { force: true }); } catch {}
  }
}
