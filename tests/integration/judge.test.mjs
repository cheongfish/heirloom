// Judgment of a schema 3 draft: the screen gets the explanation with code excerpts cut from the
// real diff, every step and unexplained change is judged, the judgment is signed, a revert
// sends the work back, a question sends the explanation back, and what the person understood
// and did not change is not asked again.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CART_HEAD, LONG_FILE, SHIP_STEP, SPEC, STEPS, handIn, judge, judgedTask, twoHunkTask } from '../helpers/judge-fixture.mjs';
import { recordPathCheck } from '../../skills/using-heirloom/dashboard/judge.mjs';
import { createDashboardServer } from '../../skills/using-heirloom/dashboard/server.mjs';
import { deriveState, readEvents } from '../../skills/using-heirloom/lib/events.mjs';
import { readJson } from '../../skills/using-heirloom/lib/fsx.mjs';
import { approvalFiles, taskPaths } from '../../skills/using-heirloom/lib/paths.mjs';
import { prepareHandoff } from '../../skills/using-heirloom/lib/prepare.mjs';
import { judgmentSchema, validate } from '../../skills/using-heirloom/lib/schema.mjs';
import { buildSessionContext } from '../../skills/using-heirloom/lib/session-context.mjs';
import { verify } from '../../skills/using-heirloom/lib/sign.mjs';
import { waitForApproval } from '../../skills/using-heirloom/lib/wait-approval.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/**
 * @param {number} port
 * @param {{ method?: string, path: string, token?: string, body?: unknown }} o
 * @returns {Promise<{ status: number, body: any, text: string }>}
 */
function request(port, { method = 'GET', path: p, token, body }) {
  return new Promise((resolve, reject) => {
    const headers = { host: `127.0.0.1:${port}`, ...(body === undefined ? {} : { 'content-type': 'application/json', 'x-heirloom-token': token ?? '', origin: `http://127.0.0.1:${port}` }) };
    const req = http.request({ host: '127.0.0.1', port, method, path: p, headers }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: /** @type {number} */ (res.statusCode), body: text ? JSON.parse(text) : null, text }));
    });
    req.on('error', reject);
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

/** @param {import('node:test').TestContext} t @param {string} home */
async function server(t, home) {
  const s = await createDashboardServer({ home, port: 0, version: '0.0.0-test', codeHash: 'test', keystore: 'file' });
  t.after(() => s.close());
  const get = (/** @type {string} */ taskId) => request(s.port, { path: `/api/tasks/${taskId}` });
  const post = (/** @type {string} */ taskId, /** @type {string} */ action, /** @type {unknown} */ body) => request(s.port, { method: 'POST', path: `/api/tasks/${taskId}/${action}`, token: s.token, body });
  return { s, get, post };
}

/** @param {any} task @param {Record<string, any>} [overrides] */
const judgeBody = (task, overrides = {}) => ({
  draftSha256: task.draftSha256,
  sourceHash: task.input.source.hash,
  items: task.judge.steps.filter((/** @type {any} */ s) => !s.carried).map((/** @type {any} */ s) => ({ id: s.id, verdict: 'understood' })),
  specAfterMerge: { action: 'delete' },
  ...overrides,
});

test('the screen gets the explanation with code cut from the diff, the flow and the modules marked where they changed', async (t) => {
  const { home, taskId } = await judgedTask({ editDraft: (d) => d.steps.splice(1, 1) });
  const { get } = await server(t, home);
  const task = (await get(taskId)).body;
  assert.equal(task.state, 'awaiting_approval');
  assert.equal(task.draft.schemaVersion, 3);
  const j = task.judge;
  assert.equal(j.ready, true);
  assert.equal(j.summary, '대량 할인 경계를 10개에서 100개로 올림');
  assert.deepEqual(j.flow.map((/** @type {any} */ n) => [n.id, n.changed]), [['total', true]]);
  assert.deepEqual(
    j.flow[0].code.map((/** @type {any} */ l) => `${l.kind} ${l.text}`),
    ['ctx export function total({ qty, unit }) {', 'ctx   const sum = qty * unit;', 'del   return qty >= 10 ? sum * 0.9 : sum;', 'add   return qty >= 100 ? sum * 0.9 : sum;', 'ctx }'],
  );
  assert.deepEqual(j.lanes.modules.map((/** @type {any} */ m) => m.changed), [true]);
  assert.deepEqual(j.steps.map((/** @type {any} */ s) => [s.id, s.citesSpec, s.carried, s.previous, s.code[0].code.length]), [['s1', true, null, null, 2]]);
  assert.deepEqual(j.unexplained, [], 'every changed line is in a step');
  assert.deepEqual(j.probes.map((/** @type {any} */ p) => [p.id, p.base.stdout, p.head.stdout]), [['p1', '108\n', '120\n']], 'probes cited as evidence');
  assert.deepEqual(j.specs, [SPEC]);
});

