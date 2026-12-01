import { test } from 'node:test';
import assert from 'node:assert/strict';

import { cloneRepo, makeRepo, tempDir } from '../helpers/git-fixture.mjs';
import { approvedTask } from '../helpers/handoff-fixture.mjs';
import { applyApproval } from '../../skills/using-heirloom/lib/apply.mjs';
import { classifyCommand, evaluatePush } from '../../skills/using-heirloom/lib/push-guard.mjs';

const PUSH = { kind: 'push', dir: null };
const PR = { kind: 'pr', dir: null };

test('classify: pushes, including chains, assignments, global options and -C', () => {
  /** @type {[string, unknown][]} */
  const cases = [
    ['git push', PUSH],
    ['git push -u origin feat', PUSH],
    ['git push --force-with-lease origin HEAD', PUSH],
    ['git add . && git push', PUSH],
    ['git commit -m x; git push origin feat', PUSH],
    ['npm test || git push', PUSH],
    ['(cd . && git push)', PUSH],
    ['GIT_TRACE=1 git push', PUSH],
    ['git --no-pager -c core.x=y push', PUSH],
    ['/usr/bin/git push', PUSH],
    ['git -C ../other push', { kind: 'push', dir: '../other' }],
    ['git -C /a -C b push', { kind: 'push', dir: '/a/b' }],
    ['git -o ci.skip push', null],
    ['git push -o ci.skip origin feat', PUSH],
    ['git push origin feat:main', PUSH],
  ];
  for (const [command, expected] of cases) assert.deepEqual(classifyCommand(command), expected, command);
});

test('classify: cd and pushd before the command move where it runs, composed with -C', () => {
  /** @type {[string, unknown][]} */
  const cases = [
    ['cd .worktrees/feat && git push -u origin feat', { kind: 'push', dir: '.worktrees/feat' }],
    ['cd ../other; git push', { kind: 'push', dir: '../other' }],
    ['cd /a && cd b && git -C c push', { kind: 'push', dir: '/a/b/c' }],
    ['cd /a/b && cd .. && git push', { kind: 'push', dir: '/a' }],
    ['cd a && git -C /abs push', { kind: 'push', dir: '/abs' }],
    ['cd -P -- "my repo" && git add . && git push', { kind: 'push', dir: 'my repo' }],
    ['pushd wt >/dev/null && git push', { kind: 'push', dir: 'wt' }],
    ['cd wt && gh pr create --fill', { kind: 'pr', dir: 'wt' }],
    ['VAR=1 cd wt && git push', { kind: 'push', dir: 'wt' }],
    ['(cd wt && git push)', { kind: 'push', dir: 'wt' }],
    ['cd . && git push', PUSH],
    ['git push && cd wt', PUSH],
    ['cd wt && git status', null],
  ];
  for (const [command, expected] of cases) assert.deepEqual(classifyCommand(command), expected, command);
});

test('classify: a directory the shell decides at run time falls back to where the hook runs', () => {
  for (const command of ['cd && git push', 'cd - && git push', 'cd ~/repo && git push', 'cd $WT && git push', 'cd "$(git rev-parse --show-toplevel)" && git push', 'cd wt* && git push', 'pushd && git push', 'pushd +1 && git push', 'pushd -n wt && git push', 'cd wt && popd && git push', 'git -C $REPO push', 'cd $WT && git -C sub push']) {
    assert.deepEqual(classifyCommand(command), PUSH, command);
  }
  assert.deepEqual(classifyCommand('cd $WT && git -C /abs push'), { kind: 'push', dir: '/abs' }, 'an absolute -C does not depend on the unknown folder');
});

test('classify: quoted text is never a command', () => {
  for (const command of [
    'git commit -m "then git push"',
    "git commit -m 'run gh pr create later'",
    'echo "a && git push"',
    'echo git push',
    'grep -r "gh pr create" .',
    '# git push',
  ]) {
    assert.equal(classifyCommand(command), null, command);
  }
});

