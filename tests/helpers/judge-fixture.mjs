// A node project with a prepared handoff, a probe run and a submitted schema 3 draft
// (state awaiting_approval): the discount threshold moves from 10 to 100.

import { writeFile } from 'node:fs/promises';

import { cloneRepo, makeRepo, tempDir } from './git-fixture.mjs';
import { taskPaths } from '../../skills/using-heirloom/lib/paths.mjs';
import { prepareHandoff } from '../../skills/using-heirloom/lib/prepare.mjs';
import { runProbes } from '../../skills/using-heirloom/lib/probe.mjs';
import { submitDraft } from '../../skills/using-heirloom/lib/submit.mjs';
import { judgeTask, judgeView, recordPathCheck } from '../../skills/using-heirloom/dashboard/judge.mjs';
import { draftDigest } from '../../skills/using-heirloom/lib/canonical.mjs';
import { readJson } from '../../skills/using-heirloom/lib/fsx.mjs';

process.env.HEIRLOOM_KEYSTORE = 'file';

export const SPEC = 'docs/specs/cart.md';
export const CART_HEAD = 'export function total({ qty, unit }) {\n  const sum = qty * unit;\n  return qty >= 100 ? sum * 0.9 : sum;\n}\n';
const CART_BASE = 'export function total({ qty, unit }) {\n  const sum = qty * unit;\n  return qty >= 10 ? sum * 0.9 : sum;\n}\n';
const CART_TEST = `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { total } from '../src/cart.mjs';

test('bulk discount for 12', () => {
  assert.equal(total({ qty: 12, unit: 10 }), 108);
});
`;

/** Observed values of the fixture: base and head output of probe p1. */
export const OBSERVED = { base: '108', head: '120' };

/**
 * @param {{ commit?: boolean, config?: object, baseFiles?: Record<string, string>, headFiles?: Record<string, string>, editDraft?: (draft: any) => void, remote?: string, specs?: string[] }} [options]
 *   commit: false leaves the judged change uncommitted; config is written as the project's
 *   .heirloom/config.json; baseFiles are added to the target branch; headFiles are written on
 *   the work branch with the change; editDraft changes the draft before it is submitted; remote
 *   replaces the origin URL before the handoff; specs are the specs handed off (none leaves
 *   결정 기록 with nothing to answer)
 */
export async function judgedTask({ commit = true, config, baseFiles = {}, headFiles = {}, editDraft = () => {}, remote, specs = [SPEC] } = {}) {
  const upstream = await makeRepo({ 'package.json': '{ "type": "module" }\n', 'src/cart.mjs': CART_BASE, 'test/cart.test.mjs': CART_TEST, ...baseFiles });
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  if (remote) repo.git('remote', 'set-url', 'origin', remote);
  await repo.write(SPEC, '# cart\n\n할인 경계를 100개로 바꾼다.\n');
  await repo.write('src/cart.mjs', CART_HEAD);
  for (const [file, text] of Object.entries(headFiles)) await repo.write(file, text);
  if (config) await repo.write('.heirloom/config.json', `${JSON.stringify(config)}\n`);
  if (commit) repo.commitAll('threshold');
  const home = await tempDir('home');
  const prepared = await prepareHandoff({ cwd: repo.dir, home, specs });
  const taskId = prepared.taskId;
  const { probeSetHash } = await handIn({ home, taskId, sourceHash: prepared.source.hash, editDraft });
  return { upstream, repo, home, taskId, sourceHash: prepared.source.hash, probeSetHash };
}

const SHIP_BASE = 'export function fee(total) {\n  return total >= 50000 ? 0 : 3000;\n}\n';
const SHIP_HEAD = 'export function fee(total) {\n  return total >= 30000 ? 0 : 3000;\n}\n';
/** A step on a second changed file, so the change has two hunks to pick the line from. */
export const SHIP_STEP = {
  id: 's3',
  unit: '배송비',
  title: '무료 배송 기준이 3만 원으로 내려감',
  before: '5만 원 이상 무료',
  after: '3만 원 이상 무료',
  body: ['fee()의 무료 기준이 5만 원에서 3만 원으로 바뀌었습니다.'],
  locs: [{ file: 'src/ship.mjs', lines: [2, 2], symbol: 'total' }],
};

