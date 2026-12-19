// One ~/.heirloom is shared by host plugins of different versions. Index files must stay
// readable both ways between this code and 0.5.7, whose schema is pinned in tests/fixtures.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { tempDir } from '../helpers/git-fixture.mjs';
import { readIndex, updateIndex } from '../../skills/using-heirloom/lib/store.mjs';
import { homePaths } from '../../skills/using-heirloom/lib/paths.mjs';
import { indexSchema, validate } from '../../skills/using-heirloom/lib/schema.mjs';
import { indexSchema as indexSchema057, validate as validate057 } from '../fixtures/heirloom-0.5.7/schema.mjs';

const at = '2026-12-01T00:00:00.000Z';
const index057 = {
  schemaVersion: 1,
  worktrees: { 'w-1': { repoId: 'r-0123456789', path: '/repo', lastSeen: at } },
  tasks: { 'w-1|main|': 't-20261201-abcdefgh' },
  reminders: {},
  lastFetch: {},
  mergeGateNoticed: { 'r-0123456789': at },
};

/** @param {string} home @param {unknown} value */
async function writeRaw(home, value) {
  const file = homePaths(home).index;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value));
}

/** @param {string} home */
async function readRaw(home) {
  return JSON.parse(await readFile(homePaths(home).index, 'utf8'));
}

test('the fixture index is valid under the pinned 0.5.7 schema', () => {
  assert.deepEqual(validate057(indexSchema057, index057), []);
  assert.deepEqual(validate057(indexSchema057, { ...index057, lastFetch: { 'r-0123456789': at } }), []);
});

test('an index written by 0.5.7 is read by the current code, with lastFetch empty or filled', async () => {
  for (const lastFetch of [{}, { 'r-0123456789': at }]) {
    const home = await tempDir('home');
    await writeRaw(home, { ...index057, lastFetch });
    const index = await readIndex(home);
    assert.deepEqual(index.tasks, index057.tasks);
  }
});

test('the current index schema accepts an index without lastFetch', async () => {
  const { lastFetch: _, ...withoutLastFetch } = index057;
  assert.deepEqual(validate(indexSchema, withoutLastFetch), []);
  const home = await tempDir('home');
  await writeRaw(home, withoutLastFetch);
  assert.deepEqual((await readIndex(home)).tasks, index057.tasks);
});

test('an index the current code writes passes the 0.5.7 schema', async () => {
  const fresh = await tempDir('home');
  await updateIndex(fresh, (index) => {
    index.tasks['w-1|main|'] = 't-20261201-abcdefgh';
  });
  assert.deepEqual(validate057(indexSchema057, await readRaw(fresh)), []);

  const { lastFetch: _, ...withoutLastFetch } = index057;
  const migrated = await tempDir('home');
  await writeRaw(migrated, withoutLastFetch);
  await updateIndex(migrated, () => {});
  assert.deepEqual(validate057(indexSchema057, await readRaw(migrated)), [], 'lastFetch is written back for 0.5.7 readers');
});
