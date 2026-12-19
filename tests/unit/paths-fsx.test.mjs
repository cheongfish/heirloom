import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import { tempDir } from '../helpers/git-fixture.mjs';
import { heirloomHome, homePaths, taskPaths, repoPaths } from '../../skills/using-heirloom/lib/paths.mjs';
import {
  writeFileAtomic,
  writeJsonAtomic,
  readJson,
  withLock,
  appendJsonl,
  readJsonl,
  mapLimit,
} from '../../skills/using-heirloom/lib/fsx.mjs';

const posix = process.platform !== 'win32';

test('heirloomHome: HEIRLOOM_HOME overrides ~/.heirloom', () => {
  assert.equal(heirloomHome({}), path.join(os.homedir(), '.heirloom'));
  assert.equal(heirloomHome({ HEIRLOOM_HOME: '/tmp/h' }), path.resolve('/tmp/h'));
});

test('homePaths, taskPaths and repoPaths follow MVP-PLAN section 3', () => {
  const home = homePaths('/h');
  assert.equal(home.index, path.join('/h', 'index.json'));
  assert.equal(home.keys, path.join('/h', 'keys'));
  const task = taskPaths('/h', 't-20261112-3h7k2p9m');
  assert.equal(task.dir, path.join('/h', 'tasks', 't-20261112-3h7k2p9m'));
  assert.equal(task.events, path.join(task.dir, 'events.jsonl'));
  assert.equal(task.approvals, path.join(task.dir, 'approvals'));
  const repo = repoPaths('/r');
  assert.equal(repo.decisions, path.join('/r', '.heirloom', 'decisions'));
  assert.equal(repo.axioms, path.join('/r', '.heirloom', 'axioms'));
});

test('taskPaths rejects ids that are not task ids', () => {
  for (const bad of ['../x', 't-1/../../etc', '', 'd-7k3q9m2x']) {
    assert.throws(() => taskPaths('/h', bad), /작업 ID/);
  }
});

test('writeFileAtomic: writes with 0600 in 0700 dirs and leaves no temp files', async (t) => {
  const dir = await tempDir('fsx');
  const file = path.join(dir, 'a', 'b', 'x.json');
  await writeFileAtomic(file, 'one');
  await writeFileAtomic(file, 'two');
  assert.equal(await readFile(file, 'utf8'), 'two');
  assert.deepEqual(await readdir(path.dirname(file)), ['x.json']);
  if (posix) {
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.equal((await stat(path.dirname(file))).mode & 0o777, 0o700);
  }
  t.after(() => import('node:fs/promises').then((fs) => fs.rm(dir, { recursive: true, force: true })));
});

test('writeFileAtomic: repo files can use ordinary permissions', { skip: !posix }, async () => {
  const dir = await tempDir('fsx');
  const file = path.join(dir, 'repo', '.heirloom', 'decisions', 'd.md');
  await writeFileAtomic(file, 'x', { mode: 0o644, dirMode: 0o755 });
  assert.equal((await stat(file)).mode & 0o777, 0o644);
  assert.equal((await stat(path.dirname(file))).mode & 0o777, 0o755);
});

test('readJson: undefined for a missing file, E_INPUT for invalid JSON', async () => {
  const dir = await tempDir('fsx');
  assert.equal(await readJson(path.join(dir, 'missing.json')), undefined);
  await writeJsonAtomic(path.join(dir, 'ok.json'), { a: 1 });
  assert.deepEqual(await readJson(path.join(dir, 'ok.json')), { a: 1 });
  await writeFile(path.join(dir, 'bad.json'), '{');
  await assert.rejects(readJson(path.join(dir, 'bad.json')), (err) => /** @type {any} */ (err).code === 'E_INPUT');
});

test('withLock: serializes concurrent read-modify-write', async () => {
  const dir = await tempDir('lock');
  const file = path.join(dir, 'counter.json');
  await writeJsonAtomic(file, { n: 0 });
  await Promise.all(
    Array.from({ length: 20 }, () =>
      withLock(file, async () => {
        const { n } = /** @type {{n: number}} */ (await readJson(file));
        await new Promise((r) => setTimeout(r, 1));
        await writeJsonAtomic(file, { n: n + 1 });
      }),
    ),
  );
  assert.deepEqual(await readJson(file), { n: 20 });
});

