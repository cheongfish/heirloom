// Spec handling of a judgment (pivot 5.6): what the spec becomes when an explanation step
// citing it is reverted, the refusal of a handoff that left those lines as they were, and the
// spec's lifetime once every step is understood.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { SPEC, STEPS, judge, judgedTask } from '../helpers/judge-fixture.mjs';
import { applyApproval } from '../../skills/using-heirloom/lib/apply.mjs';
import { evaluateStop } from '../../skills/using-heirloom/lib/reminder.mjs';
import { judgeView } from '../../skills/using-heirloom/dashboard/judge.mjs';
import { readEvents } from '../../skills/using-heirloom/lib/events.mjs';
import { writePrBody } from '../../skills/using-heirloom/lib/judgment-pr.mjs';
import { taskPaths } from '../../skills/using-heirloom/lib/paths.mjs';
import { prepareHandoff } from '../../skills/using-heirloom/lib/prepare.mjs';
import { runProbes } from '../../skills/using-heirloom/lib/probe.mjs';
import { submitDraft } from '../../skills/using-heirloom/lib/submit.mjs';
import { tempDir } from '../helpers/git-fixture.mjs';

const REVERT_S1 = { s1: { verdict: 'revert', reason: '경계는 10개로 둔다' } };

/** @param {string} p */
const exists = (p) => access(p).then(() => true, () => false);

/**
 * Send the fixture's work back with s1 (which cites the spec) reverted, then hand off again
 * after `change`: the same probes and draft, its spec quote following the spec.
 * @param {string | null} choice
 * @param {(t: Awaited<ReturnType<typeof judgedTask>>) => Promise<void>} change
 */
async function returnedThenAgain(choice, change) {
  const t = await judgedTask();
  const returned = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash, verdicts: { s1: { ...REVERT_S1.s1, ...(choice ? { spec: choice } : {}) } } });
  const paths = taskPaths(t.home, t.taskId);
  const oldDraft = JSON.parse(await readFile(path.join(paths.approvals, `${returned.id}.draft.json`), 'utf8'));
  const probeSpec = JSON.parse(await readFile(path.join(paths.probes, 'spec.json'), 'utf8'));
  await change(t);
  const prepared = /** @type {any} */ (await prepareHandoff({ cwd: t.repo.dir, home: t.home, specs: [SPEC] }));
  const probes = /** @type {any} */ (await runProbes({ home: t.home, taskId: t.taskId, spec: probeSpec }));
  const specLine = (await readFile(path.join(t.repo.dir, SPEC), 'utf8')).split('\n')[2];
  const draft = { ...oldDraft, inputSourceHash: prepared.source.hash, probeSetHash: probes.probeSetHash };
  for (const q of draft.steps) for (const s of q.sources ?? []) {
    delete s.sha256;
    s.quote = specLine;
  }
  await writeFile(paths.draft, JSON.stringify(draft));
  const submitted = await submitDraft({ home: t.home, taskId: t.taskId }).catch((/** @type {any} */ e) => e);
  return { ...t, returned, prepared, submitted, paths, sourceHash: prepared.source.hash };
}