test('judgment: verdicts are checked, then signed; all understood approves the task', async (t) => {
  const { repo, home, taskId, probeSetHash } = await judgedTask();
  const { get, post } = await server(t, home);
  const task = (await get(taskId)).body;

  /** @param {Record<string, any>} overrides */
  const refused = async (overrides) => (await post(taskId, 'judge', judgeBody(task, overrides))).body.error.message;
  assert.match(await refused({ items: [{ id: 's1', verdict: 'question' }, { id: 's2', verdict: 'understood' }] }), /s1: 질문 있음에는 물어볼 내용이 필요함/);
  assert.match(await refused({ items: [{ id: 's1', verdict: 'revert', reason: '틀림' }, { id: 's2', verdict: 'understood' }], specAfterMerge: undefined }), /s1: spec을 인용한 단계를 되돌릴 때는 spec 처리/);
  assert.match(await refused({ items: [{ id: 's1', verdict: 'checked' }, { id: 's2', verdict: 'understood' }] }), /s1: 판정은 understood, question, revert 중 하나여야 함/);
  assert.match(await refused({ items: [{ id: 's1', verdict: 'understood' }] }), /s2: 판정이 없음/);
  assert.match(await refused({ items: [...judgeBody(task).items, { id: 's9', verdict: 'understood' }] }), /초안에 없는 항목: s9/);
  assert.match(await refused({ items: [{ id: 's1', verdict: 'question', reason: '왜?' }, { id: 's2', verdict: 'understood' }] }), /spec 수명은 모든 단계를 이해했을 때만 고름/);
  assert.equal((await post(taskId, 'predict', { draftSha256: task.draftSha256, answers: {} })).status, 404, 'predictions are no longer a route');

  const ok = await post(taskId, 'judge', judgeBody(task));
  assert.equal(ok.status, 200, ok.text);
  const judgment = ok.body.judgment;
  assert.deepEqual(validate(judgmentSchema, judgment), []);
  assert.deepEqual(await verify(home, judgment), { ok: true });
  assert.equal(judgment.outcome, 'accepted');
  assert.equal(judgment.target.headSha, repo.git('rev-parse', 'HEAD'));
  assert.equal(judgment.target.probeSetHash, probeSetHash);
  assert.deepEqual(judgment.items.map((/** @type {any} */ i) => [i.id, i.kind, i.title, i.verdict]), STEPS.map((s) => [s.id, 'step', s.title, 'understood']));
  assert.match(judgment.items[0].fingerprint, /^[0-9a-f]{64}$/);
  assert.deepEqual(judgment.specAfterMerge, { action: 'delete', specs: [SPEC] });

  assert.equal(deriveState(await readEvents(taskPaths(home, taskId).events)), 'approved');
  const files = approvalFiles(taskPaths(home, taskId).approvals, judgment.id);
  assert.deepEqual(JSON.parse(await readFile(files.record, 'utf8')), judgment);
  assert.equal(JSON.parse(await readFile(path.join(taskPaths(home, taskId).approvals, `${judgment.id}.explain.json`), 'utf8')).draftSha256, judgment.target.draftSha256);
  assert.equal((await get(taskId)).body.latestApproval.id, judgment.id);
});

