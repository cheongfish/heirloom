import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmod, readFile, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { makeRepo, cloneRepo, tempDir } from '../helpers/git-fixture.mjs';
import { changedFiles, gitBytes, readTreeTexts, repoInfo, resolveBase } from '../../skills/using-heirloom/lib/git.mjs';
import { computeCommitState, computeSourceState, hashEntries, hashMaterial } from '../../skills/using-heirloom/lib/state.mjs';

/** @param {import('../helpers/git-fixture.mjs').Repo} repo */
async function branchWithChanges(repo) {
  repo.git('checkout', '-q', '-b', 'feat');
  await repo.write('src/a.mjs', 'export const a = 1;\n');
  await repo.write('README.txt', 'hello world\n');
  await repo.write('.heirloom/decisions/d-00000000.md', 'ignored\n');
}

test('repoInfo reports root, git dirs and branch', async (t) => {
  const repo = await makeRepo();
  t.after(() => repo.cleanup());
  const info = await repoInfo(repo.dir);
  assert.equal(info.root, repo.dir);
  assert.equal(info.gitDir, path.join(repo.dir, '.git'));
  assert.equal(info.commonDir, path.join(repo.dir, '.git'));
  assert.equal(info.branch, 'main');
  assert.match(/** @type {string} */ (info.head), /^[0-9a-f]{40}$/);
  await assert.rejects(repoInfo(path.dirname(repo.dir)), (err) => /** @type {any} */ (err).code === 'E_INPUT');
});

test('resolveBase: explicit --base wins, unknown ref is an input error', async (t) => {
  const repo = await makeRepo();
  t.after(() => repo.cleanup());
  repo.git('checkout', '-q', '-b', 'feat');
  const base = await resolveBase({ cwd: repo.dir, base: 'main' });
  assert.equal(base.ref, 'main');
  assert.equal(base.mergeBase, repo.git('rev-parse', 'main'));
  await assert.rejects(resolveBase({ cwd: repo.dir, base: 'nope' }), (err) => /** @type {any} */ (err).code === 'E_INPUT');
});

test('resolveBase: config baseBranch prefers origin/<branch>, then local', async (t) => {
  const upstream = await makeRepo();
  const repo = await cloneRepo(upstream);
  t.after(() => Promise.all([upstream.cleanup(), repo.cleanup()]));
  repo.git('remote', 'remove', 'origin');
  assert.equal((await resolveBase({ cwd: repo.dir, configBase: 'main' })).ref, 'main');
  repo.git('remote', 'add', 'origin', upstream.dir);
  repo.git('fetch', '-q', 'origin');
  assert.equal((await resolveBase({ cwd: repo.dir, configBase: 'main' })).ref, 'origin/main');
});

test('resolveBase: falls back to origin/HEAD and refuses to guess otherwise', async (t) => {
  const upstream = await makeRepo();
  const other = await cloneRepo(upstream);
  const repo = await cloneRepo(upstream);
  t.after(() => Promise.all([upstream.cleanup(), other.cleanup(), repo.cleanup()]));
  assert.equal((await resolveBase({ cwd: repo.dir })).ref, 'origin/main', 'clone sets origin/HEAD');

  repo.git('remote', 'remove', 'origin');
  await assert.rejects(resolveBase({ cwd: repo.dir }), (err) => /** @type {any} */ (err).code === 'E_INPUT', 'no remote');

  repo.git('remote', 'add', 'origin', upstream.dir);
  repo.git('fetch', '-q', 'origin');
  // git 2.48 and later create origin/HEAD on fetch (remote.<name>.followRemoteHEAD); remove it
  // so the case is the same on every git version.
  repo.git('remote', 'set-head', 'origin', '--delete');
  await assert.rejects(resolveBase({ cwd: repo.dir }), /origin\/HEAD/, 'origin/HEAD not set');
  repo.git('remote', 'set-head', 'origin', 'main');
  assert.equal((await resolveBase({ cwd: repo.dir })).ref, 'origin/main');

  repo.git('remote', 'rename', 'origin', 'up');
  repo.git('remote', 'add', 'fork', other.dir);
  await assert.rejects(resolveBase({ cwd: repo.dir }), (err) => /** @type {any} */ (err).code === 'E_INPUT', 'several remotes, no origin');
});

test('changedFiles: tracked, staged, untracked and deleted files; .heirloom excluded', async (t) => {
  const repo = await makeRepo({ 'README.txt': 'hello\n', 'old.txt': 'old\n' });
  t.after(() => repo.cleanup());
  const mergeBase = repo.git('rev-parse', 'HEAD');
  await branchWithChanges(repo);
  await repo.write('staged.txt', 'staged\n');
  repo.git('add', 'staged.txt');
  await repo.remove('old.txt');

  const files = await changedFiles({ root: repo.dir, mergeBase });
  assert.deepEqual(files, [
    { path: 'README.txt', status: 'M' },
    { path: 'old.txt', status: 'D' },
    { path: 'src/a.mjs', status: 'A' },
    { path: 'staged.txt', status: 'A' },
  ]);
});