test('a reverted step citing the spec needs a spec choice; the choice and the cited lines are signed and passed on', async () => {
  const t = await judgedTask();
  const view = /** @type {any} */ (await judgeView({ home: t.home, taskId: t.taskId }));
  assert.deepEqual(view.specs, [SPEC]);
  assert.equal(view.specAfterMergeDefault, 'keep');
  assert.deepEqual(view.steps.map((/** @type {any} */ q) => [q.id, q.citesSpec]), [['s1', true], ['s2', false]]);

  const missing = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash, verdicts: REVERT_S1 }).catch((e) => e.message);
  assert.match(missing, /s1: spec을 인용한 단계를 되돌릴 때는 spec 처리\(spec-wrong, defer, snapshot\)를 골라야 함/);
  const misplaced = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash, verdicts: { s1: { verdict: 'understood', spec: 'defer' } } }).catch((e) => e.message);
  assert.match(misplaced, /s1: spec 처리는 spec을 인용한 단계를 되돌릴 때만 고름/);
  const onQuestion = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash, verdicts: { s1: { verdict: 'question', reason: '왜?', spec: 'defer' } } }).catch((e) => e.message);
  assert.match(onQuestion, /s1: spec 처리는 spec을 인용한 단계를 되돌릴 때만 고름/);

  const returned = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash, verdicts: { s1: { ...REVERT_S1.s1, spec: 'spec-wrong' } } });
  assert.equal(returned.outcome, 'returned');
  assert.equal(returned.specAfterMerge, undefined);
  const s1 = returned.items.find((/** @type {any} */ i) => i.id === 's1');
  assert.equal(s1.spec.choice, 'spec-wrong');
  assert.deepEqual(s1.spec.parts.map((/** @type {any} */ p) => [p.ref, p.lines, p.block]), [[SPEC, [3, 3], '할인 경계를 100개로 바꾼다.']]);
  const event = (await readEvents(taskPaths(t.home, t.taskId).events)).filter((e) => e.type === 'returned').at(-1);
  assert.deepEqual(/** @type {any} */ (event).items, [{ id: 's1', kind: 'step', title: STEPS[0].title, verdict: 'revert', reason: '경계는 10개로 둔다', spec: 'spec-wrong' }]);

  await t.repo.write('src/cart.mjs', 'export const total = ({ qty, unit }) => (qty >= 10 ? qty * unit * 0.9 : qty * unit);\n');
  const prepared = /** @type {any} */ (await prepareHandoff({ cwd: t.repo.dir, home: t.home, specs: [SPEC] }));
  assert.deepEqual(prepared.previousJudgment.returned[0].spec, { choice: 'spec-wrong', parts: [{ ref: SPEC, lines: [3, 3], quote: '할인 경계를 100개로 바꾼다.' }] });
});

test("'spec이 틀렸다' with the cited line left as it was: the next handoff is refused", async () => {
  const r = await returnedThenAgain('spec-wrong', async (t) => {
    await t.repo.write('src/cart.mjs', 'export const total = ({ qty, unit }) => qty * unit;\n');
  });
  assert.equal(r.submitted.code, 'E_VERIFY');
  assert.match(r.submitted.message, new RegExp(`spec ${SPEC}:3-3: 판정 ${r.returned.id}에서 s1을\\(를\\) 되돌리며 'spec이 틀렸다'를 골랐는데 인용한 줄이 그대로임`));
});

test("'미룬다' with text added to the cited line itself: the line counts as changed", async () => {
  const r = await returnedThenAgain('defer', async (t) => {
    await t.repo.write(SPEC, '# cart\n\n할인 경계를 100개로 바꾼다. 보류: #12\n');
  });
  assert.ok(!(r.submitted instanceof Error), r.submitted?.message);
  assert.equal(r.submitted.state, 'awaiting_approval');
});

test("'미룬다' with a marker added only next to the cited line: still refused", async () => {
  const r = await returnedThenAgain('defer', async (t) => {
    await t.repo.write(SPEC, '# cart\n\n할인 경계를 100개로 바꾼다.\n보류: #12\n');
  });
  assert.equal(r.submitted.code, 'E_VERIFY');
  assert.match(r.submitted.message, /'미룬다'를 골랐는데 인용한 줄이 그대로임/);
});

test("'spec은 스냅샷': the spec stays, the handoff goes through and the PR paragraph says the part is not implemented", async () => {
  const r = await returnedThenAgain('snapshot', async (t) => {
    await t.repo.write('src/label.mjs', "export const label = 'v2';\n");
  });
  assert.ok(!(r.submitted instanceof Error), r.submitted?.message);
  const accepted = await judge({ home: r.home, taskId: r.taskId, sourceHash: r.sourceHash });
  assert.equal(accepted.outcome, 'accepted');
  const body = path.join(await tempDir('body'), 'body.md');
  const written = await writePrBody({ home: r.home, taskId: r.taskId, bodyFile: body });
  assert.match(written.section, new RegExp(`- spec \`${SPEC}:3-3\` "할인 경계를 100개로 바꾼다\\.": 구현하지 않음\\. spec은 작성 시점의 스냅샷이라 고치지 않음\\. 이유: "경계는 10개로 둔다"`));
  assert.match(written.section, new RegExp(`- spec \`${SPEC}\`: 유지\\.`));
});