test('a revert returns the work: the waiting agent and the next session get the reasons; prepare carries them into the next round', async (t) => {
  const { repo, home, taskId } = await judgedTask();
  const { get, post } = await server(t, home);
  const task = (await get(taskId)).body;
  const items = [{ id: 's1', verdict: 'revert', reason: '12개 구매에도 할인이 붙어야 한다', spec: 'spec-wrong' }, { id: 's2', verdict: 'understood' }];
  const res = await post(taskId, 'judge', judgeBody(task, { items, specAfterMerge: undefined }));
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.judgment.outcome, 'returned');

  const waited = await waitForApproval({ home, taskId, timeoutMs: 1000 });
  assert.deepEqual(waited, {
    taskId,
    state: 'returned',
    approvalId: res.body.judgment.id,
    timedOut: false,
    outcome: 'returned',
    returned: [{ id: 's1', kind: 'step', title: STEPS[0].title, verdict: 'revert', reason: '12개 구매에도 할인이 붙어야 한다', spec: 'spec-wrong', timesReturned: 1 }],
  });
  assert.match(await buildSessionContext({ cwd: repo.dir, home, pluginRoot: ROOT }), new RegExp(`${taskId}: 사람이 판정에서 되돌림\\(${STEPS[0].title} 되돌림\\(spec: spec이 틀림\\): 12개 구매에도 할인이 붙어야 한다\\) → 사용자에게 알리고, 요청하면`));
  assert.equal((await get(taskId)).body.latestApproval.outcome, 'returned');

  const same = /** @type {any} */ (await prepareHandoff({ cwd: repo.dir, home, specs: [SPEC] }));
  assert.equal(same.alreadyPrepared, true, 'nothing changed since the return');
  assert.equal(same.state, 'returned');
  assert.equal(same.previousJudgment.returned[0].reason, '12개 구매에도 할인이 붙어야 한다');

  await repo.write('src/cart.mjs', CART_HEAD.replace('qty >= 100', 'qty >= 10'));
  const next = /** @type {any} */ (await prepareHandoff({ cwd: repo.dir, home, specs: [SPEC] }));
  assert.equal(next.state, 'prepared');
  assert.equal(next.taskId, taskId);
  assert.deepEqual(next.previousJudgment.returned.map((/** @type {any} */ i) => [i.id, i.verdict, i.timesReturned, i.spec.choice]), [['s1', 'revert', 1, 'spec-wrong']]);
});

test('a question sends the explanation back: a new round of the same code asks only what was not understood', async (t) => {
  const { repo, home, taskId, sourceHash } = await judgedTask();
  const { get, post } = await server(t, home);
  const task = (await get(taskId)).body;
  const res = await post(taskId, 'judge', judgeBody(task, { items: [{ id: 's1', verdict: 'question', reason: '50개 구매는 어떻게 되나요?' }, { id: 's2', verdict: 'understood' }], specAfterMerge: undefined }));
  assert.equal(res.status, 200, res.text);
  assert.equal(res.body.judgment.outcome, 'asked');
  assert.equal((await waitForApproval({ home, taskId, timeoutMs: 1000 })).outcome, 'asked');
  assert.match(await buildSessionContext({ cwd: repo.dir, home, pluginRoot: ROOT }), new RegExp(`${taskId}: 사람이 설명에 질문을 남김[^\\n]*→ 사용자에게 알리고, 요청하면`));

  const again = /** @type {any} */ (await prepareHandoff({ cwd: repo.dir, home, specs: [SPEC] }));
  assert.equal(again.alreadyPrepared, false, 'the same code gets a new round to answer in');
  assert.equal(again.state, 'prepared');
  assert.equal(again.source.hash, sourceHash);
  assert.deepEqual(again.previousJudgment.returned.map((/** @type {any} */ i) => [i.id, i.verdict, i.reason, i.timesReturned]), [['s1', 'question', '50개 구매는 어떻게 되나요?', 0]]);

  await handIn({ home, taskId, sourceHash, editDraft: (d) => (d.steps[0].reply = '50개도 100개 미만이라 정가입니다.') });
  const round2 = (await get(taskId)).body;
  const [s1, s2] = round2.judge.steps;
  assert.deepEqual([s1.carried, s1.previous?.reason, s1.reply], [null, '50개 구매는 어떻게 되나요?', '50개도 100개 미만이라 정가입니다.']);
  assert.deepEqual(s2.carried, { verdict: 'understood', judgedIn: res.body.judgment.id }, 'an understood step that did not change is not asked again');

  assert.match((await post(taskId, 'judge', judgeBody(round2, { items: [{ id: 's1', verdict: 'understood' }, { id: 's2', verdict: 'understood' }] }))).body.error.message, /s2: 이전 판정이 유지되는 항목은 다시 판정하지 않음/);
  const ok = await post(taskId, 'judge', judgeBody(round2));
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.body.judgment.outcome, 'accepted');
  assert.equal(ok.body.judgment.basedOn, res.body.judgment.id);
  assert.deepEqual(ok.body.judgment.items.map((/** @type {any} */ i) => [i.id, i.verdict, i.carried ?? false]), [['s1', 'understood', false], ['s2', 'understood', true]]);
});

