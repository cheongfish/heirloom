import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeRepo, cloneRepo, tempDir } from '../helpers/git-fixture.mjs';
import { evaluateStop } from '../../skills/using-heirloom/lib/reminder.mjs';
import { buildSessionContext } from '../../skills/using-heirloom/lib/session-context.mjs';
import { repoInfo } from '../../skills/using-heirloom/lib/git.mjs';
import { resolveIds, taskIdFor } from '../../skills/using-heirloom/lib/ids.mjs';
import { appendEvent } from '../../skills/using-heirloom/lib/events.mjs';
import { taskPaths } from '../../skills/using-heirloom/lib/paths.mjs';
import { taskKey, updateIndex } from '../../skills/using-heirloom/lib/store.mjs';
import { computeSourceState } from '../../skills/using-heirloom/lib/state.mjs';
import { writeRecord } from '../../skills/using-heirloom/lib/records.mjs';
import { approvedTask } from '../helpers/handoff-fixture.mjs';
import { CART_HEAD } from '../helpers/judge-fixture.mjs';

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** A clone of an upstream repo (so origin/HEAD exists) on branch feat. */
async function workRepo() {
  const upstream = await makeRepo({ 'README.txt': 'hello\n', 'src/a.mjs': 'export const a = 1;\n' });
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  const home = await tempDir('home');
  return { upstream, repo, home };
}

test('stop: stop_hook_active short-circuits before touching git', async () => {
  const result = await evaluateStop({ cwd: '/nonexistent', home: '/nonexistent', stopHookActive: true });
  assert.deepEqual(result, { remind: false, reason: 'stop_hook_active' });
});

test('stop: not a git repository, or no changes', async () => {
  const dir = await tempDir('plain');
  assert.equal((await evaluateStop({ cwd: dir, home: dir, stopHookActive: false })).reason, 'not_git');
  const { repo, home } = await workRepo();
  assert.equal((await evaluateStop({ cwd: repo.dir, home, stopHookActive: false })).reason, 'no_changes');
});

test('stop: no target branch means no reminder (never guess)', async () => {
  const repo = await makeRepo();
  const home = await tempDir('home');
  await repo.write('docs/superpowers/specs/x.md', 'spec\n');
  assert.equal((await evaluateStop({ cwd: repo.dir, home, stopHookActive: false })).reason, 'no_base');
});

test('stop: changes without a linked spec do not remind', async () => {
  const { repo, home } = await workRepo();
  await repo.write('src/a.mjs', 'export const a = 2;\n');
  await repo.write('docs/notes.md', 'not a spec\n');
  assert.equal((await evaluateStop({ cwd: repo.dir, home, stopHookActive: false })).reason, 'no_spec');
});

test('stop: code changes without a spec never remind at stop; the push guard asks for their handoff', async () => {
  const { repo, home } = await workRepo();
  await repo.write('src/a.mjs', 'export const a = 2;\n');
  for (const transcriptPath of [undefined, '/t/a.jsonl', '/t/a.jsonl']) {
    assert.deepEqual(await evaluateStop({ cwd: repo.dir, home, stopHookActive: false, transcriptPath }), { remind: false, reason: 'no_spec' });
  }
});

test('stop: reminds once per source state, again after the state changes', async () => {
  const { repo, home } = await workRepo();
  await repo.write('docs/superpowers/specs/2026-11-12-x.md', 'spec\n');
  await repo.write('src/a.mjs', 'export const a = 2;\n');

  const first = await evaluateStop({ cwd: repo.dir, home, stopHookActive: false });
  assert.equal(first.remind, true);
  assert.match(/** @type {string} */ (first.message), /prepare-handoff/);
  assert.match(/** @type {string} */ (first.message), /docs\/superpowers\/specs\/2026-11-12-x\.md/);

  assert.equal((await evaluateStop({ cwd: repo.dir, home, stopHookActive: false })).reason, 'already_reminded');
  repo.commitAll('work');
  assert.equal((await evaluateStop({ cwd: repo.dir, home, stopHookActive: false })).reason, 'already_reminded', 'commit only');

  await repo.write('src/a.mjs', 'export const a = 3;\n');
  assert.equal((await evaluateStop({ cwd: repo.dir, home, stopHookActive: false })).remind, true);
});

