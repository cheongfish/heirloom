// Recheck after a judgment: an explanation step whose words and code did not change keeps its
// verdict, the others are judged again; changed code no step points at is reported and shown as
// unexplained.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { CART_HEAD, SHIP_STEP, SPEC, judge, judgedTask } from '../helpers/judge-fixture.mjs';
import { judgeTask, judgeView } from '../../skills/using-heirloom/dashboard/judge.mjs';
import { draftDigest } from '../../skills/using-heirloom/lib/canonical.mjs';
import { taskPaths } from '../../skills/using-heirloom/lib/paths.mjs';
import { prepareHandoff } from '../../skills/using-heirloom/lib/prepare.mjs';
import { runProbes } from '../../skills/using-heirloom/lib/probe.mjs';
import { submitDraft } from '../../skills/using-heirloom/lib/submit.mjs';

/** A judged and accepted task, then a change, prepared again with the same probes and draft. */
async function recheck(/** @type {(t: Awaited<ReturnType<typeof judgedTask>>) => Promise<void>} */ change, /** @type {(d: any) => void} */ editDraft = () => {}, /** @type {Parameters<typeof judgedTask>[0]} */ task = {}) {
  const t = await judgedTask(task);
  const first = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash });
  const paths = taskPaths(t.home, t.taskId);
  const oldDraft = JSON.parse(await readFile(path.join(paths.approvals, `${first.id}.draft.json`), 'utf8'));
  const spec = JSON.parse(await readFile(path.join(paths.probes, 'spec.json'), 'utf8'));
  await change(t);
  const prepared = /** @type {any} */ (await prepareHandoff({ cwd: t.repo.dir, home: t.home, specs: [SPEC] }));
  const probes = /** @type {any} */ (await runProbes({ home: t.home, taskId: t.taskId, spec }));
  const draft = { ...oldDraft, inputSourceHash: prepared.source.hash, probeSetHash: probes.probeSetHash };
  editDraft(draft);
  await writeFile(paths.draft, JSON.stringify(draft));
  const submitted = /** @type {any} */ (await submitDraft({ home: t.home, taskId: t.taskId }));
  const view = /** @type {any} */ (await judgeView({ home: t.home, taskId: t.taskId }));
  return { ...t, first, prepared, submitted, view, paths };
}

test('unchanged code: every step keeps its verdict; the new file is reported and judged as unexplained', async () => {
  const r = await recheck(async (t) => {
    await t.repo.write('src/label.mjs', "export const label = 'v2';\n");
  });
  assert.deepEqual(r.prepared.recheck, { kind: 'explanation', basedOn: r.first.id, mergeBaseChanged: false, changes: [{ path: 'src/label.mjs', reason: 'added' }], unlinked: ['src/label.mjs'] });
  assert.ok(r.submitted.warnings.includes('재확인: 어느 설명 단계도 가리키지 않는 바뀐 파일 (src/label.mjs)'), r.submitted.warnings.join('\n'));
  assert.equal(r.view.basedOn, r.first.id);
  assert.deepEqual(r.view.unlinked, ['src/label.mjs']);
  assert.deepEqual(r.view.steps.map((/** @type {any} */ s) => [s.id, s.carried?.verdict]), [['s1', 'understood'], ['s2', 'understood']]);
  assert.deepEqual(r.view.unexplained.map((/** @type {any} */ u) => [u.title, u.carried]), [['src/label.mjs:1', null]]);

  const draftSha256 = draftDigest(JSON.parse(await readFile(r.paths.draft, 'utf8')));
  const request = (/** @type {any[]} */ items) => ({ draftSha256, sourceHash: r.prepared.source.hash, items, specAfterMerge: { action: 'delete' } });
  const refused = await judgeTask({ home: r.home, taskId: r.taskId, keystore: 'file', request: request([{ id: 's1', verdict: 'understood' }]) }).catch((e) => e.message);
  assert.match(refused, /s1: 이전 판정이 유지되는 항목은 다시 판정하지 않음/);
  const second = await judgeTask({ home: r.home, taskId: r.taskId, keystore: 'file', request: request([{ id: r.view.unexplained[0].id, verdict: 'checked' }]) });
  assert.equal(second.outcome, 'accepted');
  assert.equal(second.basedOn, r.first.id);
  assert.deepEqual(second.items.map((/** @type {any} */ i) => [i.id, i.verdict, i.carried ?? false]), [
    ['s1', 'understood', true],
    ['s2', 'understood', true],
    [r.view.unexplained[0].id, 'checked', false],
  ]);
});

test('changed code asks again the step that points at it; the others keep their verdict', async () => {
  const r = await recheck(
    async (t) => {
      await t.repo.write('src/cart.mjs', CART_HEAD.replace('qty >= 100', 'qty >= 12'));
    },
    (d) => {
      // The agent rewrites what no longer holds: 12 items now get the discount on both sides.
      d.steps[0].evidence.text = '12개 구매 결제액은 108 그대로';
    },
  );
  assert.deepEqual(r.prepared.recheck.unlinked, [], 'the change is in a file a step points at');
  assert.deepEqual(r.view.steps.map((/** @type {any} */ s) => [s.id, Boolean(s.carried)]), [['s1', false], ['s2', true]]);
});

test('a step worded differently is asked again even when its code did not change', async () => {
  const r = await recheck(
    async (t) => {
      await t.repo.write('src/label.mjs', "export const label = 'v2';\n");
    },
    (d) => {
      d.steps[1].body = ['수량과 단가를 곱하는 줄은 손대지 않았다.'];
    },
  );
  assert.deepEqual(r.view.steps.map((/** @type {any} */ s) => [s.id, Boolean(s.carried)]), [['s1', true], ['s2', false]]);
});

test('a changed file whose name looks like a glob is linked by the step that points at it', async () => {
  const file = 'src/{lang}.mjs';
  const fee = (/** @type {number} */ free) => `export function fee(total) {\n  return total >= ${free} ? 0 : 3000;\n}\n`;
  const r = await recheck(
    async (t) => {
      await t.repo.write(file, fee(20000));
    },
    undefined,
    {
      baseFiles: { [file]: fee(50000) },
      headFiles: { [file]: fee(30000) },
      editDraft: (d) => {
        d.steps.push({ ...structuredClone(SHIP_STEP), locs: [{ file, lines: [2, 2], symbol: 'total' }] });
        d.lanes.modules.push({ name: '배송', role: '배송비 계산', files: [file], delta: [{ before: '5만 원 이상 무료', after: '3만 원 이상 무료' }] });
      },
    },
  );
  assert.deepEqual(r.prepared.recheck.changes, [{ path: file, reason: 'edited' }]);
  assert.deepEqual(r.prepared.recheck.unlinked, [], 'a step points at the file');
});
