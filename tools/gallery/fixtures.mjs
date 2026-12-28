// Writes a throwaway HEIRLOOM_HOME whose tasks cover every variant of the judge screen, for
// tools/gallery/capture.mjs. Tasks go through the real prepare, probe, submit, judge and apply
// code, so the dashboard reads them as it reads any task.
//
//   node tools/gallery/fixtures.mjs <dir>
//
// <dir> must be outside this repository. It gets home/ (HEIRLOOM_HOME), repos/ (the git
// repositories the tasks were handed off from) and manifest.json (what each task covers).
// Running again replaces a directory this script wrote before; any other non-empty directory
// is refused.

import { execFileSync } from 'node:child_process';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CART_HEAD, PROBE_SPEC, SHIP_STEP, SPEC, handIn, judge } from '../../tests/helpers/judge-fixture.mjs';
import { applyApproval } from '../../skills/using-heirloom/lib/apply.mjs';
import { prepareHandoff } from '../../skills/using-heirloom/lib/prepare.mjs';
import { recordMerged } from '../../skills/using-heirloom/lib/pr-expiry.mjs';
import { runPermittedProbes } from '../../skills/using-heirloom/lib/probe-permit.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MARKER = 'manifest.json';

const CART_BASE = 'export function total({ qty, unit }) {\n  const sum = qty * unit;\n  return qty >= 10 ? sum * 0.9 : sum;\n}\n';
const CART_TEST = "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { total } from '../src/cart.mjs';\n\ntest('bulk discount for 12', () => {\n  assert.equal(total({ qty: 12, unit: 10 }), 108);\n});\n";
const SMALL_TEST = "import { test } from 'node:test';\ntest('small orders pay full price', () => {});\n";
const SHIP_BASE = 'export function fee(total) {\n  return total >= 50000 ? 0 : 3000;\n}\n';
const SHIP_HEAD = 'export function fee(total) {\n  return total >= 30000 ? 0 : 3000;\n}\n';
const REPORT_BASE = "export function line(order) {\n  return `${order.id} ${order.total}`;\n}\n";
const REPORT_HEAD =
  "export function line(order) {\n" +
  "  return `${order.id}\\t${order.customer.name}\\t${order.customer.email}\\t${order.items.map((i) => `${i.sku}x${i.qty}@${i.unit}`).join(',')}\\t${order.total}\\t${order.discount ?? 0}\\t${order.shipping.method}:${order.shipping.fee}\\t${new Date(order.paidAt).toISOString()}`;\n" +
  "}\n";
/** Forty-eight noise rules; the change turns every fourth one on, so a step over them is taller than the window. */
const RULES_BASE = Array.from({ length: 48 }, (_, i) => `export const N${i + 1} = { drop: false };\n`).join('');
const RULES_HEAD = Array.from({ length: 48 }, (_, i) => `export const N${i + 1} = { drop: ${i % 4 === 3} };\n`).join('');
const NOTIFY = "export function notify(order) {\n  return { to: order.customer.email, subject: `주문 ${order.id}` };\n}\n";

/** Files every task's repository starts with: the judge fixture's cart, its spec and test. */
const BASE_FILES = { 'package.json': '{ "type": "module" }\n', 'src/cart.mjs': CART_BASE, 'test/cart.test.mjs': CART_TEST };

const LONG_SUMMARY =
  '정제 규칙이 모르는 노이즈 N11–N13(대여소 ID ST123 형식 오류, 반납 시각 역전, 좌표 누락)을 배치 단계에서 걸러 내고, 걸러 낸 건수를 일별 리포트와 알림 메일에 함께 싣도록 정제 파이프라인 전체를 고침';

