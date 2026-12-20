import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const temp = mkdtempSync(join(tmpdir(), 'snokcode-lock-tests-'));
process.env.PORTABLE_AI_DATA_DIR = join(temp, 'data');
const { acquireInstallLock, lockIsStale } = await import('../lib/runtime.mjs');
test.after(() => rmSync(temp, { recursive: true, force: true }));

const makeLock = (name, owner, ageMs = 0) => {
  const lock = join(temp, name); mkdirSync(lock, { recursive: true });
  if (owner) writeFileSync(join(lock, 'owner.json'), JSON.stringify(owner));
  const when = new Date(Date.now() - ageMs); utimesSync(lock, when, when); return lock;
};
const deadPid = spawnSync(process.execPath, ['-e', '']).pid;

test('a fresh lock is created with its owner recorded', () => {
  const lock = join(temp, 'fresh'); acquireInstallLock(lock);
  assert.ok(existsSync(join(lock, 'owner.json'))); assert.equal(lockIsStale(lock), false);
  assert.throws(() => acquireInstallLock(lock), /already running/);
});
test('a lock left by a dead process is cleared automatically', () => {
  const lock = makeLock('dead', { pid: deadPid, started: Date.now() });
  assert.equal(lockIsStale(lock), true); acquireInstallLock(lock);
  assert.equal(JSON.parse(readJson(join(lock, 'owner.json'))).pid, process.pid);
});
test('a lock from an older version (no owner file) is cleared once it is a few minutes old', () => {
  assert.equal(lockIsStale(makeLock('old-no-owner', null, 10 * 60 * 1000)), true);
  const young = makeLock('young-no-owner', null, 10 * 1000); assert.equal(lockIsStale(young), false);
  assert.throws(() => acquireInstallLock(young), /already running/);
  const old = makeLock('old-no-owner2', null, 10 * 60 * 1000); acquireInstallLock(old); assert.ok(existsSync(join(old, 'owner.json')));
});
test('a live installer keeps its lock, but a lock older than two hours is treated as abandoned', () => {
  const live = makeLock('live', { pid: process.ppid, started: Date.now() });
  assert.equal(lockIsStale(live), false); assert.throws(() => acquireInstallLock(live), /already running/);
  assert.equal(lockIsStale(makeLock('recycled', { pid: process.ppid, started: Date.now() - 3 * 3600 * 1000 })), true);
  assert.equal(lockIsStale(makeLock('mine', { pid: process.pid, started: 1 })), false, 'a lock held by this process is never stale');
});
test('a missing lock directory counts as stale and unreadable owner data does not crash', () => {
  assert.equal(lockIsStale(join(temp, 'does-not-exist')), true);
  const lock = makeLock('garbage', null, 0); writeFileSync(join(lock, 'owner.json'), '{not json'); assert.equal(lockIsStale(lock), false, 'a young half-written lock is respected');
  const old = new Date(Date.now() - 10 * 60 * 1000); utimesSync(lock, old, old); assert.equal(lockIsStale(lock), true);
});
import { readFileSync } from 'node:fs';
function readJson(path) { return readFileSync(path, 'utf8'); }