test('classify: deleting a remote branch and dry runs send no code', () => {
  for (const command of ['git push --delete origin feat', 'git push -d origin feat', 'git push origin :feat', 'git push origin :a :b', 'git push --dry-run', 'git push -n origin feat', 'git push -fn origin feat']) {
    assert.equal(classifyCommand(command), null, command);
  }
  assert.deepEqual(classifyCommand('git push origin :a b'), PUSH, 'one refspec still sends code');
});

test('classify: other git subcommands and programs are not exports', () => {
  for (const command of ['git status', 'git log --oneline', 'git pull', 'ls', 'gh pr view 3', 'gh pr list', 'glab mr view 3', 'npm publish', '']) {
    assert.equal(classifyCommand(command), null, command);
  }
});

test('classify: pull request and merge request creation', () => {
  /** @type {[string, unknown][]} */
  const cases = [
    ['gh pr create --title t --body-file b', PR],
    ['glab mr create --fill', PR],
    ['gh api -X POST repos/acme/widgets/pulls -f title=t -f head=h -f base=main -F body=@b', PR],
    ['gh api -XPOST /repos/acme/widgets/pulls', PR],
    ['gh api --method POST repos/{owner}/{repo}/pulls', PR],
    ['gh api --method=post repos/o/r/pulls', PR],
    ['gh api repos/o/r/pulls -f title=t', PR],
    ['gh api repos/o/r/pulls --input body.json', PR],
    ['gh api repos/o/r/pulls --raw-field=title=t', PR],
    ['glab api -X POST projects/12/merge_requests', PR],
    ['glab api projects/acme%2Fwidgets/merge_requests -f title=t', PR],
    ['gh api repos/o/r/pulls', null],
    ['gh api -X GET repos/o/r/pulls -f state=open', null],
    ['gh api -X PATCH repos/o/r/pulls/12 -F body=@b', null],
    ['gh api repos/o/r/pulls/12 -f title=t', null],
    ['gh api -X POST repos/o/r/issues', null],
    ['gh api -X POST repos/o/r/statuses/abc -f state=success', null],
    ['glab api projects/12/merge_requests', null],
  ];
  for (const [command, expected] of cases) assert.deepEqual(classifyCommand(command), expected, command);
});

/** A clone (origin/HEAD set) on branch feat, and a Heirloom home. */
async function workRepo() {
  const upstream = await makeRepo({ 'README.md': 'hello\n', 'src/a.mjs': 'export const a = 1;\n' });
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  return { upstream, repo, home: await tempDir('home') };
}

test('evaluate: a command that sends nothing out does no git work', async () => {
  assert.deepEqual(await evaluatePush({ cwd: '/nonexistent', home: '/nonexistent', command: 'ls -la' }), { allow: true, reason: 'not_export' });
  const plain = await tempDir('plain');
  assert.deepEqual(await evaluatePush({ cwd: plain, home: plain, command: 'git push' }), { allow: true, reason: 'not_git' });
});

test('evaluate: pushing unjudged code is blocked; Markdown alone, or nothing new, passes', async () => {
  const { repo, home } = await workRepo();
  const push = () => evaluatePush({ cwd: repo.dir, home, command: 'git push -u origin feat' });
  assert.deepEqual(await push(), { allow: true, reason: 'nothing_to_send' });

  await repo.write('docs/notes.md', '# notes\n');
  await repo.write('.heirloom/config.json', '{ "schemaVersion": 1 }\n');
  repo.commitAll('docs');
  assert.deepEqual(await push(), { allow: true, reason: 'markdown_only' });

  await repo.write('src/a.mjs', 'export const a = 2;\n');
  assert.deepEqual(await push(), { allow: true, reason: 'markdown_only' }, 'uncommitted code does not leave with a push');
  repo.commitAll('code');
  const blocked = await push();
  assert.equal(blocked.allow, false);
  assert.equal(blocked.reason, 'unjudged');
  assert.match(/** @type {any} */ (blocked).message, /prepare-handoff/);
  assert.match(/** @type {any} */ (blocked).message, /apply-approval/);
  assert.doesNotMatch(/** @type {any} */ (blocked).message, /--base/);

  repo.git('push', '-q', 'origin', 'feat');
  assert.deepEqual(await push(), { allow: true, reason: 'nothing_to_send' }, 'every commit is on a remote already');
});

