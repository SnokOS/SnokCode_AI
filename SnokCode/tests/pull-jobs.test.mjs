import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
const lm = await import('../lib/local-models.mjs');

async function fakeOllama(handler) { const server = createServer(handler); await new Promise(r => server.listen(0, '127.0.0.1', r)); return { host: `http://127.0.0.1:${server.address().port}`, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) }; }
const until = async (check, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { const value = check(); if (value) return value; await new Promise(r => setTimeout(r, 15)); } throw new Error('timed out waiting'); };
const job = model => lm.pullJobs().find(j => j.model === model);

test('overall progress adds up every layer instead of showing only the current one', async () => {
  let release; const gate = new Promise(r => { release = r; });
  const ollama = await fakeOllama((req, res) => { req.resume(); res.writeHead(200); res.write('{"status":"pulling manifest"}\n'); res.write('{"status":"pulling aaa","digest":"sha256:aaa","total":9000,"completed":9000}\n{"status":"pulling bbb","digest":"sha256:bbb","total":1000,"completed":250}\n');
    gate.then(() => { res.write('{"status":"pulling bbb","digest":"sha256:bbb","total":1000,"completed":1000}\n{"status":"verifying sha256 digest"}\n{"status":"writing manifest"}\n{"status":"success"}\n'); res.end(); }); });
  try {
    lm.startPull('multi:layer', { host: ollama.host }); await until(() => job('multi:layer')?.total === 10000);
    const mid = job('multi:layer'); assert.equal(mid.state, 'downloading'); assert.equal(mid.completed, 9250); assert.equal(Math.floor(mid.completed / mid.total * 1000) / 10, 92.5);
    release(); await until(() => job('multi:layer')?.state === 'done'); assert.equal(job('multi:layer').completed, 10000); assert.deepEqual(lm.pullProgress(), [], 'finished jobs are not active');
    assert.equal(lm.pullJobs(Date.now() + 20000).find(j => j.model === 'multi:layer'), undefined, 'finished jobs disappear after a few seconds');
  } finally { await ollama.close(); }
});
test('a failed download keeps its reason until dismissed, and starting again clears it', async () => {
  let fail = true;
  const ollama = await fakeOllama((req, res) => { req.resume(); res.writeHead(200); res.write('{"status":"pulling manifest"}\n'); if (fail) res.end('{"error":"pull model manifest: file does not exist"}\n'); else res.end('{"status":"success"}\n'); });
  try {
    lm.startPull('missing:model', { host: ollama.host }); await until(() => job('missing:model')?.state === 'failed');
    assert.match(job('missing:model').error, /file does not exist/); assert.equal(lm.pullProgress().length, 0);
    fail = false; lm.startPull('missing:model', { host: ollama.host }); await until(() => job('missing:model')?.state === 'done'); lm.dismissPull('missing:model'); assert.equal(job('missing:model'), undefined);
  } finally { await ollama.close(); }
  assert.throws(() => lm.startPull('bad name; rm'), /Invalid Ollama model name/);
});
test('a stream that ends early or a stopped server is explained, and a download can be cancelled', async () => {
  const cut = await fakeOllama((req, res) => { req.resume(); res.writeHead(200); res.end('{"status":"pulling aaa","digest":"sha256:aaa","total":100,"completed":40}\n'); });
  try { lm.startPull('cut:early', { host: cut.host }); await until(() => job('cut:early')?.state === 'failed'); assert.match(job('cut:early').error, /ended before Ollama reported success.*Resume/); } finally { await cut.close(); }
  lm.startPull('nobody:home', { host: 'http://127.0.0.1:1' }); await until(() => job('nobody:home')?.state === 'failed'); assert.match(job('nobody:home').error, /Ollama is not running/);
  const slow = await fakeOllama((req, res) => { req.resume(); res.writeHead(200); res.write('{"status":"pulling aaa","digest":"sha256:aaa","total":100,"completed":10}\n'); });
  try {
    lm.startPull('slow:one', { host: slow.host }); await until(() => job('slow:one')?.completed === 10); assert.throws(() => lm.startPull('slow:one', { host: slow.host }), /already downloading/);
    lm.cancelPull('slow:one'); await until(() => !job('slow:one')); assert.deepEqual(lm.pullProgress(), []);
  } finally { await slow.close(); }
});