/** A table view with long situation labels, as in the case that broke the layout. */
const TABLE = {
  type: 'table',
  node: 'total',
  rows: [
    { situation: 'N12(대여소 ID ST123)가 1,545건 섞인 06-15 배치', before: 'quality_check 통과, 그대로 적재', after: 'N12로 분류해 격리 테이블로 이동', node: 'total' },
    { situation: '반납 시각이 대여 시각보다 앞선 기록이 하루 300건 넘게 들어온 주말 배치', before: '음수 이용 시간으로 적재', after: 'N13으로 분류, 이용 시간 계산에서 제외', node: 'total' },
    { situation: '12개 구매', before: '108원', after: '120원', node: 'total' },
    { situation: '좌표가 비어 있는 기록', before: '(0, 0)으로 채워 적재', after: 'N11로 분류해 격리', node: 'total' },
  ],
};

/** One view per compare kind besides the fixture's own number line. @type {Record<string, any>} */
const COMPARES = {
  matrix: {
    type: 'matrix',
    node: 'total',
    cols: ['조회', '수정', '삭제'],
    rows: [
      { label: '관리자', cells: [[true, true], [true, true], [true, false]], node: 'total' },
      { label: '일반 회원', cells: [[true, true], [false, '본인 것만'], [false, false]], node: 'total' },
      { label: '손님', cells: [[true, false], [false, false], [false, false]], node: 'total' },
    ],
  },
  states: {
    type: 'states',
    node: 'total',
    states: [
      { id: 'cart', label: '장바구니' },
      { id: 'discount', label: '할인 적용' },
      { id: 'pay', label: '결제' },
      { id: 'done', label: '완료', end: true },
    ],
    transitions: [
      { from: 'cart', to: 'discount', change: 'removed' },
      { from: 'cart', to: 'pay', change: 'added' },
      { from: 'discount', to: 'pay', change: 'same' },
      { from: 'pay', to: 'done', change: 'same' },
    ],
  },
  cases: {
    type: 'cases',
    node: 'total',
    cases: [
      { title: '12개 구매', before: '108원 (10% 할인)', after: '120원 (정가)', node: 'total' },
      { title: '100개 구매', before: '900원', after: '900원', node: 'total' },
      { title: '5개 구매', before: '50원', after: '50원', node: 'total' },
    ],
  },
  record: {
    type: 'record',
    node: 'total',
    fields: [
      { name: 'discountFrom', before: '10', after: '100', node: 'total' },
      { name: 'rate', before: '0.9', after: '0.9', node: 'total' },
      { name: 'note', before: null, after: '대량 구매 전용', node: 'total' },
      { name: 'legacyFlag', before: 'true', after: null, node: 'total' },
    ],
  },
  ranking: { type: 'ranking', node: 'total', before: ['할인 경계', '수량', '단가'], after: ['수량', '할인 경계', '단가', '쿠폰'] },
  timeline: { type: 'timeline', node: 'total', before: ['수량 확인', '10개 이상이면 할인', '합계'], after: ['수량 확인', '합계', '100개 이상이면 할인', '영수증'] },
  text: { type: 'text', node: 'total', before: '10개 이상 사면 10% 할인합니다.', after: '100개 이상 사면 10% 할인합니다. 그 아래는 정가입니다.' },
  table: TABLE,
};

/** @param {string[]} labels in order; ids are s0, s1, … and the last one is an end */
const stateList = (labels) => labels.map((label, i) => ({ id: `s${i}`, label, ...(i === labels.length - 1 ? { end: true } : {}) }));
/** @param {[number, number, 'same' | 'added' | 'removed'][]} edges */
const transitionList = (edges) => edges.map(([from, to, change]) => ({ from: `s${from}`, to: `s${to}`, change }));

/**
 * Harder cases of the views that are drawn rather than laid out as text.
 * @type {Record<string, { summary: string, covers: string[], tallCompare?: boolean, compare: any }>}
 */
