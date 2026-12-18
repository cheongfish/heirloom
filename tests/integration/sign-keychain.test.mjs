import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { tempDir } from '../helpers/git-fixture.mjs';
import { sign, verify } from '../../skills/using-heirloom/lib/sign.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
process.env.PATH = [path.join(ROOT, 'tests', 'helpers', 'fake-security'), process.env.PATH].join(path.delimiter);

const mac = { keystore: /** @type {const} */ ('macos-keychain') };

/** @param {string} id */
function record(id) {
  return {
    schemaVersion: 1,
    id,
    taskId: 't-20261112-00000000',
    kind: 'full',
    target: { sourceHash: `sha256:${'a'.repeat(64)}`, materials: {}, draftSha256: 'b'.repeat(64) },
    summary: { initial: ['a'], final: ['b'] },
    items: [{ index: 0, decision: 'approved' }],
    approver: { fingerprint: '', gitUser: 'Test <t@e>' },
    approvedAt: '2026-11-12T00:00:00Z',
  };
}

async function keychain() {
  const home = await tempDir('keychain');
  const store = path.join(home, 'fake-keychain.json');
  process.env.FAKE_SECURITY_STORE = store;
  process.env.FAKE_SECURITY_LOG = path.join(home, 'fake-security.log');
  delete process.env.FAKE_SECURITY_MODE;
  return { home, store };
}

test('a deleted keychain entry is replaced by a new key at the next signature', async () => {
  const { home, store } = await keychain();
  const old = await sign(home, record('ap-000000000001'), mac);
  await writeFile(store, '{}');
  const fresh = await sign(home, record('ap-000000000002'), mac);
  assert.notEqual(fresh.approver.fingerprint, old.approver.fingerprint);
  assert.deepEqual(await verify(home, fresh), { ok: true });
  assert.deepEqual(await verify(home, old), { ok: true });
});