/**
 * The fixture with a second changed file and a step on it: two hunks, and two steps (s1 with
 * probe evidence, s3 without) a judgment asks 줄 짚기 for.
 * @param {Parameters<typeof judgedTask>[0]} [options]
 */
export const twoHunkTask = (options = {}) =>
  judgedTask({
    ...options,
    baseFiles: { 'src/ship.mjs': SHIP_BASE, ...options.baseFiles },
    headFiles: { 'src/ship.mjs': SHIP_HEAD, ...options.headFiles },
    editDraft: (d) => {
      d.steps.push(structuredClone(SHIP_STEP));
      d.lanes.modules.push({ name: '배송', role: '배송비 계산', files: ['src/ship.mjs'], delta: [{ before: '5만 원 이상 무료', after: '3만 원 이상 무료' }] });
      options.editDraft?.(d);
    },
  });

/** A new file of 250 lines: one unexplained group longer than the screen shows, one hunk too long to offer for 줄 짚기. */
export const LONG_FILE = { 'src/gen.mjs': Array.from({ length: 250 }, (_, i) => `export const v${i + 1} = ${i + 1};\n`).join('') };

/** Probes file of the fixture. */
export const PROBE_SPEC = {
  probes: [{ id: 'p1', title: '12개 구매 결제액', run: ['node', '-e', "import('./src/cart.mjs').then((m) => console.log(m.total({ qty: 12, unit: 10 })))"] }],
  tests: { command: ['node', '--test', '--test-reporter=tap'], parser: 'node-tap' },
};

/** Explanation steps of the fixture's draft. */
export const STEPS = [
  {
    id: 's1',
    unit: '대량 할인',
    title: '할인 경계가 10개에서 100개로 바뀜',
    before: '10개 이상 사면 10% 할인',
    after: '100개 이상 사면 10% 할인',
    body: ['total()의 비교 기준이 10에서 100으로 바뀌었습니다.', '12개를 사면 이제 할인 없이 정가를 냅니다.'],
    locs: [{ file: 'src/cart.mjs', lines: [3, 3], symbol: 'qty' }],
    evidence: { probe: 'p1', text: '12개 구매 결제액 108 → 120' },
    sources: [{ ref: SPEC, lines: [3, 3], quote: '할인 경계를 100개로 바꾼다.' }],
  },
  { id: 's2', unit: '합계 계산', title: '합계 계산은 그대로', before: '수량 × 단가', after: '수량 × 단가', body: ['수량과 단가를 곱하는 부분은 바뀌지 않았습니다.'], locs: [{ file: 'src/cart.mjs', lines: [1, 2], symbol: 'total' }] },
];

/**
 * The fixture's schema 3 draft.
 * @param {{ taskId: string, sourceHash: string, probeSetHash: string | null }} o
 * @returns {any}
 */
export function fixtureDraft({ taskId, sourceHash, probeSetHash }) {
  return {
    schemaVersion: 3,
    taskId,
    inputSourceHash: sourceHash,
    ...(probeSetHash ? { probeSetHash } : {}),
    summary: '대량 할인 경계를 10개에서 100개로 올림',
    compare: {
      type: 'numberline',
      node: 'total',
      min: 0,
      max: 200,
      unit: '개',
      before: [{ to: 10, label: '정가' }, { to: 200, label: '10% 할인' }],
      after: [{ to: 100, label: '정가' }, { to: 200, label: '10% 할인' }],
      highlight: { label: '12개 구매', before: '108원', after: '120원' },
    },
    flow: [{ id: 'total', label: '결제액 계산', file: 'src/cart.mjs', symbol: 'total', lines: [1, 4], explain: '수량이 경계 이상이면 10% 할인합니다.' }],
    lanes: { modules: [{ name: '장바구니', role: '결제액 계산', files: ['src/cart.mjs'], delta: [{ before: '10개 이상 할인', after: '100개 이상 할인' }] }], notes: ['책임 이동 없음'] },
    steps: structuredClone(STEPS).map((s) => (probeSetHash ? s : (delete s.evidence, s))),
    inferences: [{ text: '다른 통화에서도 같다', reason: '통화별 탐침이 없다' }],
    notes: '',
  };
}