test('stop: no reminder when a handoff was already requested for this state', async () => {
  const { repo, home } = await workRepo();
  await repo.write('specs/x.md', 'spec\n');
  await repo.write('src/a.mjs', 'export const a = 2;\n');

  const info = await repoInfo(repo.dir);
  const { worktreeId } = await resolveIds(home, info);
  const taskId = /** @type {string} */ (await taskIdFor(home, { worktreeId, branch: 'feat', specRef: 'specs/x.md' }));
  const state = await computeSourceState({ root: repo.dir, mergeBase: repo.git('merge-base', 'origin/main', 'HEAD') });
  await appendEvent(taskPaths(home, taskId).events, { type: 'prepared', sourceHash: state.hash, attempt: 1 });

  assert.equal((await evaluateStop({ cwd: repo.dir, home, stopHookActive: false })).reason, 'handoff_requested');
});

test('stop: spec and plan documents alone are not work changes (brainstorming/planning phase)', async () => {
  const { repo, home } = await workRepo();
  await repo.write('docs/superpowers/specs/2026-11-12-x.md', 'spec\n');
  assert.equal((await evaluateStop({ cwd: repo.dir, home, stopHookActive: false })).reason, 'no_code_changes');
  await repo.write('docs/superpowers/plans/2026-11-12-x.md', 'plan\n');
  repo.commitAll('spec and plan');
  assert.equal((await evaluateStop({ cwd: repo.dir, home, stopHookActive: false })).reason, 'no_code_changes');
  await repo.write('src/a.mjs', 'export const a = 2;\n');
  assert.equal((await evaluateStop({ cwd: repo.dir, home, stopHookActive: false })).remind, true);
});

test('stop: a judged task whose code changed is reminded of the recheck, once per state', async () => {
  const t = await approvedTask();
  assert.equal((await evaluateStop({ cwd: t.repo.dir, home: t.home, stopHookActive: false })).reason, 'handoff_requested', 'the approved state itself');

  await t.repo.write('docs/notes.md', 'only a document\n');
  assert.deepEqual(await evaluateStop({ cwd: t.repo.dir, home: t.home, stopHookActive: false }), { remind: false, reason: 'recheck_not_needed' }, 'a document alone does not ask for a recheck');

  await t.repo.write('src/cart.mjs', `${CART_HEAD}// changed\n`);
  const first = await evaluateStop({ cwd: t.repo.dir, home: t.home, stopHookActive: false });
  assert.equal(first.reason, 'recheck');
  assert.equal(first.remind, true);
  assert.match(first.message ?? '', new RegExp(`${t.taskId}[\\s\\S]*prepare-handoff`));
  assert.equal((await evaluateStop({ cwd: t.repo.dir, home: t.home, stopHookActive: false })).reason, 'already_reminded');
});

test('stop: respects project specGlobs', async () => {
  const { repo, home } = await workRepo();
  await repo.write('.heirloom/config.json', JSON.stringify({ schemaVersion: 1, specGlobs: ['design/**'] }));
  await repo.write('specs/x.md', 'spec\n');
  await repo.write('src/a.mjs', 'export const a = 2;\n');
  assert.equal((await evaluateStop({ cwd: repo.dir, home, stopHookActive: false })).reason, 'no_spec');
  await repo.write('design/y.md', 'design\n');
  assert.equal((await evaluateStop({ cwd: repo.dir, home, stopHookActive: false })).remind, true);
});

/**
 * @param {string} root
 * @param {string} id
 * @param {'decision' | 'axiom'} kind
 * @param {string} title
 * @param {string[]} codePaths
 */
async function record(root, id, kind, title, codePaths, active = true) {
  const body = kind === 'axiom' ? '\n## 유지할 성질\n\nP\n' : '\n## 문제\n\nP\n\n## 선택과 이유\n\nC\n';
  await writeRecord(root, {
    meta: {
      schemaVersion: 1,
      id,
      kind,
      title,
      active,
      codePaths,
      topics: [],
      supersedes: [],
      supersededBy: null,
      relations: [],
      sources: [{ ref: 'docs/spec.md', sha256: 'a'.repeat(64) }],
      taskId: 't-20261112-00000000',
      approval: { id: 'ap-000000000000', signer: 'SHA256:x', approvedAt: '2026-11-12T00:00:00Z' },
    },
    body,
  });
}

