// Resumable file downloads into the models folder. A download writes <name>.part, continues from the bytes already on disk
// (HTTP Range) after any interruption or restart, checks the size and the SHA-256 when known, and only then renames the file.
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { statfs } from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { once } from 'node:events';
import { DATA } from './paths.mjs';
import { modelsDir } from './model-files.mjs';
import { writeJSON } from './config.mjs';

const MB = 1024 * 1024;
export const downloadMessages = {
  gated: status => `Access was refused (HTTP ${status}). This model is gated or private: open its page on Hugging Face, accept the license, then start SnokCode AI with an HF_TOKEN environment variable.`,
  notFound: () => 'The file was not found (HTTP 404). It may have been renamed or removed.',
  disk: (need, free) => `Not enough free disk space: ${(need / 1e9).toFixed(1)} GB still to download but only ${(free / 1e9).toFixed(1)} GB free. Free some space and press Resume.`,
  full: () => 'The disk is full. Free some space and press Resume; the part already downloaded is kept.',
  denied: () => 'No permission to write in the models folder. Check the folder permissions.',
  stalled: seconds => `No data was received for ${seconds} seconds (the connection stalled).`,
  early: pct => `The connection closed early at ${pct}%.`,
  checksum: () => 'The downloaded file is corrupted (checksum mismatch). It was deleted; start the download again.'
};
class Fatal extends Error { constructor(message, code) { super(message); this.code = code; this.fatal = true; } }

export class DownloadManager {
  constructor({ dir, stateFile, fetcher = fetch, headersFor = () => ({}), stallMs = 30000, retries = 3, backoffMs = [1000, 3000, 8000], allowLoopback = false, freeSpace } = {}) {
    Object.assign(this, { fetcher, headersFor, stallMs, retries, backoffMs, allowLoopback });
    this.dirOverride = dir; this.stateFileOverride = stateFile; this.freeSpace = freeSpace || (async path => { const s = await statfs(path); return s.bavail * s.bsize; });
    this.jobs = new Map(); this.controllers = new Map(); this.loaded = false;
  }
  get dir() { return this.dirOverride || modelsDir(); }
  get stateFile() { return this.stateFileOverride || join(DATA, 'downloads.json'); }
  load() {
    if (this.loaded) return; this.loaded = true;
    try {
      for (const job of JSON.parse(readFileSync(this.stateFile, 'utf8')).jobs || []) {
        if (!job?.id || !job.relPath || !job.url) continue;
        job.received = this.partSize(job); // trust the disk, not the saved number
        if (job.state === 'downloading' || job.state === 'queued' || job.state === 'verifying') { job.state = 'paused'; job.error = { message: `Interrupted when the app closed. Press Resume to continue from ${this.pct(job)}%.` }; }
        job.speed = 0; this.jobs.set(job.id, job);
      }
    } catch {}
  }
  persist() { try { mkdirSync(dirname(this.stateFile), { recursive: true }); writeJSON(this.stateFile, { jobs: [...this.jobs.values()].filter(j => j.state !== 'done' && j.state !== 'cancelled') }); } catch {} }
  finalPath(job) { return join(resolve(this.dir), ...job.relPath.split('/')); }
  partSize(job) { try { return statSync(`${this.finalPath(job)}.part`).size; } catch { return 0; } }
  pct(job) { return job.size ? Math.min(100, Math.floor(job.received / job.size * 1000) / 10) : 0; }
  view(job) { const { controller, ...rest } = job; return { ...rest, percent: this.pct(job), etaSec: job.speed > 0 && job.size ? Math.ceil((job.size - job.received) / job.speed) : null }; }
  list(now = Date.now()) { this.load(); return [...this.jobs.values()].filter(j => j.state !== 'done' || now - j.finishedAt < 8000).map(j => this.view(j)); }

