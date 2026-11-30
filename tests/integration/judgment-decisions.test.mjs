// Decision records: a decision the agent proposes and the person keeps in the repository
// becomes a record with anchors, at least one of them a test that locks it; a record can be
// replaced by a new one or retired, and both remove the old file in the same PR.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';

import { judge, judgedTask } from '../helpers/judge-fixture.mjs';
import { tempDir } from '../helpers/git-fixture.mjs';
import { judgeTask, judgeView } from '../../skills/using-heirloom/dashboard/judge.mjs';
import { draftDigest } from '../../skills/using-heirloom/lib/canonical.mjs';
import { taskPaths } from '../../skills/using-heirloom/lib/paths.mjs';
import { applyApproval } from '../../skills/using-heirloom/lib/apply.mjs';
import { writePrBody } from '../../skills/using-heirloom/lib/judgment-pr.mjs';
import { recall } from '../../skills/using-heirloom/lib/recall.mjs';
import { readRecords, serializeRecord } from '../../skills/using-heirloom/lib/records.mjs';

/** A test that passes on base and head, so it can anchor a decision. */
const SMALL_TEST = `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { total } from '../src/cart.mjs';

test('small orders pay full price', () => {
  assert.equal(total({ qty: 5, unit: 10 }), 50);
});
`;
const ANCHORS = [
  { file: 'src/cart.mjs', symbol: 'total' },
  { file: 'test/small.test.mjs', test: 'small orders pay full price' },
];
/** The same anchors as a draft writes them: the test anchor says in plain words what it asserts. */
const DRAFT_ANCHORS = ANCHORS.map((a) => ('test' in a ? { ...a, plain: '5개 구매는 정가로 결제된다' } : a));
const OLD_ID = 'd-aaaaaaaa';
/** A schema 2 record already on the target branch. */
const OLD_RECORD = serializeRecord({
  meta: /** @type {any} */ ({
    schemaVersion: 2,
    id: OLD_ID,
    kind: 'decision',
    choice: '할인 경계는 10개다',
    question: '할인 경계는?',
    scope: ['src/cart.mjs'],
    anchors: ANCHORS,
    source: [{ kind: 'fork-answer', approval: 'ap-aaaaaaaaaaaa', question: 'q4' }],
    replaces: null,
    taskId: 't-20260101-aaaaaaaa',
    approval: { id: 'ap-aaaaaaaaaaaa', signer: 'x', approvedAt: '2026-01-01T00:00:00.000Z' },
  }),
  body: '\n## 질문\n\n할인 경계는?\n',
});

/** @param {string} p */
const exists = (p) => access(p).then(() => true, () => false);

/** A proposal of the fixture: keep the 100-item threshold. @param {Record<string, unknown>} [extra] */
const proposal = (extra = {}) => ({ id: 'k1', choice: '100개부터 할인한다', question: '대량 할인 경계를 몇 개로 둘까', scope: ['src/cart.mjs'], anchors: DRAFT_ANCHORS, ...extra });

/** @param {(d: any) => void} edit */
const withDecisions = (edit) => ({
  baseFiles: { 'test/small.test.mjs': SMALL_TEST, [`.heirloom/decisions/${OLD_ID}.md`]: OLD_RECORD },
  editDraft: edit,
});

