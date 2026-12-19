// A task whose PR cannot be opened (the remote is neither GitHub nor GitLab) ends when its branch reaches
// the target branch (decision 2026-11-12, MVP-PLAN 2절 'PR 없이 끝나는 작업').

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmod, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { tempDir } from '../helpers/git-fixture.mjs';
import { approvedTask } from '../helpers/handoff-fixture.mjs';
import { applyApproval, listPendingApprovals } from '../../skills/using-heirloom/lib/apply.mjs';
import { deriveState, readEvents } from '../../skills/using-heirloom/lib/events.mjs';
import { isStaleTask } from '../../skills/using-heirloom/lib/overview.mjs';
import { taskPaths } from '../../skills/using-heirloom/lib/paths.mjs';
import { appliedTaskMerged } from '../../skills/using-heirloom/lib/record-status.mjs';
import { buildSessionContext } from '../../skills/using-heirloom/lib/session-context.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** A local-remote task, judged and applied (spec removal staged and committed, PR unavailable). */
async function appliedLocalTask() {
  const t = await approvedTask();
  const applied = /** @type {any} */ (await applyApproval({ home: t.home, taskId: t.taskId }));
  assert.equal(applied.pr.reason, 'unsupported_remote');
  t.repo.commitAll('chore: spec 정리');
  return t;
}

/** Merge the task branch into upstream main and fetch it, as merge-local.sh does. */
function mergeUpstream(/** @type {Awaited<ReturnType<typeof appliedLocalTask>>} */ t) {
  t.repo.git('push', '-q', 'origin', 'feat');
  t.upstream.git('merge', '-q', '--no-ff', '-m', 'merge feat', 'feat');
  t.repo.git('fetch', '-q', 'origin');
}

const context = (/** @type {{ repo: { dir: string }, home: string }} */ t) => buildSessionContext({ cwd: t.repo.dir, home: t.home, pluginRoot: ROOT });

test('local remote, before merge: listed as waiting for a manual merge, not as a missing PR', async () => {
  const t = await appliedLocalTask();
  assert.equal(await appliedTaskMerged({ home: t.home, taskId: t.taskId }), false);
  const ctx = await context(t);
  assert.match(ctx, new RegExp(`${t.taskId}: 기록 파일을 썼고 PR·MR은 만들 수 없음\\(지원하지 않는 원격\\)`));
  assert.doesNotMatch(ctx, /PR이 아직 없음/);
  assert.deepEqual((await listPendingApprovals({ home: t.home, cwd: t.repo.dir })).map((p) => p.state), ['applied']);
});

test('local remote, after merge: the task is finished (session start, pending list, stale list)', async () => {
  const t = await appliedLocalTask();
  mergeUpstream(t);
  assert.equal(await appliedTaskMerged({ home: t.home, taskId: t.taskId }), true);
  assert.doesNotMatch(await context(t), new RegExp(t.taskId));
  assert.deepEqual(await listPendingApprovals({ home: t.home, cwd: t.repo.dir }), []);
  const old = { state: 'applied', updatedAt: '2026-01-01T00:00:00.000Z' };
  assert.equal(isStaleTask(old, Date.parse('2026-11-12T00:00:00Z'), 7), true);
  assert.equal(isStaleTask({ ...old, merged: true }, Date.parse('2026-11-12T00:00:00Z'), 7), false);
});

/**
 * Merge the task branch into upstream main the way a host's merge button does, then fetch.
 * @param {Awaited<ReturnType<typeof appliedLocalTask>>} t
 * @param {'squash' | 'rebase'} how
 * @param {{ before?: boolean, after?: boolean }} [edits] unrelated upstream commit before, a later edit of the task's file after
 */
async function hostMerge(t, how, { before = false, after = false } = {}) {
  t.repo.git('push', '-q', 'origin', 'feat');
  if (before) {
    await t.upstream.write('other.txt', 'other\n');
    t.upstream.commitAll('unrelated');
  }
  if (how === 'squash') {
    t.upstream.git('merge', '-q', '--squash', 'feat');
    t.upstream.git('commit', '-q', '-m', 'feat (squash)');
  } else {
    t.upstream.git('cherry-pick', '--allow-empty', 'main..feat');
  }
  if (after) await editCartLater(t);
  t.repo.git('fetch', '-q', 'origin');
}

/** An upstream commit that changes the task's file after the merge, far from the task's own lines. */
async function editCartLater(/** @type {{ upstream: import('../helpers/git-fixture.mjs').Repo }} */ t) {
  const file = path.join(t.upstream.dir, 'src', 'cart.mjs');
  await writeFile(file, `${await readFile(file, 'utf8')}\nexport const CURRENCY = 'KRW';\n`);
  t.upstream.commitAll('currency');
}

