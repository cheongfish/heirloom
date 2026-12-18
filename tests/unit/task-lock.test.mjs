import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';

import { tempDir } from '../helpers/git-fixture.mjs';
import { withLock } from '../../skills/using-heirloom/lib/fsx.mjs';
import { withTaskLock } from '../../skills/using-heirloom/lib/task-lock.mjs';

const TASK = 't-20261112-3h7k2p9m';

/**
 * Enter `lock` and stay inside until the returned release is called.
 * @param {(fn: () => Promise<unknown>) => Promise<unknown>} lock
 */
async function hold(lock) {
  /** @type {(value?: unknown) => void} */
  let release = () => {};
  await new Promise((entered) => void lock(() => new Promise((r) => (entered(undefined), (release = r)))));
  return release;
}

test('withTaskLock: a held task lock is E_CONFLICT', async () => {
  const home = await tempDir('home');
  const release = await hold((fn) => withTaskLock(home, TASK, fn));
  await assert.rejects(withTaskLock(home, TASK, async () => 'never'), (err) => /** @type {any} */ (err).code === 'E_CONFLICT');
  release();
});

test('withTaskLock: another lock timing out inside the task stays E_TRANSIENT', async () => {
  const home = await tempDir('home');
  const other = path.join(home, 'events.jsonl');
  const release = await hold((fn) => withLock(other, fn));
  await assert.rejects(
    withTaskLock(home, TASK, () => withLock(other, async () => 'never', { timeoutMs: 50, retryMs: 10 })),
    (err) => /** @type {any} */ (err).code === 'E_TRANSIENT',
  );
  release();
});