test('changed lines no step points at must be checked or asked about', async (t) => {
  const { home, taskId } = await judgedTask({ editDraft: (d) => d.steps.splice(0, 1) });
  const { get, post } = await server(t, home);
  const task = (await get(taskId)).body;
  const [u] = task.judge.unexplained;
  assert.deepEqual([u.file, u.lines, u.title, u.code.map((/** @type {any} */ l) => l.kind)], ['src/cart.mjs', [3, 3], 'src/cart.mjs:3', ['del', 'add']]);
  assert.match((await post(taskId, 'judge', judgeBody(task))).body.error.message, new RegExp(`${u.id}: 판정이 없음`));
  assert.match((await post(taskId, 'judge', judgeBody(task, { items: [...judgeBody(task).items, { id: u.id, verdict: 'understood' }] }))).body.error.message, /판정은 checked, ask 중 하나여야 함/);
  const asked = await post(taskId, 'judge', judgeBody(task, { items: [...judgeBody(task).items, { id: u.id, verdict: 'ask' }], specAfterMerge: undefined }));
  assert.equal(asked.status, 200, asked.text);
  assert.equal(asked.body.judgment.outcome, 'asked');
  assert.deepEqual(asked.body.judgment.items.at(-1).loc, { file: 'src/cart.mjs', lines: [3, 3] });
});

test('a long unexplained group: the screen gets its first 200 lines and how many are left out; its id and fingerprint stay those of the whole group', async (t) => {
  const { home, taskId } = await judgedTask({ headFiles: LONG_FILE });
  const { get, post } = await server(t, home);
  const task = (await get(taskId)).body;
  const [u] = task.judge.unexplained;
  assert.deepEqual([u.file, u.lines, u.code.length, u.omitted], ['src/gen.mjs', [1, 250], 200, 50]);
  assert.deepEqual(u.code.at(-1), { kind: 'add', text: 'export const v200 = 200;', n: 200 });
  // What the code before the cap computed for this group, so a verdict signed then still matches.
  const stored = /** @type {any} */ (await readJson(taskPaths(home, taskId).explain)).unexplained[0];
  assert.deepEqual([stored.id, stored.fingerprint], ['u-44f991eb29', '2deaaf74b4d01c3a252cd8555665f9d77e95cddad99a26751da12210dd8332af']);
  const ok = await post(taskId, 'judge', judgeBody(task, { items: [...judgeBody(task).items, { id: u.id, verdict: 'checked' }] }));
  assert.equal(ok.status, 200, ok.text);
  assert.deepEqual(ok.body.judgment.items.at(-1).fingerprint, stored.fingerprint);
});

