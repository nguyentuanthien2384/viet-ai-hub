// Two independent connection pools point to the same state database.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const env = parseEnv(readFileSync('backend/.env', 'utf8'));
process.env.HUB_STATE_MONGODB_URI ||= env.HUB_STATE_MONGODB_URI || '';
if (!process.env.HUB_STATE_MONGODB_URI) {
  console.error('Missing HUB_STATE_MONGODB_URI');
  process.exit(1);
}
const a = await import('../backend/shared-state.js?pool=a');
const b = await import('../backend/shared-state.js?pool=b');
const owner = randomUUID();
const key = owner + ':integration';
try {
  const now = Date.now();
  assert.equal(await a.consumeQuota(owner, now, 1), 0);
  assert.ok((await b.consumeQuota(owner, now, 1)) > 0);
  console.log('PASS shared limit');
  const current = await a.acquireChat(key, 60000);
  assert.deepEqual(current.history, []);
  await assert.rejects(b.acquireChat(key, 60000), { status: 409 });
  const entry = { role: 'user', content: 'integration check' };
  await current.finish([entry]);
  const pending = await b.acquireChat(key, 60000);
  assert.deepEqual(pending.history, [entry]);
  await a.resetChat(key);
  const fresh = await a.acquireChat(key, 60000);
  await pending.finish([entry]);
  await fresh.finish([]);
  const reopened = await b.acquireChat(key, 60000);
  assert.deepEqual(reopened.history, []);
  console.log('PASS session lock, shared history, reset and late completion');
} catch (error) {
  console.error('FAIL shared state', error.name);
  process.exitCode = 1;
} finally {
  await a.resetChat(key).catch(() => {});
  await Promise.all([a.closeState(), b.closeState()]);
}