test('lifetime: delete removes the spec on apply, without making the judgment stale', async () => {
  const t = await judgedTask();
  const accepted = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash, lifetime: { action: 'delete' } });
  assert.deepEqual(accepted.specAfterMerge, { action: 'delete', specs: [SPEC] });
  const applied = /** @type {any} */ (await applyApproval({ home: t.home, taskId: t.taskId }));
  assert.deepEqual(applied.spec, { action: 'delete', specs: [{ ref: SPEC, status: 'deleted' }], pending: false });
  assert.deepEqual(applied.removed, [SPEC]);
  assert.equal(await exists(path.join(t.repo.dir, SPEC)), false);
  assert.match(t.repo.git('status', '--porcelain'), new RegExp(`^D  ${SPEC}`, 'm'));
  assert.equal(applied.status.reason, null);
  const again = /** @type {any} */ (await applyApproval({ home: t.home, taskId: t.taskId }));
  assert.deepEqual(again.spec.specs, [{ ref: SPEC, status: 'deleted' }]);
});

test('lifetime: archive moves the spec; a spec with uncommitted changes waits for a commit', async () => {
  const t = await judgedTask({ commit: false });
  const judgment = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash, lifetime: { action: 'archive' } });
  assert.deepEqual(judgment.specAfterMerge, { action: 'archive', specs: [SPEC] });
  const first = /** @type {any} */ (await applyApproval({ home: t.home, taskId: t.taskId }));
  assert.deepEqual(first.spec, { action: 'archive', specs: [{ ref: SPEC, status: 'uncommitted' }], pending: true });
  assert.equal(await exists(path.join(t.repo.dir, SPEC)), true);
  t.repo.commitAll('work');
  const second = /** @type {any} */ (await applyApproval({ home: t.home, taskId: t.taskId }));
  assert.deepEqual(second.spec.specs, [{ ref: SPEC, status: 'archived', to: 'docs/specs/archive/cart.md' }]);
  assert.deepEqual(second.files, ['docs/specs/archive/cart.md']);
  assert.equal(await exists(path.join(t.repo.dir, 'docs/specs/archive/cart.md')), true);
  assert.equal(await exists(path.join(t.repo.dir, SPEC)), false);
});

test('lifetime: keep is the default and its owner is optional; a returned judgment takes no lifetime; the project default applies', async () => {
  const d = await judgedTask();
  assert.equal((/** @type {any} */ (await judgeView({ home: d.home, taskId: d.taskId }))).specAfterMergeDefault, 'keep');
  const keepByDefault = await judge({ home: d.home, taskId: d.taskId, sourceHash: d.sourceHash });
  assert.deepEqual(keepByDefault.specAfterMerge, { action: 'keep', specs: [SPEC] });
  const keptWithoutOwner = /** @type {any} */ (await applyApproval({ home: d.home, taskId: d.taskId }));
  assert.deepEqual(keptWithoutOwner.spec, { action: 'keep', specs: [{ ref: SPEC, status: 'kept' }], pending: false });
  const body = path.join(await tempDir('body'), 'body.md');
  assert.match((await writePrBody({ home: d.home, taskId: d.taskId, bodyFile: body })).section, new RegExp(`- spec \`${SPEC}\`: 유지\.\n`));

  const b = await judgedTask();
  const blank = await judge({ home: b.home, taskId: b.taskId, sourceHash: b.sourceHash, lifetime: { action: 'keep', owner: '  ' } });
  assert.deepEqual(blank.specAfterMerge, { action: 'keep', specs: [SPEC] }, 'a blank owner is no owner');

  const t = await judgedTask();
  const ownerOnDelete = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash, lifetime: { action: 'delete', owner: '결제팀' } }).catch((e) => e.message);
  assert.match(ownerOnDelete, /owner는 spec을 유지할 때만 적음/);
  const onReturn = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash, verdicts: { s2: { verdict: 'revert', reason: '틀림' } }, lifetime: { action: 'delete' } }).catch((e) => e.message);
  assert.match(onReturn, /spec 수명은 모든 단계를 이해했을 때만 고름/);
  const kept = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash, lifetime: { action: 'keep', owner: '결제팀' } });
  assert.deepEqual(kept.specAfterMerge, { action: 'keep', specs: [SPEC], owner: '결제팀' });
  const applied = /** @type {any} */ (await applyApproval({ home: t.home, taskId: t.taskId }));
  assert.deepEqual(applied.spec, { action: 'keep', owner: '결제팀', specs: [{ ref: SPEC, status: 'kept' }], pending: false });
  assert.match((await writePrBody({ home: t.home, taskId: t.taskId, bodyFile: body })).section, new RegExp(`- spec \`${SPEC}\`: 유지\. 소유자: 결제팀\.`));

  const u = await judgedTask({ config: { schemaVersion: 1, spec: { afterMerge: 'archive' } } });
  const view = /** @type {any} */ (await judgeView({ home: u.home, taskId: u.taskId }));
  assert.equal(view.specAfterMergeDefault, 'archive');
  const byDefault = await judge({ home: u.home, taskId: u.taskId, sourceHash: u.sourceHash });
  assert.equal(byDefault.specAfterMerge?.action, 'archive');
});