test('the same step reverted a second time: the screen and the agent are told to agree on the design first', async (t) => {
  const { repo, home, taskId } = await judgedTask();
  const { get, post } = await server(t, home);
  /** @param {string} reason */
  const revertS1 = async (reason) => {
    const task = (await get(taskId)).body;
    const items = judgeBody(task).items.map((/** @type {any} */ i) => (i.id === 's1' ? { id: 's1', verdict: 'revert', reason, spec: 'snapshot' } : i));
    const res = await post(taskId, 'judge', judgeBody(task, { items, specAfterMerge: undefined }));
    assert.equal(res.status, 200, res.text);
    return task;
  };

  const first = await revertS1('12개 구매에도 할인이 붙어야 한다');
  assert.deepEqual(first.judge.steps.map((/** @type {any} */ s) => s.returns.length), [0, 0]);
  assert.equal(first.judge.redesignAfter, 2);
  assert.deepEqual((await get(taskId)).body.repeatedReturns, [], 'one return is not repeated');

  await repo.write('src/cart.mjs', CART_HEAD.replace('qty >= 100', 'qty >= 50'));
  const round2 = /** @type {any} */ (await prepareHandoff({ cwd: repo.dir, home, specs: [SPEC] }));
  await handIn({ home, taskId, sourceHash: round2.source.hash, editDraft: (d) => (d.steps[0].evidence.text = '12개 구매 결제액 108 → 120') });
  const second = await revertS1('여전히 12개에 할인이 없다');
  assert.deepEqual(second.judge.steps.map((/** @type {any} */ s) => Boolean(s.carried)), [false, true], 's2 points at lines the fix did not touch');
  const s1 = second.judge.steps.find((/** @type {any} */ s) => s.id === 's1');
  assert.deepEqual(s1.returns.map((/** @type {any} */ r) => [r.verdict, r.reason]), [['revert', '12개 구매에도 할인이 붙어야 한다']], 'the screen shows the earlier return before the second');
  assert.deepEqual(s1.previous, { verdict: 'revert', reason: '12개 구매에도 할인이 붙어야 한다', judgedIn: s1.previous.judgedIn });

  const detail = (await get(taskId)).body;
  assert.deepEqual(detail.repeatedReturns.map((/** @type {any} */ r) => [r.id, r.returns.map((/** @type {any} */ x) => x.reason)]), [['s1', ['12개 구매에도 할인이 붙어야 한다', '여전히 12개에 할인이 없다']]]);
  const waited = await waitForApproval({ home, taskId, timeoutMs: 1000 });
  assert.deepEqual(waited.returned?.map((r) => [r.id, r.timesReturned]), [['s1', 2]]);
  const again = /** @type {any} */ (await prepareHandoff({ cwd: repo.dir, home, specs: [SPEC] }));
  assert.equal(again.previousJudgment.returned[0].timesReturned, 2);
  assert.equal(deriveState(await readEvents(taskPaths(home, taskId).events)), 'returned', 'nothing is done beyond sending the work back');
});

/** Fields of a step that give away where its behavior is decided. */
const HIDDEN = ['locs', 'code', 'body', 'evidence'];