for (const [name, how, edits] of /** @type {const} */ ([
  ['squash merge', 'squash', {}],
  ['squash merge, the file changed again later', 'squash', { after: true }],
  ['rebase merge onto a moved base', 'rebase', { before: true }],
  ['rebase merge onto a moved base, the file changed again later', 'rebase', { before: true, after: true }],
])) {
  test(`local remote, ${name}: the task is finished`, async () => {
    const t = await appliedLocalTask();
    await hostMerge(t, how, edits);
    assert.equal(await appliedTaskMerged({ home: t.home, taskId: t.taskId }), true);
    assert.doesNotMatch(await context(t), new RegExp(t.taskId));
  });
}

test('local remote, merged: session start ends the task, so deleting the branch does not bring it back', async () => {
  const t = await appliedLocalTask();
  await hostMerge(t, 'squash');
  await context(t);
  assert.equal(deriveState(await readEvents(taskPaths(t.home, t.taskId).events)), 'merged');
  t.repo.git('checkout', '-q', '--detach');
  t.repo.git('branch', '-q', '-D', 'feat');
  assert.doesNotMatch(await context(t), new RegExp(t.taskId));
  assert.deepEqual(await listPendingApprovals({ home: t.home, cwd: t.repo.dir }), []);
});

test('local remote, the target branch changed the same file another way: still waiting', async () => {
  const t = await appliedLocalTask();
  await editCartLater(t);
  t.repo.git('fetch', '-q', 'origin');
  assert.equal(await appliedTaskMerged({ home: t.home, taskId: t.taskId }), false);
  assert.match(await context(t), new RegExp(`${t.taskId}: 기록 파일을 썼고`));
});

test('local remote, squash merge with an external diff tool configured: the task is finished', async () => {
  const t = await appliedLocalTask();
  // A second commit, so the squash matches only the whole branch diff, not any one commit.
  await t.repo.write('src/extra.mjs', 'export const EXTRA = 1;\n');
  t.repo.commitAll('extra');
  await hostMerge(t, 'squash');
  const tool = path.join(await tempDir('ext-diff'), 'ext-diff.sh');
  await writeFile(tool, '#!/bin/sh\necho "external diff of $1"\n');
  await chmod(tool, 0o755);
  t.repo.git('config', 'diff.external', tool);
  assert.equal(await appliedTaskMerged({ home: t.home, taskId: t.taskId }), true);
});

test('local remote, squash merge of a branch whose file list is longer than the argument limit: the task is finished', async () => {
  const t = await appliedLocalTask();
  // 800 paths of about 3,000 bytes: 2.4 MB of names, past Linux's 2 MB for arguments and environment.
  const dir = Array.from({ length: 14 }, (_, i) => String.fromCharCode(97 + i).repeat(200)).join('/');
  const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], { cwd: t.repo.dir, input: 'x\n', encoding: 'utf8' }).trim();
  const index = path.join(await tempDir('index'), 'index');
  const env = { ...process.env, GIT_INDEX_FILE: index };
  execFileSync('git', ['read-tree', 'feat'], { cwd: t.repo.dir, env });
  const entries = Array.from({ length: 800 }, (_, i) => `100644 ${blob}\tmany/${dir}/f${i}.txt\n`).join('');
  execFileSync('git', ['update-index', '--index-info'], { cwd: t.repo.dir, env, input: entries });
  const tree = execFileSync('git', ['write-tree'], { cwd: t.repo.dir, env, encoding: 'utf8' }).trim();
  const tip = t.repo.git('commit-tree', tree, '-p', 'feat', '-m', 'many files');
  t.repo.git('update-ref', 'refs/heads/feat', tip);
  // The host squashes it onto the target branch without a checkout.
  t.upstream.git('fetch', '-q', t.repo.dir, 'feat');
  t.upstream.git('update-ref', 'refs/heads/main', t.upstream.git('commit-tree', tree, '-p', 'main', '-m', 'feat (squash)'));
  t.repo.git('fetch', '-q', 'origin');
  assert.equal(await appliedTaskMerged({ home: t.home, taskId: t.taskId }), true);
});

test('local remote, squash merge of a branch that renames a file: the task is finished', async () => {
  const t = await appliedLocalTask();
  t.repo.git('mv', 'src/cart.mjs', 'src/basket.mjs');
  t.repo.commitAll('rename');
  // A later commit to the renamed file, so only the whole branch diff matches the squash.
  const file = path.join(t.repo.dir, 'src', 'basket.mjs');
  await writeFile(file, `${await readFile(file, 'utf8')}export const BASKET = true;\n`);
  t.repo.commitAll('basket');
  await hostMerge(t, 'squash');
  assert.equal(await appliedTaskMerged({ home: t.home, taskId: t.taskId }), true);
});