test('evaluate: -C points the guard at another repository', async () => {
  const { repo, home } = await workRepo();
  await repo.write('src/a.mjs', 'export const a = 2;\n');
  repo.commitAll('code');
  const plain = await tempDir('plain');
  assert.equal((await evaluatePush({ cwd: plain, home, command: `git -C ${repo.dir} push` })).reason, 'unjudged');
});

test('evaluate: cd into a worktree checks that worktree, not the checkout the hook runs in', async () => {
  const { repo, home } = await workRepo();
  await repo.write('src/a.mjs', 'export const a = 2;\n');
  repo.commitAll('code');
  repo.git('worktree', 'add', '-q', '-b', 'clean', '.worktrees/clean', 'origin/main');
  assert.deepEqual(await evaluatePush({ cwd: repo.dir, home, command: 'cd .worktrees/clean && git push -u origin clean' }), { allow: true, reason: 'nothing_to_send' });
  assert.equal((await evaluatePush({ cwd: repo.dir, home, command: 'git push' })).reason, 'unjudged');
  assert.equal((await evaluatePush({ cwd: `${repo.dir}/.worktrees/clean`, home, command: 'cd ../.. && git push' })).reason, 'unjudged');
});

test('evaluate: creating a PR is checked even when every commit is pushed', async () => {
  const { repo, home } = await workRepo();
  await repo.write('src/a.mjs', 'export const a = 2;\n');
  repo.commitAll('code');
  repo.git('push', '-q', 'origin', 'feat');
  for (const command of ['gh pr create --fill', 'gh api -X POST repos/o/r/pulls -f title=t', 'glab mr create']) {
    assert.equal((await evaluatePush({ cwd: repo.dir, home, command })).reason, 'unjudged', command);
  }

  const docs = await workRepo();
  await docs.repo.write('docs/notes.md', '# notes\n');
  docs.repo.commitAll('docs');
  docs.repo.git('push', '-q', 'origin', 'feat');
  assert.deepEqual(await evaluatePush({ cwd: docs.repo.dir, home: docs.home, command: 'gh pr create --fill' }), { allow: true, reason: 'markdown_only' });
});

test('evaluate: without a target branch the message asks for one instead of guessing', async () => {
  const { repo, home } = await workRepo();
  repo.git('remote', 'set-head', 'origin', '-d');
  await repo.write('src/a.mjs', 'export const a = 2;\n');
  repo.commitAll('code');
  for (const command of ['git push', 'gh pr create']) {
    const decision = /** @type {any} */ (await evaluatePush({ cwd: repo.dir, home, command }));
    assert.equal(decision.reason, 'unjudged', command);
    assert.match(decision.message, /--base/);
    assert.match(decision.message, /git remote set-head origin --auto/);
    assert.match(decision.message, /baseBranch/);
    assert.match(decision.message, /origin\/HEAD/, 'says why the branch is unknown');
  }
});

test('evaluate: the judged and applied code passes until another code commit', async () => {
  const t = await approvedTask();
  const push = () => evaluatePush({ cwd: t.repo.dir, home: t.home, command: 'git push -u origin feat' });
  assert.equal((await push()).reason, 'unjudged', 'approved but not applied yet');

  await applyApproval({ home: t.home, taskId: t.taskId });
  t.repo.commitAll('records');
  assert.deepEqual(await push(), { allow: true, reason: 'judged' });
  assert.deepEqual(await evaluatePush({ cwd: t.repo.dir, home: t.home, command: 'gh pr create --fill' }), { allow: true, reason: 'judged' });

  await t.repo.write('src/extra.mjs', 'export const extra = 1;\n');
  assert.deepEqual(await push(), { allow: true, reason: 'judged' }, 'uncommitted work does not leave with a push');
  t.repo.commitAll('more');
  assert.equal((await push()).reason, 'unjudged');
});