test('줄 짚기: a target step comes without its code, body and evidence until the line is picked', async (t) => {
  const { home, taskId } = await twoHunkTask();
  const { get, post } = await server(t, home);
  const res = await get(taskId);
  const j = res.body.judge;
  assert.equal(j.pathCheck.mode, 'record', 'record is the default');
  assert.deepEqual(j.pathCheck.targets, ['s1', 's3'], 'the probe-backed step first, then the other one with a changed line');
  assert.deepEqual(j.pathCheck.pool.map((/** @type {any} */ p) => [p.file, p.lines.map((/** @type {any} */ l) => l.n)]), [['src/cart.mjs', [1, 2, 3, 4]], ['src/ship.mjs', [1, 2, 3]]]);
  assert.deepEqual(j.pathCheck.pool[0].lines[2], { n: 3, text: '  return qty >= 100 ? sum * 0.9 : sum;' }, 'head text, no diff marks');
  for (const id of ['s1', 's3']) {
    const s = j.steps.find((/** @type {any} */ x) => x.id === id);
    assert.deepEqual(HIDDEN.filter((k) => k in s), [], `${id}: hidden`);
    assert.equal(s.pathCheck, null);
    assert.ok(s.title && s.before && s.after, `${id}: the claim stays`);
    assert.deepEqual(HIDDEN.filter((k) => k in res.body.draft.steps.find((/** @type {any} */ x) => x.id === id)), [], `${id}: hidden in the draft too`);
  }
  assert.ok(j.steps[1].locs && !('pathCheck' in j.steps[1]), 's2 changes no line and is shown whole');
  assert.doesNotMatch(res.text, /비교 기준이 10에서 100으로|무료 기준이 5만 원에서|12개 구매 결제액 108/, 'no hidden text anywhere in the response');

  /** @param {any} body */
  const pick = (body) => post(taskId, 'path-check', { stepId: 's1', file: 'src/cart.mjs', line: 3, ...body });
  assert.equal((await pick({ stepId: 's2' })).status, 400, 'not a target');
  assert.equal((await pick({ line: 9 })).status, 400, 'not a line offered');
  assert.equal((await pick({ file: 'src/other.mjs' })).status, 400, 'not a file offered');
  const hit = await pick({});
  assert.equal(hit.status, 200, hit.text);
  assert.deepEqual(hit.body.check, { file: 'src/cart.mjs', line: 3, hit: true });
  assert.deepEqual(hit.body.step.locs, STEPS[0].locs, 'the hidden fields come with the result');
  assert.deepEqual(hit.body.step.body, STEPS[0].body);
  assert.deepEqual(hit.body.step.evidence, STEPS[0].evidence);
  assert.equal(hit.body.step.code[0].code.length, 2);
  assert.deepEqual(hit.body.step.answer, [{ file: 'src/cart.mjs', lines: [3, 3] }]);
  const again = await pick({ line: 1 });
  assert.equal(again.status, 409, 'a step is picked once');
  assert.equal(again.body.error.code, 'E_CONFLICT');

  const miss = await post(taskId, 'path-check', { stepId: 's3', file: null, line: null });
  assert.deepEqual(miss.body.check, { file: null, line: null, hit: false }, '모르겠음 is a miss');
  const stored = JSON.parse(await readFile(path.join(taskPaths(home, taskId).dir, 'path-checks.json'), 'utf8'));
  assert.deepEqual(stored, { draftSha256: res.body.draftSha256, checks: { s1: { file: 'src/cart.mjs', line: 3, hit: true }, s3: { file: null, line: null, hit: false } } });

  const after = (await get(taskId)).body.judge;
  assert.deepEqual(after.pathCheck.targets, ['s1', 's3'], 'a reload asks the same steps');
  assert.deepEqual(after.steps.find((/** @type {any} */ x) => x.id === 's3').locs, SHIP_STEP.locs, 'shown whole once picked');
  assert.deepEqual(after.steps.find((/** @type {any} */ x) => x.id === 's3').pathCheck, { file: null, line: null, hit: false });
});

test('줄 짚기: the judgment is saved only after every target is picked, and signs each pick', async (t) => {
  const { home, taskId } = await twoHunkTask();
  const { get, post } = await server(t, home);
  const task = (await get(taskId)).body;
  const early = await post(taskId, 'judge', judgeBody(task));
  assert.equal(early.status, 400);
  assert.match(early.body.error.message, /s1, s3: 줄 짚기/);
  await post(taskId, 'path-check', { stepId: 's1', file: 'src/cart.mjs', line: 1 });
  await post(taskId, 'path-check', { stepId: 's3', file: 'src/ship.mjs', line: 2 });
  const ok = await post(taskId, 'judge', judgeBody(task));
  assert.equal(ok.status, 200, ok.text);
  const judgment = ok.body.judgment;
  assert.deepEqual(validate(judgmentSchema, judgment), []);
  assert.deepEqual(await verify(home, judgment), { ok: true });
  assert.deepEqual(
    judgment.items.map((/** @type {any} */ i) => [i.id, i.verdict, i.pathCheck]),
    [['s1', 'understood', { file: 'src/cart.mjs', line: 1, hit: false }], ['s2', 'understood', undefined], ['s3', 'understood', { file: 'src/ship.mjs', line: 2, hit: true }]],
    'record mode signs a miss as understood',
  );
  const tampered = structuredClone(judgment);
  tampered.items[0].pathCheck.hit = true;
  assert.equal((await verify(home, tampered)).ok, false, 'the pick is inside the signature');
});