const VARIANTS = {
  'states-branch': {
    summary: '주문 검토를 자동 승인으로 바꾸고, 반려된 주문을 다시 쓸 수 있게 함',
    covers: ['state diagram with skipping, returning and self transitions', 'a state nothing leads to any more'],
    compare: {
      type: 'states',
      node: 'total',
      states: stateList(['초안', '검토', '승인', '배송 중', '완료']),
      transitions: transitionList([[0, 1, 'removed'], [0, 2, 'added'], [1, 2, 'same'], [1, 3, 'same'], [2, 3, 'same'], [2, 2, 'same'], [2, 0, 'added'], [3, 4, 'same'], [3, 0, 'same'], [0, 4, 'same'], [4, 2, 'removed']]),
    },
  },
  'states-many': {
    summary: '환불 절차에 자동 심사를 넣고, 소액 환불은 심사를 건너뜀',
    covers: ['state diagram with ten states, taller than the window', 'code pinned while the diagram scrolls'],
    tallCompare: true,
    compare: {
      type: 'states',
      node: 'total',
      states: stateList(['환불 요청', '접수', '자동 심사', '담당자 확인', '고객에게 추가 자료 요청', '자료 확인', '환불 승인', '카드사 취소 요청', '입금 확인', '환불 완료']),
      transitions: transitionList([[0, 1, 'same'], [1, 2, 'added'], [1, 3, 'removed'], [1, 6, 'added'], [2, 3, 'added'], [2, 6, 'added'], [3, 4, 'same'], [3, 6, 'same'], [4, 5, 'same'], [5, 3, 'same'], [5, 6, 'same'], [6, 7, 'same'], [7, 8, 'same'], [8, 7, 'same'], [8, 9, 'same']]),
    },
  },
  'numberline-back': {
    summary: '무료 배송 기준을 5만 원에서 3만 원으로 내림',
    covers: ['number line whose boundary moves back', 'a mark on the line'],
    compare: {
      type: 'numberline',
      node: 'total',
      min: 0,
      max: 100000,
      unit: '원',
      before: [{ to: 50000, label: '배송비 3,000원' }, { to: 100000, label: '무료 배송' }],
      after: [{ to: 30000, label: '배송비 3,000원' }, { to: 100000, label: '무료 배송' }],
      marks: [{ at: 72000, label: '평균 주문' }],
      highlight: { label: '4만 원 주문', before: '배송비 3,000원', after: '무료 배송' },
    },
  },
  'numberline-tiers': {
    summary: '회원 등급을 세 단계에서 네 단계로 나눔',
    covers: ['number line with four ranges and several moved boundaries', 'a range too narrow for its name (legend)'],
    compare: {
      type: 'numberline',
      node: 'total',
      min: 0,
      max: 1000,
      unit: '점',
      before: [{ to: 200, label: '일반' }, { to: 700, label: '우수' }, { to: 1000, label: 'VIP' }],
      after: [{ to: 80, label: '신규' }, { to: 300, label: '일반' }, { to: 700, label: '우수' }, { to: 1000, label: 'VIP' }],
    },
  },
};

const DECISION = {
  id: 'bulk',
  choice: '100개 이상만 할인',
  question: '할인은 몇 개부터인가?',
  scope: ['src/cart.mjs'],
  anchors: [{ file: 'src/cart.mjs', symbol: 'total' }, { file: 'test/small.test.mjs', test: 'small orders pay full price', plain: '적은 수량은 정가' }],
};

/** @param {string} cwd @param {...string} args */
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

/** @param {string} dir @param {Record<string, string>} files */
async function writeFiles(dir, files) {
  for (const [rel, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(dir, rel)), { recursive: true });
    await writeFile(path.join(dir, rel), text);
  }
}

/**
 * An upstream repository on `main` and a clone on branch `feat` holding the change, committed.
 * @param {string} repos
 * @param {string} name
 * @param {{ baseFiles?: Record<string, string>, headFiles?: Record<string, string>, config?: object }} o
 */