test('withLock: times out while another caller holds the lock', async () => {
  const dir = await tempDir('lock');
  const file = path.join(dir, 'x.json');
  /** @type {() => void} */
  let entered = () => {};
  /** @type {Promise<void>} */
  const holding = new Promise((r) => (entered = r));
  /** @type {(value?: unknown) => void} */
  let release = () => {};
  const held = withLock(file, () => {
    entered();
    return new Promise((r) => (release = r));
  });
  await holding;
  await assert.rejects(
    withLock(file, async () => 'never', { timeoutMs: 100, retryMs: 10 }),
    (err) => /** @type {any} */ (err).code === 'E_TRANSIENT',
  );
  release();
  await held;
});

/** Counts how many callers are inside at once. */
function counting() {
  let inside = 0;
  let most = 0;
  return {
    get most() {
      return most;
    },
    /** @param {number} ms */
    run: async (ms) => {
      inside += 1;
      most = Math.max(most, inside);
      await new Promise((r) => setTimeout(r, ms));
      inside -= 1;
    },
  };
}

test('withLock: a holder running longer than staleMs keeps the lock', async () => {
  const dir = await tempDir('lock');
  const file = path.join(dir, 'x.json');
  const c = counting();
  const opts = { staleMs: 100, timeoutMs: 2_000, retryMs: 10 };
  const first = withLock(file, () => c.run(400), opts);
  await new Promise((r) => setTimeout(r, 20));
  await Promise.all([first, withLock(file, () => c.run(10), opts)]);
  assert.equal(c.most, 1);
});

test('withLock: contenders reclaiming an abandoned lock still enter one at a time', async () => {
  const dir = await tempDir('lock');
  const files = Array.from({ length: 30 }, (_, i) => path.join(dir, `x${i}.json`));
  const fsx = new URL('../../skills/using-heirloom/lib/fsx.mjs', import.meta.url).href;
  // A process that dies while holding every lock.
  await promisify(execFile)(process.execPath, [
    '--input-type=module',
    '-e',
    `import { withLock } from ${JSON.stringify(fsx)};
     const files = ${JSON.stringify(files)};
     let held = 0;
     for (const f of files) withLock(f, () => new Promise(() => { if (++held === files.length) process.exit(0); }));`,
  ]);
  await new Promise((r) => setTimeout(r, 150));
  const most = [];
  for (const file of files) {
    const c = counting();
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        new Promise((r) => setTimeout(r, i % 4)).then(() => withLock(file, () => c.run(1), { staleMs: 100, timeoutMs: 5_000, retryMs: 2 })),
      ),
    );
    most.push(c.most);
  }
  assert.deepEqual(most, files.map(() => 1));
});

test('appendJsonl/readJsonl: round trip, torn final line is ignored', async () => {
  const dir = await tempDir('jsonl');
  const file = path.join(dir, 'events.jsonl');
  assert.deepEqual(await readJsonl(file), []);
  await appendJsonl(file, { a: 1 });
  await appendJsonl(file, { b: 2 });
  assert.deepEqual(await readJsonl(file), [{ a: 1 }, { b: 2 }]);
  await writeFile(file, '{"a":1}\n{"b":', { flag: 'w' });
  assert.deepEqual(await readJsonl(file), [{ a: 1 }]);
  await writeFile(file, '{"a":1}\n{"b":\n{"c":3}\n', { flag: 'w' });
  await assert.rejects(readJsonl(file), (err) => /** @type {any} */ (err).code === 'E_INPUT');
});

test('mapLimit: results in input order, never more than the limit running at once', async () => {
  let running = 0;
  let most = 0;
  const out = await mapLimit([5, 1, 4, 2, 3, 0, 6], 3, async (n) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, n));
    running -= 1;
    return n * 10;
  });
  assert.deepEqual(out, [50, 10, 40, 20, 30, 0, 60]);
  assert.equal(most, 3);
  assert.deepEqual(await mapLimit([], 3, async () => 1), []);
});