test('session context: convention only outside a git repository', async () => {
  const dir = await tempDir('plain');
  const context = await buildSessionContext({ cwd: dir, home: dir, pluginRoot: PLUGIN_ROOT });
  assert.match(context, /<heirloom-convention>/);
  assert.doesNotMatch(context, /^name: using-heirloom/m, 'front matter is stripped');
  assert.doesNotMatch(context, /^<heirloom-project>$/m);
});

test('session context: names the skills folder, so `<this skill>` in a SKILL.md resolves without a search', async () => {
  const dir = await tempDir('plain');
  const context = await buildSessionContext({ cwd: dir, home: dir, pluginRoot: PLUGIN_ROOT });
  const convention = /** @type {string} */ (/<heirloom-convention>([\s\S]*)<\/heirloom-convention>/.exec(context)?.[1]);
  const lines = convention.split('\n').filter((l) => l.includes(path.join(PLUGIN_ROOT, 'skills')));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /<this skill>/);
});

test('session context: rules, no scope from records before the pivot, pending tasks', async () => {
  const { upstream, repo, home } = await workRepo();
  // Schema 1 records are past records since the pivot: they give no scope (pivot 7).
  await record(upstream.dir, 'a-00000001', 'axiom', '승인은 사람만 한다', ['skills/**']);
  await record(upstream.dir, 'd-00000001', 'decision', '무관한 결정', ['lib/other.mjs']);
  await record(upstream.dir, 'd-00000002', 'decision', '관련 결정', ['src/**/*.mjs', 'lib/other.mjs']);
  await record(upstream.dir, 'd-00000003', 'decision', '경로 없는 결정', []);
  await record(upstream.dir, 'd-00000004', 'decision', '폐기된 결정', ['src/gone.mjs'], false);
  upstream.commitAll('records');
  repo.git('fetch', '-q', 'origin');
  repo.git('merge', '-q', 'origin/main');
  await repo.write('.heirloom/config.json', JSON.stringify({ schemaVersion: 1, sessionIndex: { maxDecisions: 2 } }));
  repo.commitAll('config');
  await repo.write('src/a.mjs', 'export const a = 2;\n');

  const info = await repoInfo(repo.dir);
  const { worktreeId } = await resolveIds(home, info);
  const taskId = /** @type {string} */ (await taskIdFor(home, { worktreeId, branch: 'feat', specRef: null }));
  const events = taskPaths(home, taskId).events;
  for (const e of [
    { type: 'prepared', sourceHash: `sha256:${'b'.repeat(64)}`, attempt: 1 },
    { type: 'draft_checked', ok: true },
    { type: 'awaiting_approval' },
    { type: 'approved', approvalId: 'ap-000000000001' },
  ]) {
    await appendEvent(events, /** @type {any} */ (e));
  }

  const context = await buildSessionContext({ cwd: repo.dir, home, pluginRoot: PLUGIN_ROOT });
  assert.match(context, /## 규칙\n- 요청이 기존 결정과 충돌하면[^\n]*\n- spec 문서는 작성 시점의 의도다/);
  assert.doesNotMatch(context, /결정 기록 범위/);
  assert.doesNotMatch(context, /d-0000000\d|a-00000001|무관한 결정|승인은 사람만 한다|src\/gone\.mjs/, 'no ids, titles, axioms or inactive records');
  assert.match(context, new RegExp(`${taskId}.*승인됨`));
  assert.match(context, /apply-approval/);
});

test('session context: no scope section without decisions', async () => {
  const { repo, home } = await workRepo();
  const context = await buildSessionContext({ cwd: repo.dir, home, pluginRoot: PLUGIN_ROOT });
  assert.match(context, /## 규칙/);
  assert.doesNotMatch(context, /결정 기록 범위/);
});

test('session context: says once when the target branch cannot be resolved, and how to set it', async () => {
  const { repo, home } = await workRepo();
  assert.doesNotMatch(await buildSessionContext({ cwd: repo.dir, home, pluginRoot: PLUGIN_ROOT }), /대상 브랜치를 정할 수 없음/);

  repo.git('remote', 'set-head', 'origin', '-d');
  const context = await buildSessionContext({ cwd: repo.dir, home, pluginRoot: PLUGIN_ROOT });
  const project = /** @type {string} */ (/<heirloom-project>([\s\S]*)<\/heirloom-project>/.exec(context)?.[1]);
  const lines = project.split('\n').filter((l) => l.includes('대상 브랜치를 정할 수 없음'));
  assert.equal(lines.length, 1);
  assert.match(lines[0], /origin\/HEAD/, 'the reason');
  assert.match(lines[0], /머지 판정과 Stop 훅/);
  assert.match(lines[0], /git remote set-head origin --auto/);
  assert.match(lines[0], /baseBranch/);
});

test('session context: does not create id files in a repository never used with Heirloom', async () => {
  const { repo, home } = await workRepo();
  await buildSessionContext({ cwd: repo.dir, home, pluginRoot: PLUGIN_ROOT });
  await assert.rejects(access(path.join(repo.dir, '.git', 'heirloom-repo-id')));
});

test('session context: lists commit message guides', async () => {
  const { repo, home } = await workRepo();
  await repo.write('.gitmessage', '# template\n');
  await repo.write('CONTRIBUTING.md', '# contributing\n');
  repo.git('config', 'commit.template', '.gitmessage');
  const context = await buildSessionContext({ cwd: repo.dir, home, pluginRoot: PLUGIN_ROOT });
  assert.match(context, /\.gitmessage/);
  assert.match(context, /CONTRIBUTING\.md/);
});

test('session context: hundreds of tasks in one worktree do not hit the open-file limit (256 on macOS)', { skip: process.platform === 'win32' && 'no ulimit' }, async () => {
  const { repo, home } = await workRepo();
  const { worktreeId } = await resolveIds(home, await repoInfo(repo.dir));
  const at = '2026-11-12T00:00:00.000Z';
  const prefix = [
    { type: 'prepared', sourceHash: `sha256:${'b'.repeat(64)}`, attempt: 1, at },
    { type: 'draft_checked', ok: true, at },
    { type: 'awaiting_approval', at },
  ];
  /** @type {Record<string, string>} */
  const tasks = {};
  for (let i = 0; i < 400; i += 1) {
    const taskId = `t-20261101-${String(i).padStart(8, '0')}`;
    const last = i % 4 ? { type: 'returned', outcome: 'reverted', items: [{ id: 's1', title: `단계${i}`, verdict: 'revert', reason: '이유' }], at } : { type: 'discarded', at };
    const file = taskPaths(home, taskId).events;
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, [...prefix, last].map((e) => `${JSON.stringify(e)}\n`).join(''));
    tasks[taskKey({ worktreeId, branch: `b${i}`, specRef: null })] = taskId;
  }
  await updateIndex(home, (index) => void Object.assign(index.tasks, tasks));

  const script = `import { buildSessionContext } from ${JSON.stringify(path.join(PLUGIN_ROOT, 'skills/using-heirloom/lib/session-context.mjs'))};
process.stdout.write(await buildSessionContext({ cwd: ${JSON.stringify(repo.dir)}, home: ${JSON.stringify(home)}, pluginRoot: ${JSON.stringify(PLUGIN_ROOT)}, budgetMs: 60000 }));`;
  const context = execFileSync('sh', ['-c', 'ulimit -n 256 && exec "$0" --input-type=module -e "$1"', process.execPath, script], { encoding: 'utf8' });
  const project = context.slice(context.lastIndexOf('<heirloom-project>'));
  assert.doesNotMatch(project, /프로젝트 맥락을 읽지 못했다/);
  assert.equal(project.match(/: 사람이 판정에서 되돌림\(단계\d+ 되돌림: 이유\)/g)?.length, 300);
});
