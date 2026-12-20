import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const temp = mkdtempSync(join(tmpdir(), 'snokcode-downloads-tests-'));
process.env.PORTABLE_AI_DATA_DIR = join(temp, 'data');
const { DownloadManager } = await import('../lib/downloads.mjs');
test.after(() => rmSync(temp, { recursive: true, force: true }));

const BODY = Buffer.from(Array.from({ length: 600000 }, (_, i) => (i * 31 + 7) % 251));
const SHA = createHash('sha256').update(BODY).digest('hex');
// A tiny file server with Range support and switchable failures.
async function fileServer() {
  const state = { mode: 'ok', cutAt: 200000, hits: [], status: 200 };
  const server = createServer((req, res) => {
    state.hits.push(req.headers.range || 'full');
    if (state.mode === 'status') { res.writeHead(state.status); return res.end('no'); }
    const range = /^bytes=(\d+)-/.exec(req.headers.range || ''); const start = range && state.mode !== 'ignore-range' ? Number(range[1]) : 0;
    if (start >= BODY.length) { res.writeHead(416, { 'Content-Range': `bytes */${BODY.length}` }); return res.end(); }
    const slice = BODY.subarray(start);
    if (range && state.mode !== 'ignore-range') res.writeHead(206, { 'Content-Length': slice.length, 'Content-Range': `bytes ${start}-${BODY.length - 1}/${BODY.length}` }); else res.writeHead(200, { 'Content-Length': slice.length });
    if (state.mode === 'cut' && start === 0) { res.write(slice.subarray(0, state.cutAt)); setTimeout(() => res.destroy(), 20); return; }
    if (state.mode === 'stall') { res.write(slice.subarray(0, 1000)); return; }
    if (state.mode === 'slow') { let off = 0; const tick = () => { if (res.destroyed) return; res.write(slice.subarray(off, off += 50000)); off < slice.length ? setTimeout(tick, 30) : res.end(); }; return tick(); }
    res.end(slice);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { state, url: `http://127.0.0.1:${server.address().port}/model.gguf`, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) };
}
const manager = (name, extra = {}) => new DownloadManager({ dir: join(temp, name), stateFile: join(temp, `${name}.json`), allowLoopback: true, backoffMs: [10, 10, 10], stallMs: 400, ...extra });
const finish = async (m, job) => { await m.waitFor(job.id); return m.view(m.get(job.id)); };

test('a download completes, reports exact progress, verifies the checksum and removes the .part file', async t => {
  const s = await fileServer(); t.after(s.close); s.state.mode = 'slow';
  const m = manager('ok'); const job = m.start({ url: s.url, relPath: 'owner__repo/model-Q4.gguf', size: BODY.length, sha256: SHA });
  await new Promise(r => setTimeout(r, 120));
  const mid = m.view(m.get(job.id)); assert.equal(mid.state, 'downloading'); assert.ok(mid.received > 0 && mid.received < BODY.length); assert.ok(mid.percent > 0 && mid.percent < 100); assert.equal(mid.percent, Math.floor(mid.received / BODY.length * 1000) / 10);
  const done = await finish(m, job); assert.equal(done.state, 'done'); assert.equal(done.percent, 100);
  const file = join(temp, 'ok', 'owner__repo', 'model-Q4.gguf'); assert.deepEqual(readFileSync(file), BODY); assert.ok(!existsSync(`${file}.part`));
  assert.equal(m.list().length, 1, 'a finished job is visible briefly so the page can celebrate'); assert.equal(m.list(Date.now() + 20000).length, 0, 'and then it disappears');
});
test('a dropped connection resumes from the bytes already on disk and the result is identical', async t => {
  const s = await fileServer(); t.after(s.close); s.state.mode = 'cut';
  const m = manager('cut'); const job = m.start({ url: s.url, relPath: 'cut.gguf', size: BODY.length, sha256: SHA });
  const done = await finish(m, job); assert.equal(done.state, 'done'); assert.deepEqual(readFileSync(join(temp, 'cut', 'cut.gguf')), BODY);
  assert.equal(s.state.hits[0], 'full'); assert.match(s.state.hits[1], /^bytes=\d+-$/); assert.ok(Number(s.state.hits[1].match(/\d+/)[0]) > 0, 'the retry asked only for the missing part');
});
test('after retries run out the job fails with a reason, keeps the part, and Resume finishes it', async t => {
  const s = await fileServer(); t.after(s.close); s.state.mode = 'status'; s.state.status = 503;
  const m = manager('retry', { retries: 1 }); const job = m.start({ url: s.url, relPath: 'retry.gguf', size: BODY.length });
  let done = await finish(m, job); assert.equal(done.state, 'failed'); assert.match(done.error.message, /HTTP 503/); assert.match(done.error.message, /Resume/);
  writeFileSync(join(temp, 'retry', 'retry.gguf.part'), BODY.subarray(0, 100000));
  s.state.mode = 'ok'; m.resume(job.id); done = await finish(m, job); assert.equal(done.state, 'done'); assert.deepEqual(readFileSync(join(temp, 'retry', 'retry.gguf')), BODY); assert.equal(s.state.hits.at(-1), 'bytes=100000-');
});
test('clear reasons: gated, missing, and a server that ignores Range', async t => {
  const s = await fileServer(); t.after(s.close);
  s.state.mode = 'status'; s.state.status = 403; let m = manager('gated'); let job = m.start({ url: s.url, relPath: 'g.gguf' }); let done = await finish(m, job);
  assert.equal(done.state, 'failed'); assert.match(done.error.message, /gated or private/); assert.match(done.error.message, /HF_TOKEN/); assert.equal(s.state.hits.length, 1, 'permission errors are not retried');
  s.state.status = 404; m = manager('missing'); job = m.start({ url: s.url, relPath: 'x.gguf' }); done = await finish(m, job); assert.match(done.error.message, /not found/);
  s.state.mode = 'ignore-range'; m = manager('norange'); writeFileSync(join(temp, 'norange.part.tmp'), ''); m.start({ url: s.url, relPath: 'n.gguf', size: BODY.length }); await m.waitFor(m.list()[0].id);
  const dir = join(temp, 'norange'); const pre = new DownloadManager({ dir, stateFile: join(temp, 'nr2.json'), allowLoopback: true }); writeFileSync(join(dir, 'p.gguf.part'), Buffer.alloc(5000, 9));
  job = pre.start({ url: s.url, relPath: 'p.gguf', size: BODY.length, sha256: SHA }); done = await finish(pre, job); assert.equal(done.state, 'done'); assert.deepEqual(readFileSync(join(dir, 'p.gguf')), BODY, 'restarted cleanly when Range was ignored');
});
test('corrupted data is rejected and deleted; a stalled connection is detected', async t => {
  const s = await fileServer(); t.after(s.close);
  let m = manager('hash'); let job = m.start({ url: s.url, relPath: 'bad.gguf', size: BODY.length, sha256: '0'.repeat(64) }); let done = await finish(m, job);
  assert.equal(done.state, 'failed'); assert.match(done.error.message, /corrupted/); assert.ok(!existsSync(join(temp, 'hash', 'bad.gguf')) && !existsSync(join(temp, 'hash', 'bad.gguf.part')));
  s.state.mode = 'stall'; m = manager('stall', { retries: 0 }); job = m.start({ url: s.url, relPath: 's.gguf', size: BODY.length }); done = await finish(m, job);
  assert.equal(done.state, 'failed'); assert.match(done.error.message, /No data was received for 0 seconds|stalled/); assert.ok(done.received > 0);
});
test('not enough disk space is reported before downloading; pause, cancel and restart recovery work', async t => {
  const s = await fileServer(); t.after(s.close);
  let m = manager('space', { freeSpace: async () => 1000 }); let job = m.start({ url: s.url, relPath: 'big.gguf', size: BODY.length }); let done = await finish(m, job);
  assert.equal(done.state, 'failed'); assert.match(done.error.message, /Not enough free disk space/);
  s.state.mode = 'slow'; m = manager('pause'); job = m.start({ url: s.url, relPath: 'p.gguf', size: BODY.length }); await new Promise(r => setTimeout(r, 100));
  m.pause(job.id); done = await finish(m, job); assert.equal(done.state, 'paused'); assert.equal(done.error, null); assert.ok(done.received > 0 && done.received < BODY.length);
  const saved = JSON.parse(readFileSync(join(temp, 'pause.json'), 'utf8')).jobs[0]; assert.equal(saved.state, 'paused');
  const reborn = manager('pause'); const again = reborn.list()[0]; assert.equal(again.state, 'paused'); assert.equal(again.received, statSync(join(temp, 'pause', 'p.gguf.part')).size);
  reborn.resume(again.id); done = await finish(reborn, again); assert.equal(done.state, 'done'); assert.deepEqual(readFileSync(join(temp, 'pause', 'p.gguf')), BODY);
  s.state.mode = 'slow'; m = manager('cancel'); job = m.start({ url: s.url, relPath: 'c.gguf', size: BODY.length }); await new Promise(r => setTimeout(r, 100)); m.cancel(job.id); await m.waitFor?.(job.id).catch(() => {}); await new Promise(r => setTimeout(r, 100));
  assert.equal(m.list().length, 0); assert.ok(!existsSync(join(temp, 'cancel', 'c.gguf.part')));
  m = manager('crash'); writeFileSync(join(temp, 'crash.json'), JSON.stringify({ jobs: [{ id: 'abc', url: s.url, relPath: 'k.gguf', size: BODY.length, state: 'downloading', received: 999 }] }));
  const crashed = manager('crash').list()[0]; assert.equal(crashed.state, 'paused'); assert.match(crashed.error.message, /Interrupted when the app closed/); assert.equal(crashed.received, 0, 'progress comes from the disk');
});
test('unsafe URLs and file names are refused', () => {
  const m = new DownloadManager({ dir: join(temp, 'safe'), stateFile: join(temp, 'safe.json') });
  assert.throws(() => m.start({ url: 'http://example.com/a.gguf', relPath: 'a.gguf' }), /https/); assert.throws(() => m.start({ url: 'http://127.0.0.1/a.gguf', relPath: 'a.gguf' }), /https/);
  for (const bad of ['../a.gguf', 'a/../b.gguf', '/abs.gguf', 'a.txt', '.hidden/a.gguf', 'a/b/c/d.gguf', 'a\\b.gguf', '']) assert.throws(() => m.start({ url: 'https://huggingface.co/x/resolve/main/a.gguf', relPath: bad }), /Invalid file name/, bad);
});