async function makeRepo(repos, name, { baseFiles = {}, headFiles = {}, config }) {
  const upstream = path.join(repos, `${name}.upstream`);
  await mkdir(upstream, { recursive: true });
  git(upstream, 'init', '-q', '-b', 'main');
  await writeFiles(upstream, { ...BASE_FILES, ...baseFiles });
  git(upstream, 'add', '-A');
  git(upstream, 'commit', '-q', '-m', 'initial');
  const dir = path.join(repos, name);
  execFileSync('git', ['clone', '-q', upstream, dir]);
  git(dir, 'checkout', '-q', '-b', 'feat');
  await writeFiles(dir, {
    [SPEC]: '# cart\n\n할인 경계를 100개로 바꾼다.\n',
    'src/cart.mjs': CART_HEAD,
    ...headFiles,
    ...(config ? { '.heirloom/config.json': `${JSON.stringify(config)}\n` } : {}),
  });
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'change');
  return dir;
}

/**
 * Prepare a handoff in `cwd`, run the fixture's probes and submit the fixture's draft as
 * `editDraft` changes it. The task waits for judgment.
 * @param {string} home
 * @param {string} cwd
 * @param {(draft: any) => void} [editDraft]
 * @param {string[]} [specs] the specs handed off
 */
async function submitted(home, cwd, editDraft = () => {}, specs = [SPEC]) {
  const prepared = await prepareHandoff({ cwd, home, specs });
  await handIn({ home, taskId: prepared.taskId, sourceHash: prepared.source.hash, editDraft });
  return { taskId: prepared.taskId, sourceHash: prepared.source.hash };
}

/** @param {string} dir */
async function claimDir(dir) {
  const rel = path.relative(REPO_ROOT, dir);
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) throw new Error(`${dir} is inside the repository; give a directory outside it`);
  const entries = await readdir(dir).catch(() => /** @type {string[]} */ ([]));
  if (entries.length && !entries.includes(MARKER)) throw new Error(`${dir} is not empty and was not written by this script`);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  // Claimed before anything else is written, so a run that fails halfway can be run again.
  await writeFile(path.join(dir, MARKER), '{}\n');
}

/**
 * @typedef {object} FixtureTask
 * @property {string} key short name used in shot ids
 * @property {string} taskId
 * @property {'judge' | 'permit' | 'finished'} screen which screen the task opens on
 * @property {string[]} covers what the gallery should show with it
 * @property {boolean} [everyStep] capture every step and unexplained change, not only the first
 * @property {boolean} [tallCompare] its compare view is taller than the window: also capture it scrolled to the end
 * @property {boolean} [tall] its first step is taller than the window: also capture it scrolled halfway
 */