test('computeSourceState: committing the same content keeps the hash', async (t) => {
  const repo = await makeRepo();
  t.after(() => repo.cleanup());
  const mergeBase = repo.git('rev-parse', 'HEAD');
  await branchWithChanges(repo);

  const before = await computeSourceState({ root: repo.dir, mergeBase });
  repo.commitAll('work');
  const after = await computeSourceState({ root: repo.dir, mergeBase });
  assert.equal(after.hash, before.hash);
  assert.deepEqual(after.files, before.files);
  assert.match(before.hash, /^sha256:[0-9a-f]{64}$/);
});

test('computeSourceState: content change and .heirloom change', async (t) => {
  const repo = await makeRepo();
  t.after(() => repo.cleanup());
  const mergeBase = repo.git('rev-parse', 'HEAD');
  await branchWithChanges(repo);
  const base = await computeSourceState({ root: repo.dir, mergeBase });

  await repo.write('.heirloom/axioms/a-00000000.md', 'still ignored\n');
  assert.equal((await computeSourceState({ root: repo.dir, mergeBase })).hash, base.hash);

  await repo.write('src/a.mjs', 'export const a = 2;\n');
  const changed = await computeSourceState({ root: repo.dir, mergeBase });
  assert.notEqual(changed.hash, base.hash);
  const entry = changed.files.find((f) => f.path === 'src/a.mjs');
  assert.ok(entry && entry.sha256 !== base.files.find((f) => f.path === 'src/a.mjs')?.sha256);
});

test('computeSourceState: deleted files and symlinks are hashed deterministically', async (t) => {
  const repo = await makeRepo({ 'README.txt': 'hello\n', 'gone.txt': 'bye\n' });
  t.after(() => repo.cleanup());
  const mergeBase = repo.git('rev-parse', 'HEAD');
  await repo.remove('gone.txt');
  if (process.platform !== 'win32') await symlink('README.txt', path.join(repo.dir, 'link'));

  const state = await computeSourceState({ root: repo.dir, mergeBase });
  assert.deepEqual(state.files.find((f) => f.path === 'gone.txt'), { path: 'gone.txt', status: 'D', sha256: 'deleted' });
  if (process.platform !== 'win32') {
    const link = state.files.find((f) => f.path === 'link');
    assert.equal(link?.status, 'A');
    assert.match(/** @type {string} */ (link?.sha256), /^[0-9a-f]{64}$/);
  }
});

test('source and commit state change with the commit a submodule points at', async (t) => {
  const sub = await makeRepo({ 'lib.txt': 'v1\n' });
  const repo = await makeRepo();
  t.after(() => Promise.all([sub.cleanup(), repo.cleanup()]));
  const mergeBase = repo.git('rev-parse', 'HEAD');
  repo.git('-c', 'protocol.file.allow=always', 'submodule', '-q', 'add', sub.dir, 'vendor/sub');
  repo.commitAll('add submodule');
  const first = await computeSourceState({ root: repo.dir, mergeBase });
  assert.deepEqual(await computeCommitState({ root: repo.dir, mergeBase, commit: 'HEAD' }), first);

  const inner = path.join(repo.dir, 'vendor/sub');
  await writeFile(path.join(inner, 'lib.txt'), 'v2\n');
  execFileSync('git', ['commit', '-q', '-am', 'v2'], { cwd: inner });
  const moved = await computeSourceState({ root: repo.dir, mergeBase });
  assert.notEqual(moved.hash, first.hash, 'a new submodule commit in the working tree');

  repo.commitAll('bump submodule');
  const committed = await computeCommitState({ root: repo.dir, mergeBase, commit: 'HEAD' });
  assert.notEqual(committed.hash, first.hash, 'a new submodule commit in a commit');
  assert.deepEqual(committed, moved);

  repo.git('submodule', '-q', 'deinit', '-f', 'vendor/sub');
  assert.deepEqual(await computeSourceState({ root: repo.dir, mergeBase }), committed, 'a submodule that is not checked out');
});

/**
 * Run a shell-script `git` instead of the real one for the rest of the test, with `env` set.
 * @param {import('node:test').TestContext} t
 * @param {string} script
 * @param {Record<string, string | undefined>} env
 */