test('a decision proposal is checked against the repository and the recorded test run', async () => {
  const refused = await judgedTask(
    withDecisions((d) => {
      d.decisions = [
        proposal({
          scope: ['src/nowhere/**'],
          anchors: [
            { file: 'src/cart.mjs', symbol: 'totals' },
            { file: 'test/cart.test.mjs', test: 'bulk discount for 12' },
            { file: 'test/small.test.mjs', test: 'no such test' },
            { file: 'src/missing.mjs', symbol: 'x' },
          ],
          replaces: 'd-bbbbbbbb',
        }),
      ];
      d.retires = [{ id: 'd-cccccccc', reason: '더 이상 맞지 않음' }];
    }),
  ).catch((e) => e);
  assert.equal(refused.code, 'E_VERIFY');
  const at = '$.decisions[0]';
  for (const m of [
    `${at}.scope[0]: 저장소에 맞는 파일이 없음 (src/nowhere/**)`,
    `${at}.anchors[0].symbol: src/cart.mjs에 없는 이름 (totals)`,
    `${at}.anchors[1].test: head에서 통과하지 않은 테스트 (bulk discount for 12: fail)`,
    `${at}.anchors[2].test: head 테스트 결과에 없는 테스트 (no such test)`,
    `${at}.anchors[3].file: 저장소에 없는 파일 (src/missing.mjs)`,
    `${at}.replaces: 저장소에 없는 결정 기록 (d-bbbbbbbb)`,
    '$.retires[0].id: 저장소에 없는 결정 기록 (d-cccccccc)',
  ]) assert.ok(refused.message.includes(m), `${m}\n${refused.message}`);

  const noTest = await judgedTask(withDecisions((d) => { d.decisions = [proposal({ anchors: [ANCHORS[0]] })]; })).catch((e) => e);
  assert.match(noTest.message, /결정을 잠그는 테스트 앵커\(\{ file, test \}\)가 하나 이상 필요함/);
});

test('keeping a proposed decision writes a record that replaces the old one', async () => {
  const t = await judgedTask(withDecisions((d) => { d.decisions = [proposal({ replaces: OLD_ID })]; }));
  const view = /** @type {any} */ (await judgeView({ home: t.home, taskId: t.taskId }));
  assert.deepEqual(view.decisions.map((/** @type {any} */ d) => d.id), ['k1']);
  const draftSha256 = draftDigest(JSON.parse(await readFile(taskPaths(t.home, t.taskId).draft, 'utf8')));
  const unanswered = await judgeTask({ home: t.home, taskId: t.taskId, keystore: 'file', request: { draftSha256, sourceHash: t.sourceHash, items: view.steps.map((/** @type {any} */ x) => ({ id: x.id, verdict: 'understood' })) } }).catch((e) => e.message);
  assert.match(unanswered, /decisions는 \{ id, keep \} 배열이어야 함/);

  const judgment = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash });
  const kept = judgment.decisions?.[0];
  assert.equal(kept?.keep, true);
  assert.match(String(kept?.recordId), /^d-[0-9a-z]{8}$/);

  const applied = /** @type {any} */ (await applyApproval({ home: t.home, taskId: t.taskId }));
  const file = `.heirloom/decisions/${kept?.recordId}.md`;
  assert.deepEqual(applied.files, [file]);
  assert.ok(applied.removed.includes(`.heirloom/decisions/${OLD_ID}.md`));
  assert.equal(await exists(path.join(t.repo.dir, '.heirloom/decisions', `${OLD_ID}.md`)), false);
  const { decisions, errors } = await readRecords(t.repo.dir);
  assert.deepEqual(errors, []);
  assert.deepEqual(decisions.map((d) => d.meta.id), [kept?.recordId]);
  const meta = decisions[0].meta;
  assert.equal(meta.choice, '100개부터 할인한다');
  assert.equal(meta.question, '대량 할인 경계를 몇 개로 둘까');
  assert.deepEqual(meta.anchors, ANCHORS, 'the record keeps where the decision is held, not the plain words of the draft');
  assert.equal(meta.replaces, OLD_ID);
  assert.deepEqual(meta.source, [{ kind: 'proposal', approval: judgment.id, proposal: 'k1' }]);
  assert.match(await readFile(path.join(t.repo.dir, file), 'utf8'), /## 결정\n\n100개부터 할인한다\n/);

  const body = path.join(await tempDir('body'), 'body.md');
  const written = await writePrBody({ home: t.home, taskId: t.taskId, bodyFile: body });
  assert.match(written.section, new RegExp(`- 결정: 100개부터 할인한다 \\(저장소에 결정 기록 ${kept?.recordId}로 남김, ${OLD_ID} 대체\\)`));
});

