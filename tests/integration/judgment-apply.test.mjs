// Applying a judgment (pivot 5.5, 6.2): no records yet, the PR paragraph comes from the
// signed judgment only, the status goes on the commit that holds exactly the judged code,
// and only a code change (not Markdown) after the judgment stops the apply.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFile, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { tempDir } from '../helpers/git-fixture.mjs';
import { CART_HEAD, SPEC, judge, judgedTask, twoHunkTask } from '../helpers/judge-fixture.mjs';
import { recordPathCheck } from '../../skills/using-heirloom/dashboard/judge.mjs';
import { deriveState, readEvents } from '../../skills/using-heirloom/lib/events.mjs';
import { SECTION_END, SECTION_START, mergeSection } from '../../skills/using-heirloom/lib/judgment-pr.mjs';
import { taskPaths } from '../../skills/using-heirloom/lib/paths.mjs';
import { prepareHandoff } from '../../skills/using-heirloom/lib/prepare.mjs';
import { buildSessionContext } from '../../skills/using-heirloom/lib/session-context.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const script = (/** @type {string} */ name) => path.join(ROOT, 'skills', 'apply-approval', 'scripts', `${name}.mjs`);

/**
 * A judged task on a GitHub or GitLab remote, with the fake gh or glab on PATH.
 * `twoHunks`: the fixture with a second changed file, so 줄 짚기 asks s1 and s3; `picks` are
 * the lines picked for them (the rest are picked right).
 * @param {{ provider?: 'github' | 'gitlab', commit?: boolean, verdicts?: any, config?: object, editDraft?: (draft: any) => void, twoHunks?: boolean, picks?: Record<string, { file: string | null, line: number | null }> }} [options]
 */
async function setup({ provider = 'github', commit = true, verdicts, config, editDraft, twoHunks = false, picks = {} } = {}) {
  const t = await (twoHunks ? twoHunkTask : judgedTask)({ commit, config, editDraft });
  for (const [stepId, pick] of Object.entries(picks)) await recordPathCheck({ home: t.home, taskId: t.taskId, request: { stepId, ...pick } });
  const judgment = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash, verdicts });
  t.repo.git('remote', 'set-url', 'origin', provider === 'github' ? 'https://github.com/acme/widgets.git' : 'https://gitlab.com/acme/tools/widgets.git');
  const dir = await tempDir('fakes');
  const state = path.join(dir, 'state.json');
  await writeFile(state, JSON.stringify(provider === 'github' ? {} : { hosts: ['gitlab.com'] }));
  const bin = await tempDir('bin');
  await symlink(execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim(), path.join(bin, 'git'));
  await symlink(process.execPath, path.join(bin, 'node'));
  const env = {
    ...process.env,
    PATH: [path.join(ROOT, 'tests', 'helpers', provider === 'github' ? 'fake-gh' : 'fake-glab'), bin].join(path.delimiter),
    HEIRLOOM_HOME: t.home,
    HEIRLOOM_KEYSTORE: 'file',
    GIT_TERMINAL_PROMPT: '0',
    GIT_SSH_COMMAND: 'false',
    [provider === 'github' ? 'FAKE_GH_STATE' : 'FAKE_GLAB_STATE']: state,
  };
  /** @param {string} name @param {string[]} args */
  const run = (name, args) => {
    const r = spawnSync(process.execPath, [script(name), ...args], { cwd: t.repo.dir, env, encoding: 'utf8' });
    return { status: r.status, out: r.stdout ? JSON.parse(r.stdout) : null, stderr: r.stderr };
  };
  const fake = async () => JSON.parse(await readFile(state, 'utf8'));
  return { ...t, judgment, run, fake, dir };
}