async function fakeGit(t, script, env = {}) {
  const dir = await tempDir('fake-git');
  await writeFile(path.join(dir, 'git'), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  const saved = Object.fromEntries(['PATH', ...Object.keys(env)].map((k) => [k, process.env[k]]));
  const set = (/** @type {Record<string, string | undefined>} */ vars) => {
    for (const [k, v] of Object.entries(vars)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  set({ ...env, PATH: `${dir}${path.delimiter}${process.env.PATH}` });
  t.after(() => set(saved));
}

test('gitBytes runs git like git(): no prompt, C locale, timeout, input errors', { skip: process.platform === 'win32' }, async (t) => {
  const outside = await tempDir('not-a-repo');
  await assert.rejects(gitBytes(['cat-file', 'blob', 'HEAD:x'], { cwd: outside }), (err) => /** @type {any} */ (err).code === 'E_INPUT');

  await fakeGit(t, '[ "$1" = sleep ] && exec sleep 5\nprintf "%s %s" "$GIT_TERMINAL_PROMPT" "$LC_ALL"', { GIT_TERMINAL_PROMPT: undefined, LC_ALL: 'en_US.UTF-8' });
  assert.equal((await gitBytes(['env'], { cwd: outside })).toString(), '0 C');
  const started = Date.now();
  await assert.rejects(gitBytes(['sleep'], { cwd: outside, timeoutMs: 200 }));
  assert.ok(Date.now() - started < 3000, 'stopped at the timeout');
});

test('readTreeTexts rejects cut-off cat-file output instead of returning part of a file', { skip: process.platform === 'win32' }, async (t) => {
  const oid = '0123456789abcdef0123456789abcdef01234567';
  await fakeGit(t, `[ "$1" = ls-tree ] && exec printf '100644 blob ${oid}\\t.heirloom/a.md\\0'\ncat >/dev/null\nprintf "$FAKE_CAT_FILE"`, { FAKE_CAT_FILE: '' });
  for (const output of [`${oid} blob 12`, `${oid} blob 12\\nshort`]) {
    process.env.FAKE_CAT_FILE = output;
    await assert.rejects(
      readTreeTexts({ cwd: await tempDir('fake-tree'), ref: 'HEAD', dirs: ['.heirloom'] }),
      (err) => /** @type {any} */ (err).code === 'E_INTERNAL',
      output,
    );
  }
});

test('computeCommitState reads any number of files with the same few git runs and matches the working tree', { skip: process.platform === 'win32' }, async (t) => {
  const repo = await makeRepo({ 'README.txt': 'hello\n', 'gone.txt': 'bye\n', 'tool.sh': 'echo 1\n' });
  t.after(() => repo.cleanup());
  const mergeBase = repo.git('rev-parse', 'HEAD');
  await repo.write('one.txt', '1\n');
  repo.commitAll('one file');
  const oneFile = repo.git('rev-parse', 'HEAD');
  for (let i = 0; i < 60; i += 1) await repo.write(`src/f${i}.txt`, `file ${i}\n`);
  await repo.write('README.txt', 'hello again\n');
  await writeFile(path.join(repo.dir, 'bin.dat'), Buffer.from([0, 255, 10, 13, 0]));
  await repo.write('.heirloom/decisions/d-00000000.md', 'ignored\n');
  await repo.remove('gone.txt');
  await chmod(path.join(repo.dir, 'tool.sh'), 0o755);
  await symlink('README.txt', path.join(repo.dir, 'link'));
  repo.commitAll('many files');
  assert.deepEqual(await computeCommitState({ root: repo.dir, mergeBase, commit: 'HEAD' }), await computeSourceState({ root: repo.dir, mergeBase }));

  const log = path.join(await tempDir('git-runs'), 'log');
  await fakeGit(t, 'echo run >> "$GIT_RUN_LOG"\nPATH="$REAL_PATH" exec git "$@"', { GIT_RUN_LOG: log, REAL_PATH: process.env.PATH });
  /** @param {string} commit */
  const runs = async (commit) => {
    await writeFile(log, '');
    await computeCommitState({ root: repo.dir, mergeBase, commit });
    return (await readFile(log, 'utf8')).split('\n').filter(Boolean).length;
  };
  assert.equal(await runs('HEAD'), await runs(oneFile));
});

test('hashEntries is order independent and sensitive to status', () => {
  const a = { path: 'a', status: /** @type {const} */ ('A'), sha256: '1' };
  const b = { path: 'b', status: /** @type {const} */ ('M'), sha256: '2' };
  assert.equal(hashEntries([a, b]), hashEntries([b, a]));
  assert.notEqual(hashEntries([a, b]), hashEntries([{ ...a, status: 'M' }, b]));
});

test('hashMaterial hashes file bytes relative to the repo root', async (t) => {
  const repo = await makeRepo({ 'docs/spec.md': 'spec\n' });
  t.after(() => repo.cleanup());
  const h = await hashMaterial(repo.dir, 'docs/spec.md');
  assert.match(h, /^[0-9a-f]{64}$/);
  await repo.write('docs/spec.md', 'spec v2\n');
  assert.notEqual(await hashMaterial(repo.dir, 'docs/spec.md'), h);
  await assert.rejects(hashMaterial(repo.dir, 'docs/missing.md'), (err) => /** @type {any} */ (err).code === 'E_INPUT');
});