  start({ url, relPath, label = '', source = 'web', size = null, sha256 = null }) {
    this.load();
    const u = new URL(url);
    if (!(u.protocol === 'https:' || (this.allowLoopback && u.protocol === 'http:' && /^(127\.0\.0\.1|localhost)$/.test(u.hostname)))) throw new Error('Only https downloads are allowed');
    if (!/^[\w.()+ -]+(\/[\w.()+ -]+){0,2}$/.test(relPath) || relPath.split('/').some(p => p === '..' || p === '.' || p.startsWith('.')) || !/\.gguf$/i.test(relPath)) throw new Error('Invalid file name');
    const duplicate = [...this.jobs.values()].find(j => j.relPath === relPath && !['done', 'cancelled'].includes(j.state));
    if (duplicate) { if (['paused', 'failed'].includes(duplicate.state)) this.resume(duplicate.id); return this.view(duplicate); }
    const job = { id: randomUUID(), url, relPath, label: label || basename(relPath), source, size: size ? Number(size) : null, sha256: sha256 || null, received: 0, state: 'queued', error: null, speed: 0, startedAt: Date.now(), attempt: 0 };
    job.received = this.partSize(job); this.jobs.set(job.id, job); this.persist(); this.run(job); return this.view(job);
  }
  get(id) { this.load(); const job = this.jobs.get(id); if (!job) throw new Error('Download not found'); return job; }
  pause(id) { const job = this.get(id); if (job.state === 'downloading' || job.state === 'queued') { job.userStopped = 'pause'; this.controllers.get(id)?.abort(); if (!this.controllers.has(id)) { job.state = 'paused'; } } this.persist(); return this.view(job); }
  resume(id) { const job = this.get(id); if (['paused', 'failed'].includes(job.state)) { job.error = null; job.userStopped = null; job.attempt = 0; job.state = 'queued'; this.persist(); this.run(job); } return this.view(job); }
  cancel(id) {
    const job = this.get(id); job.userStopped = 'cancel'; this.controllers.get(id)?.abort();
    if (!this.controllers.has(id)) this.discard(job); return { id, state: 'cancelled' };
  }
  discard(job) { job.state = 'cancelled'; try { rmSync(`${this.finalPath(job)}.part`, { force: true }); } catch {} this.jobs.delete(job.id); this.persist(); }
  async waitFor(id) { await this.running?.get(id); return this.view(this.get(id)); }