test('github: apply a judgment, write the paragraph into the body, record the PR and post the status on the judged commit', async () => {
  const t = await setup();
  const head = t.repo.git('rev-parse', 'HEAD');
  const applied = t.run('apply', ['--task', t.taskId]);
  assert.equal(applied.status, 0, applied.stderr);
  const data = applied.out.data;
  assert.equal(data.kind, 'judgment');
  assert.equal(data.state, 'applied');
  assert.deepEqual(data.files, []);
  assert.deepEqual(data.status, { sha: head, reason: null });
  assert.equal(data.pr.available, true);
  assert.equal(data.pr.repo, 'acme/widgets');

  const body = path.join(t.dir, 'body.md');
  await writeFile(body, '## 요약\n\n템플릿 내용\n');
  const written = t.run('pr-body', ['--task', t.taskId, '--body-file', body]);
  assert.equal(written.status, 0, written.stderr);
  const text = await readFile(body, 'utf8');
  assert.ok(text.startsWith('## 요약\n\n템플릿 내용\n\n<!-- heirloom:understood:start -->'), text);
  assert.match(text, /### 이해 점검 결과/);
  assert.match(text, /\n대량 할인 경계를 10개에서 100개로 올림\n/);
  assert.match(text, /- 할인 경계가 10개에서 100개로 바뀜 \(`src\/cart\.mjs:3`\) · 실행 확인: 12개 구매 결제액 108 → 120 → 이해함/);
  assert.match(text, /- 합계 계산은 그대로 \(`src\/cart\.mjs:1`\) → 이해함/);
  assert.match(text, /- 실행 증거 없음: 다른 통화에서도 같다/);
  assert.match(text, new RegExp(`<sub>Heirloom 판정 ${t.judgment.id} · 설명 단계 2개 · head ${head.slice(0, 7)}</sub>`));
  // The code flow, folded after the summary, with the changed node and module marked.
  assert.match(text, /\n대량 할인 경계를 10개에서 100개로 올림\n\n<details><summary>코드 흐름<\/summary>\n\n```mermaid\nflowchart LR\n/);
  assert.match(text, /\n {4}n0\["결제액 계산<br\/>total"\]\n[^]*\n {2}class n0,m0 changed\n```\n\n<\/details>\n/);
  assert.doesNotMatch(text, /상태 전이/, 'a numberline gets no state diagram');
  // Running it again replaces the paragraph instead of adding a second one.
  assert.equal(t.run('pr-body', ['--task', t.taskId, '--body-file', body]).status, 0);
  assert.equal((await readFile(body, 'utf8')).split(SECTION_START).length, 2);

  const url = 'https://github.com/acme/widgets/pull/7';
  const done = t.run('complete', ['--task', t.taskId, '--pr-url', url]);
  assert.equal(done.status, 0, done.stderr);
  assert.deepEqual(done.out.data.status, { sha: head, context: 'heirloom/understood', posted: true, error: null });
  assert.match(done.out.data.mergeGate, /heirloom\/understood/, 'the first status on this repository: how to require it for merge');
  assert.match(done.out.data.mergeGate, /Rulesets/);
  assert.deepEqual((await t.fake()).statuses, [{ repo: 'acme/widgets', sha: head, state: 'success', context: 'heirloom/understood', description: `Heirloom 판정 ${t.judgment.id}` }]);
  const events = await readEvents(taskPaths(t.home, t.taskId).events);
  assert.equal(deriveState(events), 'pr_created');
  assert.equal(events.at(-1)?.statusSha, head);

  // A Markdown change after the judgment does not stop anything; a code change does.
  await t.repo.write('docs/notes.md', '# 메모\n');
  assert.equal(t.run('apply', ['--task', t.taskId]).status, 0);
  await t.repo.write('src/cart.mjs', `${CART_HEAD}// more\n`);
  const stale = t.run('apply', ['--task', t.taskId]);
  assert.equal(stale.status, 3);
  assert.match(stale.out.error.message, /판정 이후 코드가 바뀜/);
  assert.equal(deriveState(await readEvents(taskPaths(t.home, t.taskId).events)), 'stale');
});

const prBody = async (/** @type {Awaited<ReturnType<typeof setup>>} */ t) => {
  const body = path.join(t.dir, 'body.md');
  const written = t.run('pr-body', ['--task', t.taskId, '--body-file', body]);
  assert.equal(written.status, 0, written.stderr);
  return readFile(body, 'utf8');
};

test('a states comparison adds the folded state diagram after the code flow', async () => {
  const t = await setup({
    editDraft: (d) => {
      d.compare = {
        type: 'states',
        node: 'total',
        states: [{ id: 'cart', label: '장바구니' }, { id: 'paid', label: '할인 결제', end: true }, { id: 'full', label: '정가 결제', end: true }],
        transitions: [{ from: 'cart', to: 'paid', change: 'same' }, { from: 'cart', to: 'full', change: 'added' }],
      };
    },
  });
  const text = await prBody(t);
  assert.match(text, /<\/details>\n\n<details><summary>상태 전이<\/summary>\n\n```mermaid\nstateDiagram-v2\n[^]*\n {2}s0 --> s2 : \+ 추가\n[^]*```\n\n<\/details>\n/);
});

test('a step asked in 줄 짚기 says in the paragraph whether its line was picked right', async () => {
  const t = await setup({ twoHunks: true, picks: { s3: { file: null, line: null } } });
  const text = await prBody(t);
  assert.match(text, /- 할인 경계가 10개에서 100개로 바뀜 \(`src\/cart\.mjs:3`\) · 실행 확인: [^\n]* → 이해함 \(줄 짚기 맞음\)\n/);
  assert.match(text, /- 합계 계산은 그대로 \(`src\/cart\.mjs:1`\) → 이해함\n/, 'a step not asked says nothing of it');
  assert.match(text, /- 무료 배송 기준이 3만 원으로 내려감 \(`src\/ship\.mjs:2`\) → 이해함 \(줄 짚기 틀림, 정답 확인 후\)\n/);
});

test('pr.diagrams false leaves the diagrams out of the paragraph', async () => {
  const t = await setup({ config: { schemaVersion: 1, pr: { diagrams: false } } });
  const text = await prBody(t);
  assert.match(text, /### 이해 점검 결과/);
  assert.doesNotMatch(text, /<details>|```mermaid/);
});

test('uncommitted judged code: no status commit until it is committed; then the status goes on that commit', async () => {
  const t = await setup({ commit: false });
  const applied = t.run('apply', ['--task', t.taskId]);
  assert.equal(applied.status, 0, applied.stderr);
  assert.deepEqual(applied.out.data.status, { sha: null, reason: 'uncommitted' });
  const url = 'https://github.com/acme/widgets/pull/8';
  const early = t.run('complete', ['--task', t.taskId, '--pr-url', url]);
  assert.equal(early.status, 3);
  assert.match(early.out.error.message, /판정한 코드가 아직 커밋되지 않음/);

  t.repo.commitAll('judged change');
  const head = t.repo.git('rev-parse', 'HEAD');
  assert.deepEqual(t.run('apply', ['--task', t.taskId]).out.data.status, { sha: head, reason: null });
  const done = t.run('complete', ['--task', t.taskId, '--pr-url', url]);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(done.out.data.status.sha, head);
});

test('gitlab: the status is posted on the project of the merge request', async () => {
  const t = await setup({ provider: 'gitlab' });
  const head = t.repo.git('rev-parse', 'HEAD');
  assert.equal(t.run('apply', ['--task', t.taskId]).status, 0);
  const done = t.run('complete', ['--task', t.taskId, '--pr-url', 'https://gitlab.com/acme/tools/widgets/-/merge_requests/3']);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(done.out.data.status.posted, true);
  assert.equal('mergeGate' in done.out.data, false, 'GitHub only');
  assert.deepEqual((await t.fake()).statuses, [{ project: 'acme/tools/widgets', sha: head, state: 'success', name: 'heirloom/understood', description: `Heirloom 판정 ${t.judgment.id}` }]);
});

test('a status that cannot be posted is reported; the PR is still recorded', async () => {
  const t = await setup();
  await writeFile(path.join(t.dir, 'state.json'), JSON.stringify({ fail: 'status' }));
  assert.equal(t.run('apply', ['--task', t.taskId]).status, 0);
  const done = t.run('complete', ['--task', t.taskId, '--pr-url', 'https://github.com/acme/widgets/pull/9']);
  assert.equal(done.status, 0, done.stderr);
  assert.equal(done.out.data.status.posted, false);
  assert.match(done.out.data.status.error, /HTTP 403/);
  assert.equal('mergeGate' in done.out.data, false, 'nothing to require until a status was posted');
  assert.equal(done.out.data.state, 'pr_created');
});

test('a status that failed is posted again when complete.mjs runs again; no second PR', async () => {
  const t = await setup();
  const url = 'https://github.com/acme/widgets/pull/9';
  await writeFile(path.join(t.dir, 'state.json'), JSON.stringify({ fail: 'status' }));
  assert.equal(t.run('apply', ['--task', t.taskId]).status, 0);
  assert.equal(t.run('complete', ['--task', t.taskId, '--pr-url', url]).out.data.status.posted, false);
  await writeFile(path.join(t.dir, 'state.json'), JSON.stringify({}));
  const head = t.repo.git('rev-parse', 'HEAD');
  const retried = t.run('complete', ['--task', t.taskId, '--pr-url', url]);
  assert.equal(retried.status, 0, retried.stderr);
  assert.equal(retried.out.data.state, 'pr_created');
  assert.deepEqual(retried.out.data.status, { sha: head, context: 'heirloom/understood', posted: true, error: null });
  const again = t.run('complete', ['--task', t.taskId, '--pr-url', url]);
  assert.equal(again.status, 0, again.stderr);
  const fake = await t.fake();
  assert.equal(fake.statuses.length, 1, 'posted once after the failure, not on every run');
  assert.deepEqual(fake.prs ?? [], [], 'no PR is created');
});

test('a returned judgment has nothing to apply and no paragraph', async () => {
  const t = await setup({ verdicts: { s2: { verdict: 'revert', reason: '할인이 붙어야 한다' } } });
  const r = t.run('apply', ['--task', t.taskId]);
  assert.equal(r.status, 3);
  assert.match(r.out.error.message, /반영할 승인이 없음 \(현재 상태: returned\)/);
  assert.equal(t.run('pr-body', ['--task', t.taskId, '--body-file', path.join(t.dir, 'b.md')]).status, 3);
});

test('mergeSection: replaces only the marked paragraph', () => {
  const section = `${SECTION_START}\nnew\n${SECTION_END}`;
  assert.equal(mergeSection('', section), `${section}\n`);
  assert.equal(mergeSection(`위\n\n${SECTION_START}\nold\n${SECTION_END}\n\n아래\n`, section), `위\n\n${section}\n\n아래\n`);
});

test('after the PR: a later code change shows at session start, the paragraph says it is rechecking, and prepare names the open PR', async () => {
  const t = await setup();
  const judged = t.repo.git('rev-parse', 'HEAD');
  assert.equal(t.run('apply', ['--task', t.taskId]).status, 0);
  const url = 'https://github.com/acme/widgets/pull/11';
  assert.equal(t.run('complete', ['--task', t.taskId, '--pr-url', url]).status, 0);
  const context = () => buildSessionContext({ cwd: t.repo.dir, home: t.home, pluginRoot: ROOT });
  assert.doesNotMatch(await context(), /판정은 .* 기준인데/, 'nothing to say while the code is the judged code');

  await t.repo.write('src/cart.mjs', `${CART_HEAD}export const extra = 1;\n`);
  t.repo.commitAll('after the PR');
  const now = t.repo.git('rev-parse', 'HEAD');
  assert.match(await context(), new RegExp(`${t.taskId}: PR ${url}의 판정은 ${judged.slice(0, 7)} 기준인데 그 뒤 코드가 바뀜`));

  const body = path.join(t.dir, 'pr.md');
  await writeFile(body, '설명\n');
  assert.equal(t.run('pr-body', ['--task', t.taskId, '--body-file', body]).status, 0);
  const marked = t.run('pr-body', ['--task', t.taskId, '--body-file', body, '--rechecking']);
  assert.equal(marked.status, 0, marked.stderr);
  const text = await readFile(body, 'utf8');
  assert.match(text, new RegExp(`> ${judged.slice(0, 7)} 기준 판정\\. 현재 head\\(${now.slice(0, 7)}\\)와 다름, 재확인 중\\.`));
  assert.match(text, new RegExp(`head ${judged.slice(0, 7)}</sub>`), 'the footer names the judged commit');

  const prepared = /** @type {any} */ (await prepareHandoff({ cwd: t.repo.dir, home: t.home, specs: [SPEC] }));
  assert.deepEqual(prepared.openPr, { url, statusSha: judged });
  assert.equal(prepared.recheck.kind, 'explanation');
});

test('a PR of another branch of the worktree is not reported as changed at session start', async () => {
  const t = await setup();
  assert.equal(t.run('apply', ['--task', t.taskId]).status, 0);
  assert.equal(t.run('complete', ['--task', t.taskId, '--pr-url', 'https://github.com/acme/widgets/pull/13']).status, 0);
  t.repo.git('checkout', '-q', '-b', 'other', 'origin/main');
  await t.repo.write('src/other.mjs', 'export const other = 1;\n');
  t.repo.commitAll('other work');
  assert.doesNotMatch(await buildSessionContext({ cwd: t.repo.dir, home: t.home, pluginRoot: ROOT }), /기준인데 그 뒤 코드가 바뀜/);
});

test('a merged PR is not reported as changed at session start', async () => {
  const t = await setup();
  assert.equal(t.run('apply', ['--task', t.taskId]).status, 0);
  assert.equal(t.run('complete', ['--task', t.taskId, '--pr-url', 'https://github.com/acme/widgets/pull/12']).status, 0);
  // The target branch now holds the work, so the task's own diff against it is empty.
  t.repo.git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  assert.doesNotMatch(await buildSessionContext({ cwd: t.repo.dir, home: t.home, pluginRoot: ROOT }), /기준인데 그 뒤 코드가 바뀜/);
});