/** @param {{ repo: { dir: string }, home: string }} t */
const stopAfter = (t) => evaluateStop({ cwd: t.repo.dir, home: t.home, stopHookActive: false });

test('stop after apply: the spec lifetime the person chose is not a change that needs a recheck', async () => {
  const deleted = await judgedTask();
  await judge({ home: deleted.home, taskId: deleted.taskId, sourceHash: deleted.sourceHash, lifetime: { action: 'delete' } });
  await applyApproval({ home: deleted.home, taskId: deleted.taskId });
  assert.equal(await exists(path.join(deleted.repo.dir, SPEC)), false);
  assert.equal((await stopAfter(deleted)).remind, false, 'deleted as chosen');
  deleted.repo.git('commit', '-qm', 'spec 삭제');
  assert.equal((await stopAfter(deleted)).remind, false, 'deleted as chosen, committed');

  const archived = await judgedTask();
  await judge({ home: archived.home, taskId: archived.taskId, sourceHash: archived.sourceHash, lifetime: { action: 'archive' } });
  await applyApproval({ home: archived.home, taskId: archived.taskId });
  assert.equal((await stopAfter(archived)).remind, false, 'archived as chosen');
});

test('stop after apply: a spec changed in any other way still asks for a recheck', async () => {
  const edited = await judgedTask();
  await judge({ home: edited.home, taskId: edited.taskId, sourceHash: edited.sourceHash, lifetime: { action: 'delete' } });
  await edited.repo.write(SPEC, '# cart\n\n할인 경계를 50개로 바꾼다.\n');
  const editedStop = await stopAfter(edited);
  assert.equal(editedStop.reason, 'recheck', 'delete was chosen, but the spec was edited instead');
  assert.match(editedStop.message ?? '', new RegExp(SPEC.replace(/\./g, '\\.')));

  const archivedThenEdited = await judgedTask();
  await judge({ home: archivedThenEdited.home, taskId: archivedThenEdited.taskId, sourceHash: archivedThenEdited.sourceHash, lifetime: { action: 'archive' } });
  await applyApproval({ home: archivedThenEdited.home, taskId: archivedThenEdited.taskId });
  await archivedThenEdited.repo.write('docs/specs/archive/cart.md', '# cart\n\n할인 경계를 50개로 바꾼다.\n');
  assert.equal((await stopAfter(archivedThenEdited)).reason, 'recheck', 'the archived copy differs from the judged spec');

  const keptButGone = await judgedTask();
  await judge({ home: keptButGone.home, taskId: keptButGone.taskId, sourceHash: keptButGone.sourceHash, lifetime: { action: 'keep' } });
  keptButGone.repo.git('rm', '-q', '--', SPEC);
  assert.equal((await stopAfter(keptButGone)).reason, 'recheck', 'keep was chosen, but the spec is gone');
});