test('줄 짚기: require refuses 이해함 on a missed step; a question or a revert still goes', async (t) => {
  const { home, taskId } = await twoHunkTask({ config: { schemaVersion: 1, judge: { pathCheck: 'require' } } });
  const { get, post } = await server(t, home);
  const task = (await get(taskId)).body;
  assert.equal(task.judge.pathCheck.mode, 'require');
  await post(taskId, 'path-check', { stepId: 's1', file: 'src/cart.mjs', line: 3 });
  await post(taskId, 'path-check', { stepId: 's3', file: null, line: null });
  const refused = await post(taskId, 'judge', judgeBody(task));
  assert.equal(refused.status, 400);
  assert.match(refused.body.error.message, /s3: 줄 짚기가 틀린 단계는 이해함을 고를 수 없음/);
  const asked = await post(taskId, 'judge', judgeBody(task, { items: [{ id: 's1', verdict: 'understood' }, { id: 's2', verdict: 'understood' }, { id: 's3', verdict: 'question', reason: '어디서 정하나요?' }], specAfterMerge: undefined }));
  assert.equal(asked.status, 200, asked.text);
  assert.equal(asked.body.judgment.outcome, 'asked');
});

test('줄 짚기: a step only on a hunk too long to offer is not asked, so require cannot hold the judgment', async (t) => {
  const { home, taskId, sourceHash } = await twoHunkTask({
    config: { schemaVersion: 1, judge: { pathCheck: 'require' } },
    headFiles: LONG_FILE,
    editDraft: (d) => d.steps.push({ ...structuredClone(STEPS[0]), id: 's4', unit: '생성 코드', title: '상수 250개 추가', sources: undefined, locs: [{ file: 'src/gen.mjs', lines: [1, 250] }] }),
  });
  const { get } = await server(t, home);
  const j = (await get(taskId)).body.judge;
  assert.deepEqual(j.pathCheck.targets, ['s1', 's3']);
  assert.deepEqual(j.pathCheck.pool.map((/** @type {any} */ p) => p.file), ['src/cart.mjs', 'src/ship.mjs']);
  const s4 = j.steps.find((/** @type {any} */ s) => s.id === 's4');
  assert.ok(s4.locs && !('pathCheck' in s4), 's4 is shown whole');
  const res = await judge({ home, taskId, sourceHash, lifetime: { action: 'delete' } });
  assert.equal(res.outcome, 'accepted');
});

test('줄 짚기: off asks nothing and shows every step whole', async (t) => {
  const { home, taskId } = await twoHunkTask({ config: { schemaVersion: 1, judge: { pathCheck: 'off' } } });
  const { get, post } = await server(t, home);
  const task = (await get(taskId)).body;
  assert.equal(task.judge.pathCheck, null);
  assert.ok(task.judge.steps.every((/** @type {any} */ s) => s.locs && s.body && !('pathCheck' in s)));
  assert.equal((await post(taskId, 'path-check', { stepId: 's1', file: 'src/cart.mjs', line: 3 })).status, 400);
  const ok = await post(taskId, 'judge', judgeBody(task));
  assert.equal(ok.status, 200, ok.text);
  assert.ok(ok.body.judgment.items.every((/** @type {any} */ i) => !('pathCheck' in i)));
});

test('줄 짚기: one hunk to choose from asks nothing', async (t) => {
  const { home, taskId } = await judgedTask();
  const { get } = await server(t, home);
  assert.equal((await get(taskId)).body.judge.pathCheck, null);
});

test('줄 짚기: prepare names the steps whose line was missed, so the agent can make their location clearer', async () => {
  const { repo, home, taskId, sourceHash } = await twoHunkTask();
  await recordPathCheck({ home, taskId, request: { stepId: 's3', file: 'src/ship.mjs', line: 1 } });
  const returned = await judge({ home, taskId, sourceHash, verdicts: { s1: { verdict: 'question', reason: '100개는 어디서 정하나요?' } } });
  assert.equal(returned.outcome, 'asked');
  const next = /** @type {any} */ (await prepareHandoff({ cwd: repo.dir, home, specs: [SPEC] }));
  assert.deepEqual(next.previousJudgment.pathMiss, ['s3'], 'the right pick of s1 is not named');
  assert.deepEqual(next.previousJudgment.returned.map((/** @type {any} */ i) => i.id), ['s1'], 'a miss understood is not sent back');
});