/**
 * Run the fixture's probes for a prepared task, write the fixture's draft and submit it.
 * `probes: false` hands in without probes (and without the evidence that cites them).
 * @param {{ home: string, taskId: string, sourceHash: string, editDraft?: (draft: any) => void, probes?: boolean }} options
 */
export async function handIn({ home, taskId, sourceHash, editDraft = () => {}, probes = true }) {
  const run = probes ? /** @type {any} */ (await runProbes({ home, taskId, spec: PROBE_SPEC })) : null;
  const draft = fixtureDraft({ taskId, sourceHash, probeSetHash: run?.probeSetHash ?? null });
  editDraft(draft);
  await writeFile(taskPaths(home, taskId).draft, JSON.stringify(draft));
  await submitDraft({ home, taskId });
  return { probeSetHash: run?.probeSetHash ?? null };
}

/**
 * 줄 짚기 as a person who knows the code: for every step still asked, pick its first changed line.
 * @param {{ home: string, taskId: string }} options
 */
export async function pickRightLines({ home, taskId }) {
  const view = /** @type {any} */ (await judgeView({ home, taskId }));
  const explanation = /** @type {any} */ (await readJson(taskPaths(home, taskId).explain));
  for (const id of view.pathCheck?.targets ?? []) {
    if (view.steps.find((/** @type {any} */ s) => s.id === id).pathCheck) continue;
    const [anchor] = explanation.steps.find((/** @type {any} */ s) => s.id === id).anchors;
    await recordPathCheck({ home, taskId, request: { stepId: id, file: anchor.file, line: anchor.changed[0] } });
  }
}

/**
 * Judge the fixture's explanation as the dashboard would: 줄 짚기 answered right, every step understood and every
 * unexplained change checked unless `verdicts` says otherwise. Steps whose verdict carries over
 * from an earlier round are not sent. `decisions` answers the draft's proposals (default: keep
 * all), `lifetime` is the spec lifetime sent with the judgment.
 * @param {{ home: string, taskId: string, sourceHash: string, verdicts?: Record<string, { verdict: string, reason?: string, spec?: string }>, decisions?: Record<string, boolean>, retires?: Record<string, boolean>, discussions?: Record<string, boolean>, lifetime?: { action: string, owner?: string } }} options
 */
export async function judge({ home, taskId, sourceHash, verdicts = {}, decisions = {}, retires = {}, discussions = {}, lifetime }) {
  const draft = /** @type {any} */ (await readJson(taskPaths(home, taskId).draft));
  await pickRightLines({ home, taskId });
  const view = /** @type {any} */ (await judgeView({ home, taskId }));
  const draftSha256 = draftDigest(draft);
  const items = [
    ...view.steps.filter((/** @type {any} */ s) => !s.carried).map((/** @type {any} */ s) => ({ id: s.id, ...(verdicts[s.id] ?? { verdict: 'understood' }) })),
    ...view.unexplained.filter((/** @type {any} */ u) => !u.carried).map((/** @type {any} */ u) => ({ id: u.id, ...(verdicts[u.id] ?? { verdict: 'checked' }) })),
  ];
  /** @param {any[] | undefined} list @param {Record<string, boolean>} answers @param {string} field */
  const answer = (list, answers, field) => (list?.length ? { [field === 'keep' ? 'decisions' : field]: list.map((x) => ({ id: x.id, [field === 'keep' ? 'keep' : 'confirmed']: answers[x.id] ?? true })) } : {});
  return judgeTask({
    home,
    taskId,
    keystore: 'file',
    request: {
      draftSha256,
      sourceHash,
      items,
      ...answer(draft.decisions, decisions, 'keep'),
      ...(draft.retires?.length ? { retires: draft.retires.map((/** @type {any} */ r) => ({ id: r.id, confirmed: retires[r.id] ?? true })) } : {}),
      ...(draft.discussions?.length ? { discussions: draft.discussions.map((/** @type {any} */ d) => ({ id: d.id, confirmed: discussions[d.id] ?? true })) } : {}),
      ...(lifetime ? { specAfterMerge: lifetime } : {}),
    },
  });
}