/** @param {string} root */
export async function writeFixtures(root) {
  await claimDir(root);
  const home = path.join(root, 'home');
  const repos = path.join(root, 'repos');
  await mkdir(home, { recursive: true });
  await writeFile(path.join(home, 'config.json'), JSON.stringify({ schemaVersion: 1, dashboard: { openBrowser: false } }));
  /** @type {FixtureTask[]} */
  const tasks = [];

  // The judge fixture as is: a number line view, one hunk (no 줄 짚기), plus a decision record.
  {
    const dir = await makeRepo(repos, 'numberline', { baseFiles: { 'test/small.test.mjs': SMALL_TEST } });
    const t = await submitted(home, dir, (d) => {
      d.decisions = [DECISION];
      d.summary = `${d.summary} (numberline)`;
    });
    tasks.push({ key: 'numberline', taskId: t.taskId, screen: 'judge', covers: ['compare: numberline', 'decision record'] });
  }

  for (const [kind, compare] of Object.entries(COMPARES)) {
    const dir = await makeRepo(repos, kind, {});
    const t = await submitted(home, dir, (d) => {
      d.compare = structuredClone(compare);
      d.summary = `${d.summary} (${kind})`;
    });
    const covers = [`compare: ${kind}`, 'no decision records'];
    if (kind === 'table') covers.push('table with long situation labels');
    tasks.push({ key: kind, taskId: t.taskId, screen: 'judge', covers });
  }

  for (const [key, { summary, covers, compare, tallCompare }] of Object.entries(VARIANTS)) {
    const dir = await makeRepo(repos, key, {});
    const t = await submitted(home, dir, (d) => {
      d.compare = structuredClone(compare);
      d.summary = `${summary} (${key})`;
    });
    tasks.push({ key, taskId: t.taskId, screen: 'judge', covers: [`compare: ${compare.type}`, ...covers], ...(tallCompare ? { tallCompare } : {}) });
  }

  // Two changed files, so the first step asks 줄 짚기 before it opens.
  {
    const dir = await makeRepo(repos, 'pathcheck', { baseFiles: { 'src/ship.mjs': SHIP_BASE }, headFiles: { 'src/ship.mjs': SHIP_HEAD } });
    const t = await submitted(home, dir, (d) => {
      d.steps.push(structuredClone(SHIP_STEP));
      d.lanes.modules.push({ name: '배송', role: '배송비 계산', files: ['src/ship.mjs'], delta: [{ before: '5만 원 이상 무료', after: '3만 원 이상 무료' }] });
      d.summary = '대량 할인 경계를 100개로, 무료 배송 기준을 3만 원으로 내림';
    });
    tasks.push({ key: 'pathcheck', taskId: t.taskId, screen: 'judge', covers: ['줄 짚기 (line pick)'], everyStep: true });
  }

  // Everything long at once: the title, a module strip wider than the panel, code lines wider
  // than their box, and a changed line no step explains. 줄 짚기 is off so the code shows.
  {
    const dir = await makeRepo(repos, 'stress', {
      baseFiles: { 'src/ship.mjs': SHIP_BASE, 'src/report.mjs': REPORT_BASE, 'src/notify.mjs': NOTIFY },
      headFiles: { 'src/ship.mjs': SHIP_HEAD, 'src/report.mjs': REPORT_HEAD, 'src/notify.mjs': NOTIFY.replace('주문 ${order.id}', '주문 ${order.id} 결제 완료 (정제 제외 ${order.excluded ?? 0}건)') },
      config: { schemaVersion: 1, judge: { pathCheck: 'off' } },
    });
    const t = await submitted(home, dir, (d) => {
      d.summary = LONG_SUMMARY;
      d.flow.push(
        { id: 'fee', label: '배송비 계산', file: 'src/ship.mjs', symbol: 'fee', lines: [1, 3], explain: '합계가 기준 이상이면 배송비가 없습니다.' },
        { id: 'line', label: '리포트 한 줄 만들기', file: 'src/report.mjs', symbol: 'line', lines: [1, 3], explain: '주문 하나를 탭으로 나눈 한 줄로 만듭니다.' },
      );
      d.lanes.modules = [
        { name: '장바구니', role: '결제액 계산과 대량 구매 할인 적용, 쿠폰 중복 적용 방지', files: ['src/cart.mjs'], delta: [{ before: '10개 이상 할인', after: '100개 이상 할인' }] },
        { name: '배송', role: '배송비 계산, 무료 배송 기준 판단, 도서 산간 추가 요금', files: ['src/ship.mjs'], delta: [{ before: '5만 원 이상 무료', after: '3만 원 이상 무료' }] },
        { name: '일별 리포트', role: '주문을 탭으로 나눈 줄로 만들어 정산팀에 넘기는 배치 리포트', files: ['src/report.mjs'], delta: [{ subject: '열', before: '주문 ID와 합계 두 열', after: '고객, 품목, 할인, 배송, 결제 시각까지 아홉 열' }] },
        { name: '알림', role: '결제 완료 메일 제목과 받는 사람 정하기', files: ['src/notify.mjs'] },
      ];
      d.steps.push(structuredClone(SHIP_STEP), {
        id: 's4',
        unit: '일별 리포트',
        title: '리포트 한 줄에 고객과 품목, 할인, 배송, 결제 시각이 함께 실림',
        before: '주문 ID와 합계만 실림',
        after: '아홉 열이 탭으로 나뉘어 실림',
        body: ['line()이 주문 하나를 아홉 열의 탭 구분 줄로 만듭니다.'],
        locs: [{ file: 'src/report.mjs', lines: [2, 2], symbol: 'order' }],
      });
    });
    tasks.push({ key: 'stress', taskId: t.taskId, screen: 'judge', covers: ['very long summary title', 'module lane strip wider than the panel', 'code hunks with long lines', 'unexplained change (설명 안 된 줄)'], everyStep: true });
  }

  // A step taller than the window (its code in four boxes), and no spec or decision records, so
  // 결정 기록 has nothing to answer. 줄 짚기 is off so the code shows.
  {
    const dir = await makeRepo(repos, 'tall', {
      baseFiles: { 'src/rules.mjs': RULES_BASE },
      headFiles: { 'src/rules.mjs': RULES_HEAD },
      config: { schemaVersion: 1, judge: { pathCheck: 'off' } },
    });
    const t = await submitted(
      home,
      dir,
      (d) => {
        d.summary = '노이즈 규칙 N4, N8 … N48을 켜서 정제 단계에서 걸러 냄';
        d.steps.unshift({
          id: 's4',
          unit: '노이즈 규칙',
          title: '네 번째 규칙마다 걸러 내기가 켜짐',
          before: '모든 규칙이 꺼져 있음',
          after: 'N4, N8 … N48이 켜짐',
          body: ['규칙 48개 가운데 12개의 drop이 true로 바뀌었습니다.'],
          locs: [1, 13, 25, 37].map((from) => ({ file: 'src/rules.mjs', lines: [from, from + 11], symbol: 'drop' })),
        });
        for (const step of d.steps) delete step.sources;
      },
      [],
    );
    tasks.push({ key: 'tall', taskId: t.taskId, screen: 'judge', covers: ['step taller than the window (judgment bar pinned)', 'nothing to record (결정 기록 dimmed)'], tall: true });
  }

  // Probe commands waiting for the person's allowance: nothing has run, there is no draft yet.
  {
    const dir = await makeRepo(repos, 'permit', {});
    const prepared = await prepareHandoff({ cwd: dir, home, specs: [SPEC] });
    const out = /** @type {any} */ (
      await runPermittedProbes({ home, taskId: prepared.taskId, spec: PROBE_SPEC, timeoutMs: 0, ensure: async () => ({ status: 'reused', url: 'http://127.0.0.1:1/' }), open: async () => ({ opened: false }) })
    );
    if (out.permission?.state !== 'pending') throw new Error('the probe permit request did not stay pending');
    tasks.push({ key: 'permit', taskId: prepared.taskId, screen: 'permit', covers: ['pending probe permit (탐침 실행 허락)'] });
  }

  // Two worktrees of one repository handing off with the same summary: one waits, the other was
  // signed, applied and merged.
  {
    const dir = await makeRepo(repos, 'dup', {});
    const other = path.join(repos, 'dup.second-worktree');
    git(dir, 'worktree', 'add', '-q', '-b', 'feat-second', other, 'feat');
    const sameSummary = (/** @type {any} */ d) => void (d.summary = '대량 할인 경계를 10개에서 100개로 올림 (같은 제목, 다른 worktree)');
    const waiting = await submitted(home, dir, sameSummary);
    const done = await submitted(home, other, sameSummary);
    await judge({ home, taskId: done.taskId, sourceHash: done.sourceHash });
    await applyApproval({ home, taskId: done.taskId });
    await recordMerged({ home, taskId: done.taskId, reason: 'branch_merged' });
    tasks.push({ key: 'dup-waiting', taskId: waiting.taskId, screen: 'judge', covers: ['same summary as dup-finished, another worktree'] });
    tasks.push({ key: 'dup-finished', taskId: done.taskId, screen: 'finished', covers: ['finished task (merged)', 'same summary as dup-waiting, another worktree'] });
  }

  const manifest = { home, repos, tasks };
  await writeFile(path.join(root, MARKER), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) {
    console.error('usage: node tools/gallery/fixtures.mjs <dir outside the repository>');
    process.exit(2);
  }
  const manifest = await writeFixtures(path.resolve(dir));
  console.log(JSON.stringify({ home: manifest.home, tasks: manifest.tasks.map((t) => `${t.key} ${t.taskId}`) }, null, 2));
}