test('the screen shows the existing choice, scope and anchor check of a record proposed for retirement', async () => {
  const fixture = withDecisions((d) => { d.retires = [{ id: OLD_ID, reason: '경계가 100개로 바뀌었다' }]; });
  const { ['test/small.test.mjs']: omitted, ...baseFiles } = fixture.baseFiles;
  const { home, taskId } = await judgedTask({ ...fixture, baseFiles });
  const view = /** @type {any} */ (await judgeView({ home, taskId }));
  assert.deepEqual(view.retires.map((/** @type {any} */ r) => [r.id, r.reason, r.record?.choice, r.record?.scope, r.record?.anchorCheck]), [[OLD_ID, '경계가 100개로 바뀌었다', '할인 경계는 10개다', ['src/cart.mjs'], 'possibly-stale']]);
});

test('retiring a record removes it; a proposal not kept writes nothing', async () => {
  const t = await judgedTask(withDecisions((d) => { d.retires = [{ id: OLD_ID, reason: '이제 경계는 100개다' }]; }));
  const judgment = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash });
  assert.deepEqual(judgment.retires, [{ id: OLD_ID, confirmed: true }]);
  const applied = /** @type {any} */ (await applyApproval({ home: t.home, taskId: t.taskId }));
  assert.deepEqual(applied.files, []);
  assert.ok(applied.removed.includes(`.heirloom/decisions/${OLD_ID}.md`));
  assert.equal(await exists(path.join(t.repo.dir, '.heirloom/decisions', `${OLD_ID}.md`)), false);

  const u = await judgedTask(withDecisions((d) => { d.decisions = [proposal()]; }));
  const notKept = await judge({ home: u.home, taskId: u.taskId, sourceHash: u.sourceHash, decisions: { k1: false } });
  assert.deepEqual(notKept.decisions, [{ id: 'k1', keep: false }]);
  const plain = /** @type {any} */ (await applyApproval({ home: u.home, taskId: u.taskId }));
  assert.deepEqual(plain.files, []);
  assert.equal((await readRecords(u.repo.dir)).decisions.length, 1, 'only the record of the target branch');
});

test('decisions are answered only when everything is understood', async () => {
  const t = await judgedTask(withDecisions((d) => { d.decisions = [proposal()]; }));
  const asked = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash, verdicts: { s2: { verdict: 'question', reason: '왜 그대로인가요?' } } });
  assert.equal(asked.outcome, 'asked');
  assert.equal(asked.decisions, undefined, 'nothing is kept until the work is accepted');
});

test('recall: a record this task retires is no longer served to it; another branch sees the unmerged change as pending', async () => {
  const t = await judgedTask(withDecisions((d) => { d.decisions = [proposal({ replaces: OLD_ID })]; }));
  const judgment = await judge({ home: t.home, taskId: t.taskId, sourceHash: t.sourceHash });
  const id = /** @type {string} */ (judgment.decisions?.[0].recordId);
  await applyApproval({ home: t.home, taskId: t.taskId });
  const own = await recall({ cwd: t.repo.dir, home: t.home, paths: ['src/cart.mjs'] });
  assert.deepEqual(own.records.map((r) => [r.id, r.status]), [[id, 'pending']]);

  t.repo.commitAll('records');
  t.repo.git('checkout', '-q', '-b', 'other', 'origin/main');
  const other = await recall({ cwd: t.repo.dir, home: t.home, paths: ['src/cart.mjs'] });
  assert.deepEqual(other.records.map((r) => [r.id, r.status]), [[OLD_ID, 'active']]);
  assert.deepEqual(other.pendingWarnings.map((w) => [w.id, w.change, w.seenIn, w.by]).sort(), [[OLD_ID, 'retire', 'task', id], [id, 'add', 'task', null]].sort());
});