  run(job) {
    this.running ||= new Map();
    const promise = this.execute(job).catch(() => {}).finally(() => this.running.delete(job.id)); this.running.set(job.id, promise); return promise;
  }
  async execute(job) {
    for (;;) {
      if (job.userStopped) break;
      job.state = 'downloading'; this.persist();
      try { await this.attempt(job); return; }
      catch (error) {
        if (job.userStopped === 'cancel') return this.discard(job);
        if (job.userStopped === 'pause') { job.state = 'paused'; job.error = null; job.speed = 0; this.persist(); return; }
        const transient = !error.fatal;
        if (transient && job.attempt < this.retries) { const wait = this.backoffMs[Math.min(job.attempt, this.backoffMs.length - 1)]; job.attempt++; job.state = 'retrying'; job.error = { message: `${error.message} Retrying (${job.attempt}/${this.retries})…`, transient: true }; await new Promise(r => setTimeout(r, wait)); continue; }
        job.state = 'failed'; job.speed = 0; job.received = this.partSize(job);
        job.error = { message: transient ? `${error.message} The part already downloaded (${this.pct(job)}%) is kept: press Resume to continue.` : error.message, code: error.code || null };
        this.persist(); return;
      }
    }
    if (job.userStopped === 'cancel') this.discard(job); else if (job.userStopped === 'pause') { job.state = 'paused'; this.persist(); }
  }
  async attempt(job) {
    const final = this.finalPath(job), part = `${final}.part`;
    mkdirSync(dirname(final), { recursive: true });
    if (existsSync(final) && job.size && statSync(final).size === job.size) { this.finish(job, final); return; }
    job.received = this.partSize(job);
    if (job.size && job.received > job.size) { rmSync(part, { force: true }); job.received = 0; }
    const controller = new AbortController(); this.controllers.set(job.id, controller);
    let stallTimer; const arm = () => { clearTimeout(stallTimer); stallTimer = setTimeout(() => { controller.stalled = true; controller.abort(); }, this.stallMs); }; arm();
    try {
      const headers = { 'User-Agent': 'SnokCode-AI', ...this.headersFor(job.url) }; if (job.received > 0) headers.Range = `bytes=${job.received}-`;
      let res; try { res = await this.fetcher(job.url, { headers, signal: controller.signal, redirect: 'follow' }); } catch (error) { throw this.networkError(error, controller, job); }
      if (res.status === 416) { // the server says our offset is not valid: the part is complete or stale
        if (job.size && job.received === job.size) { await this.verifyAndFinish(job, part, final); return; }
        rmSync(part, { force: true }); job.received = 0; throw new Error('The saved part did not match the server; starting again from the beginning.');
      }
      if (res.status === 401 || res.status === 403) throw new Fatal(downloadMessages.gated(res.status), 'gated');
      if (res.status === 404) throw new Fatal(downloadMessages.notFound(), 'not-found');
      if (res.status === 429 || res.status >= 500) throw new Error(`The server answered HTTP ${res.status}.`);
      if (!res.ok) throw new Fatal(`The server answered HTTP ${res.status}.`, 'http');
      let append = false;
      if (res.status === 206) {
        const range = String(res.headers.get('content-range') || '').match(/bytes (\d+)-(\d+)\/(\d+|\*)/);
        if (!range || Number(range[1]) !== job.received) { rmSync(part, { force: true }); job.received = 0; throw new Error('The server resumed at the wrong position; starting again.'); }
        if (range[3] !== '*') job.size = Number(range[3]); append = true;
      } else { // 200: the server ignored Range, so the whole file comes again
        job.received = 0; const length = Number(res.headers.get('content-length')); if (length > 0) job.size = length;
      }
      const remaining = job.size ? job.size - job.received : 0;
      if (remaining) { let free; try { free = await this.freeSpace(dirname(final)); } catch { free = Infinity; } if (free < remaining + 50 * MB) throw new Fatal(downloadMessages.disk(remaining, free), 'disk'); }
      const out = createWriteStream(part, { flags: append ? 'a' : 'w' });
      const failed = new Promise((_, reject) => out.once('error', reject)); failed.catch(() => {});
      let windowStart = Date.now(), windowBytes = 0;
      try {
        for await (const chunk of res.body) {
          arm(); if (!out.write(chunk)) await Promise.race([once(out, 'drain'), failed]);
          job.received += chunk.length; windowBytes += chunk.length;
          const elapsed = Date.now() - windowStart; if (elapsed >= 700) { const rate = windowBytes / (elapsed / 1000); job.speed = job.speed ? job.speed * 0.6 + rate * 0.4 : rate; windowStart = Date.now(); windowBytes = 0; }
        }
        out.end(); await Promise.race([once(out, 'finish'), failed]);
      } catch (error) { out.destroy(); throw this.networkError(error, controller, job); }
      job.speed = 0; job.attempt = 0;
      if (job.size && job.received < job.size) throw new Error(downloadMessages.early(this.pct(job)));
      await this.verifyAndFinish(job, part, final);
    } finally { clearTimeout(stallTimer); this.controllers.delete(job.id); }
  }
  networkError(error, controller, job) {
    if (error instanceof Fatal) return error;
    if (job.userStopped) return error;
    if (controller.stalled) return new Error(downloadMessages.stalled(Math.round(this.stallMs / 1000)));
    if (error?.code === 'ENOSPC') return new Fatal(downloadMessages.full(), 'ENOSPC');
    if (error?.code === 'EACCES' || error?.code === 'EPERM') return new Fatal(downloadMessages.denied(), error.code);
    const code = error?.cause?.code || error?.code || ''; const reason = { ENOTFOUND: 'the server name could not be found (no internet?)', ECONNREFUSED: 'the connection was refused', ECONNRESET: 'the connection was reset', ETIMEDOUT: 'the connection timed out', EAI_AGAIN: 'the network is unreachable' }[code];
    return new Error(`The connection was interrupted${reason ? `: ${reason}` : ''}.`);
  }
  async verifyAndFinish(job, part, final) {
    if (job.sha256) {
      job.state = 'verifying'; this.persist();
      const hash = createHash('sha256'); for await (const chunk of createReadStream(part)) hash.update(chunk);
      if (hash.digest('hex') !== job.sha256.toLowerCase()) { rmSync(part, { force: true }); job.received = 0; throw new Fatal(downloadMessages.checksum(), 'checksum'); }
    }
    renameSync(part, final); this.finish(job, final);
  }
  finish(job, final) { job.state = 'done'; job.received = job.size || statSync(final).size; job.size ||= job.received; job.speed = 0; job.error = null; job.finishedAt = Date.now(); this.persist(); }
}
