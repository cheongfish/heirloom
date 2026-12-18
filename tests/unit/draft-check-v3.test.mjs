// Checks of a schema 3 draft: every location names real lines at head, observed values in
// evidence come from the probe run they cite, quoted sources match, the before and after view
// is well formed, and changed lines no step points at are reported.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { tempDir } from '../helpers/git-fixture.mjs';
import { STEP_CONTEXT_MAX, checkDraft } from '../../skills/using-heirloom/lib/draft-check.mjs';
import { sha256Of } from '../../skills/using-heirloom/lib/conversation.mjs';
import { parseUnifiedDiff } from '../../skills/using-heirloom/lib/diff.mjs';

const H = 'a'.repeat(64);
const SOURCE_HASH = `sha256:${'b'.repeat(64)}`;
const PROBE_SET = `sha256:${'c'.repeat(64)}`;
const SPEC = ['# 장바구니', '', '## 할인', '100개 이상 구매하면', '대량 할인을 적용한다.', ''].join('\n');
const CART = ['export function total({ qty, unit }) {', '  const sum = qty * unit;', '  return qty >= 100 ? sum * 0.9 : sum;', '}', ''].join('\n');
const CART_DIFF = '@@ -3 +3 @@\n-  return qty >= 10 ? sum * 0.9 : sum;\n+  return qty >= 100 ? sum * 0.9 : sum;\n';
const LOG_DIFF = '@@ -1 +0,0 @@\n-console.log("debug");\n';

async function fixture() {
  const root = await tempDir('check3');
  for (const [rel, content] of Object.entries({ 'docs/specs/cart.md': SPEC, 'src/cart.mjs': CART, 'src/order.mjs': 'export const order = (c) => total(c);\n', 'src/log.mjs': '' })) {
    await mkdir(path.dirname(path.join(root, rel)), { recursive: true });
    await writeFile(path.join(root, rel), content);
  }
  return root;
}

/** @param {any} [extra] */
function input(extra = {}) {
  return {
    schemaVersion: 1,
    taskId: 't-20261130-3h7k2p9m',
    repo: { id: 'r-0123456789', root: '/', remote: null },
    source: {
      hash: SOURCE_HASH,
      files: [
        { path: 'src/cart.mjs', status: 'M', sha256: H },
        { path: 'src/log.mjs', status: 'M', sha256: H },
        { path: 'src/gone.mjs', status: 'D', sha256: 'deleted' },
        { path: 'docs/specs/cart.md', status: 'A', sha256: H },
      ],
    },
    ...extra,
  };
}

/** @returns {Map<string, any>} */
function diffs() {
  return new Map([
    ['src/cart.mjs', { path: 'src/cart.mjs', status: 'M', head: CART.split('\n').slice(0, -1), ...parseUnifiedDiff(CART_DIFF) }],
    ['src/log.mjs', { path: 'src/log.mjs', status: 'M', head: [], ...parseUnifiedDiff(LOG_DIFF) }],
    ['src/gone.mjs', { path: 'src/gone.mjs', status: 'D', head: null, ...parseUnifiedDiff('@@ -1 +0,0 @@\n-export const gone = 1;\n') }],
    ['docs/specs/cart.md', { path: 'docs/specs/cart.md', status: 'A', binary: false, head: SPEC.split('\n'), hunks: [] }],
  ]);
}

/** @param {string} stdout */
const side = (stdout) => ({ exitCode: 0, timedOut: false, error: null, stdout, stderr: '', sha256: sha256Of(stdout) });

/** @returns {any} */
function probes() {
  return {
    schemaVersion: 1,
    inputSourceHash: SOURCE_HASH,
    probeSetHash: PROBE_SET,
    probes: [
      { id: 'p1', title: '12개 구매 결제액', run: ['node', '-e', 'console.log(total({ qty: 12, unit: 10 }))'], base: side('108\n'), head: side('120\n') },
      { id: 'p2', title: '라벨', run: ['node', 'label.mjs'], base: side('label: "old"\n'), head: side('label: "new v2"\n') },
    ],
  };
}

/** @returns {any} */
function draft() {
  return {
    schemaVersion: 3,
    taskId: 't-20261130-3h7k2p9m',
    inputSourceHash: SOURCE_HASH,
    probeSetHash: PROBE_SET,
    summary: '대량 할인 경계를 10개에서 100개로 올림',
    compare: { type: 'table', node: 'total', rows: [{ situation: '12개 구매', before: '108원', after: '120원', node: 'total' }], evidence: { probe: 'p1', text: '12개 구매 → 120' } },
    flow: [
      { id: 'order', label: '주문', file: 'src/order.mjs', lines: [1, 1], symbol: 'order', explain: '결제액 계산을 부른다' },
      { id: 'total', label: '결제액 계산', file: 'src/cart.mjs', lines: [1, 4], symbol: 'total', explain: '경계 이상이면 할인' },
    ],
    lanes: { modules: [{ name: '장바구니', role: '결제액 계산', files: ['src/cart.mjs'] }, { name: '주문', role: '주문 받기', files: ['src/*.mjs'] }], notes: ['책임 이동 없음'] },
    steps: [
      {
        id: 's1',
        unit: '대량 할인',
        title: '할인 경계가 100개로 바뀜',
        before: '10개 이상이면 할인',
        after: '100개 이상이면 할인',
        body: ['total()의 비교 기준이 10에서 100으로 바뀌었다.'],
        locs: [{ file: 'src/cart.mjs', lines: [3, 3], symbol: 'qty' }],
        evidence: { probe: 'p1', text: '12개 구매 결제액 108 → 120' },
        sources: [{ ref: 'docs/specs/cart.md', lines: [4, 5], quote: '100개 이상 구매하면 대량 할인을' }],
      },
      { id: 's2', unit: '디버그 로그', title: '디버그 로그를 지움', before: '합계를 로그로 남김', after: '로그를 남기지 않음', body: ['개발 중에 넣은 로그를 지웠다.'], locs: [{ file: 'src/log.mjs', lines: [1, 1] }] },
      { id: 's3', unit: '쓰지 않는 모듈', title: '쓰지 않는 파일을 지움', before: 'gone.mjs가 있음', after: 'gone.mjs가 없음', body: ['gone.mjs는 어디서도 부르지 않았다.'], locs: [{ file: 'src/gone.mjs' }] },
    ],
    inferences: [],
    notes: '',
  };
}

/**
 * @param {string} root
 * @param {any} d
 * @param {{ conversation?: any, probes?: any, input?: any }} [o]
 */
const run = (root, d, o = {}) =>
  checkDraft({
    root,
    input: o.input ?? input(),
    draft: d,
    repoFiles: ['docs/specs/cart.md', 'src/cart.mjs', 'src/order.mjs', 'src/log.mjs'],
    diffs: diffs(),
    conversation: o.conversation ?? null,
    probes: 'probes' in o ? o.probes : probes(),
  });

test('v3: a draft whose locations are real and whose evidence is in the probe run passes', async () => {
  const root = await fixture();
  const result = await run(root, draft());
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.match(result.draft.steps[0].sources[0].sha256, /^[0-9a-f]{64}$/);
});

test('v3: locations must name existing files, lines inside them and the symbol in those lines', async () => {
  const root = await fixture();
  const d = draft();
  d.flow[0].file = 'src/missing.mjs';
  d.flow[1].lines = [1, 9];
  d.steps[0].locs[0].symbol = 'unit';
  d.steps[1].locs = [{ file: 'src/cart.mjs' }];
  d.steps[2].locs = [{ file: 'src/gone.mjs', lines: [1, 1] }];
  assert.deepEqual((await run(root, d)).errors, [
    '$.flow[0].file: 저장소에 없는 파일 (src/missing.mjs)',
    '$.flow[1].lines: src/cart.mjs은(는) 4행까지 있음 (1-9)',
    '$.steps[0].locs[0].symbol: src/cart.mjs 3-3행에 없는 이름 (unit)',
    '$.steps[1].locs[0].lines: 줄 범위([시작, 끝])가 필요함',
    '$.steps[2].locs[0].lines: 지운 파일(src/gone.mjs)은 줄 범위 없이 가리킨다',
  ]);
});

test('v3: evidence values must appear in the cited probe; probes are needed only for evidence', async () => {
  const root = await fixture();
  const d = draft();
  d.steps[0].evidence = { probe: 'p1', text: '12개 구매 결제액 108 → 132' };
  d.compare.evidence = { probe: 'p2', text: '라벨이 "new v3"' };
  d.steps[1].evidence = { probe: 'p9', text: '없음' };
  assert.deepEqual((await run(root, d)).errors, [
    '$.compare.evidence.text: 인용한 탐침의 명령과 출력에 없는 값 (3)',
    '$.compare.evidence.text: 인용한 탐침의 명령과 출력에 없는 문자열 ("new v3")',
    '$.steps[0].evidence.text: 인용한 탐침의 명령과 출력에 없는 값 (132)',
    '$.steps[1].evidence.probe: 실행된 탐침이 아님 (p9)',
  ]);

  const withProbes = draft();
  assert.match((await run(root, withProbes, { probes: null })).errors.join('\n'), /탐침 실행 기록이 없음/);
  assert.match((await run(root, withProbes, { probes: { ...probes(), inputSourceHash: `sha256:${'d'.repeat(64)}` } })).errors.join('\n'), /소스 상태와 다름/);
  assert.match((await run(root, withProbes, { probes: { ...probes(), probeSetHash: `sha256:${'e'.repeat(64)}` } })).errors.join('\n'), /마지막 탐침 실행/);

  const plain = draft();
  delete plain.probeSetHash;
  delete plain.compare.evidence;
  delete plain.steps[0].evidence;
  assert.deepEqual((await run(root, plain, { probes: null })).errors, [], 'no evidence, no probe run needed');
});

test('v3: evidence must cite a probe of the run even when the run had only tests', async () => {
  const root = await fixture();
  const testsOnly = { ...probes(), probes: [] };
  const d = draft();
  delete d.compare.evidence;
  d.steps[0].evidence = { probe: 'fake', text: '999 req/s' };
  assert.deepEqual((await run(root, d, { probes: testsOnly })).errors, ['$.steps[0].evidence.probe: 실행된 탐침이 아님 (fake)']);

  delete d.steps[0].evidence;
  assert.deepEqual((await run(root, d, { probes: testsOnly })).errors, [], 'a tests-only run backs a draft without evidence');
});

test('v3: a decision test anchor rests only on test results of the current source state', async () => {
  const root = await fixture();
  const d = draft();
  delete d.probeSetHash;
  delete d.compare.evidence;
  delete d.steps[0].evidence;
  d.decisions = [{ id: 'k1', choice: '100개부터 할인', question: '할인 경계', scope: ['src/cart.mjs'], anchors: [{ file: 'src/order.mjs', test: '100개부터 할인' }] }];
  const withTests = { ...probes(), tests: { head: { parsed: true, results: { '100개부터 할인': { status: 'pass', location: 'src/order.mjs:1' } } } } };
  assert.deepEqual((await run(root, d, { probes: withTests })).errors, []);

  const stale = { ...withTests, inputSourceHash: `sha256:${'d'.repeat(64)}` };
  const errors = (await run(root, d, { probes: stale })).errors;
  assert.ok(errors.some((e) => e.startsWith('$.decisions[0].anchors[0].test: ')), errors.join('\n'));
});

test('v3: step text limits, one-line titles and unique ids', async () => {
  const root = await fixture();
  const d = draft();
  d.steps[0].body = ['하나.', '둘.', '셋.', '넷.'];
  d.steps[1].body = ['가'.repeat(161)];
  d.steps[1].title = '두 줄\n제목';
  d.steps[2].id = 's1';
  d.summary = '';
  assert.deepEqual((await run(root, d)).errors, [
    '$.summary: 비어 있으면 안 됨',
    '$.steps[0].body: 항목이 3개 이하여야 함',
    '$.steps[1].title: 한 줄로 쓴다',
    '$.steps[1].body[0]: 한 문장은 160자 이하로 쓴다 (161자)',
    '$.steps[2].id: 설명 단계 id가 중복됨 (s1)',
  ]);
});

test('v3: the before and after view is well formed', async () => {
  const root = await fixture();
  /** The shape under test, pointing at the flow node `total` wherever a node is needed. @param {any} compare */
  const errorsOf = async (compare) => {
    const d = draft();
    d.compare = { node: 'total', ...compare };
    for (const key of ['rows', 'cases', 'fields']) for (const r of compare[key] ?? []) r.node ??= 'total';
    return (await run(root, d)).errors;
  };
  assert.deepEqual(await errorsOf({ type: 'matrix', cols: ['조회', '취소'], rows: [{ label: '상담원', cells: [[true, false]] }] }), ['$.compare.rows[0].cells: 열(cols) 2개와 칸 수(1)가 다름']);
  assert.deepEqual(await errorsOf({ type: 'states', states: [{ id: 'paid', label: '결제' }, { id: 'paid', label: '중복' }], transitions: [{ from: 'paid', to: 'gone', change: 'added' }] }), [
    '$.compare.states: 상태 id가 중복됨',
    '$.compare.transitions[0].to: states에 없는 상태 (gone)',
  ]);
  assert.deepEqual(
    await errorsOf({ type: 'numberline', min: 0, max: 100, before: [{ to: 50, label: '유료' }, { to: 40, label: '무료' }], after: [{ to: 50, label: '유료' }, { to: 90, label: '무료' }], marks: [{ at: 120, label: '밖' }] }),
    [
      '$.compare.before[1].to: 앞 구간의 끝(50)보다 커야 함',
      '$.compare.before: 마지막 구간의 끝(40)이 max(100)와 같아야 함',
      '$.compare.after: 마지막 구간의 끝(90)이 max(100)와 같아야 함',
      '$.compare.marks[0].at: min과 max 사이여야 함',
    ],
  );
  assert.match((await errorsOf({ type: 'pie', slices: [] })).join('\n'), /\$\.compare\.type: table, numberline, matrix, states, cases, record, ranking, timeline, text 중 하나여야 함/);
  for (const ok of [
    { type: 'cases', cases: [{ title: '12개', before: '108', after: '120' }] },
    { type: 'record', fields: [{ name: 'note', before: '초과', after: '이상' }, { name: 'tag', before: null, after: 'new' }] },
    { type: 'ranking', before: ['a', 'b'], after: ['b', 'a'] },
    { type: 'timeline', before: ['주문', '배송'], after: ['주문', '포장', '배송'] },
    { type: 'text', before: '5만 원 초과', after: '5만 원 이상' },
  ]) assert.deepEqual(await errorsOf(ok), [], ok.type);
});

test('v3: rows of the before and after view point at flow nodes that exist', async () => {
  const root = await fixture();
  /** @param {any} compare */
  const errorsOf = async (compare) => {
    const d = draft();
    d.compare = compare;
    return (await run(root, d)).errors;
  };
  for (const ok of [
    { type: 'table', node: 'total', rows: [{ situation: '12개 구매', before: '108원', after: '120원', node: 'total' }, { situation: '주문', before: 'a', after: 'a', node: 'order' }] },
    { type: 'cases', node: 'order', cases: [{ title: '12개', before: '108', after: '120', node: 'total' }] },
    { type: 'record', node: 'total', fields: [{ name: 'note', before: '초과', after: '이상', node: 'order' }] },
    { type: 'matrix', node: 'total', cols: ['조회'], rows: [{ label: '상담원', cells: [[true, false]], node: 'total' }] },
    { type: 'text', node: 'total', before: '5만 원 초과', after: '5만 원 이상' },
  ]) assert.deepEqual(await errorsOf(ok), [], ok.type);
  assert.deepEqual(await errorsOf({ type: 'table', node: 'nope', rows: [{ situation: '12개 구매', before: '108원', after: '120원', node: 'gone' }] }), [
    '$.compare.node: flow에 없는 노드 (nope)',
    '$.compare.rows[0].node: flow에 없는 노드 (gone)',
  ]);
  assert.deepEqual(await errorsOf({ type: 'cases', node: 'total', cases: [{ title: '12개', before: '108', after: '120', node: 'x' }] }), ['$.compare.cases[0].node: flow에 없는 노드 (x)']);
  assert.deepEqual(await errorsOf({ type: 'record', node: 'total', fields: [{ name: 'n', before: 'a', after: 'b', node: 'x' }] }), ['$.compare.fields[0].node: flow에 없는 노드 (x)']);
  assert.deepEqual(await errorsOf({ type: 'matrix', node: 'total', cols: ['조회'], rows: [{ label: '상담원', cells: [[true, false]], node: 'x' }] }), ['$.compare.rows[0].node: flow에 없는 노드 (x)']);
});

test('v3: lane files and decision proposals must match repository files', async () => {
  const root = await fixture();
  const d = draft();
  d.lanes.modules[0].files = ['src/nothing/**'];
  d.decisions = [{ id: 'k1', choice: '100개부터 할인', question: '할인 경계', scope: ['src/cart.mjs'], anchors: [{ file: 'src/cart.mjs', symbol: 'nope' }] }];
  const errors = (await run(root, d)).errors;
  assert.ok(errors.includes('$.lanes.modules[0].files[0]: 저장소에 맞는 파일이 없음 (src/nothing/**)'), errors.join('\n'));
  assert.ok(errors.includes('$.decisions[0].anchors: 결정을 잠그는 테스트 앵커({ file, test })가 하나 이상 필요함. 없으면 그 테스트를 먼저 쓴다'), errors.join('\n'));
  assert.ok(errors.includes('$.decisions[0].anchors[0].symbol: src/cart.mjs에 없는 이름 (nope)'), errors.join('\n'));
});

test('v3: spec and conversation quotes must match exactly what was written', async () => {
  const root = await fixture();
  const d = draft();
  d.steps[0].sources = [{ ref: 'docs/specs/cart.md', lines: [4, 5], quote: '5개 이상 구매하면' }, { ref: 'docs/specs/cart.md', lines: [1, 2] }, { ref: '@conversation', quote: '할인은 도매 고객만' }];
  const typed = '대량 할인은 도매 계약 고객에게만 적용해 줘.';
  const conversation = [{ sha256: sha256Of(typed), text: typed }];
  assert.deepEqual((await run(root, d, { conversation })).errors, [
    '$.steps[0].sources[0].quote: 원문에서 찾을 수 없음 (docs/specs/cart.md 4-5행)',
    '$.steps[0].sources[1].quote: 이 출처에는 원문 인용(quote)이 필요함',
    '$.steps[0].sources[2].quote: 사용자 발화에서 찾을 수 없음. 에이전트의 답이나 요약이 아닌, 사람이 입력한 문장을 그대로 인용한다',
  ]);
  d.steps[0].sources = [{ ref: '@conversation', quote: '도매 계약 고객에게만' }];
  const ok = await run(root, d, { conversation });
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.draft.steps[0].sources[0].sha256, sha256Of(typed));
  assert.match((await run(root, d, { conversation: null })).errors.join('\n'), /이 인계에는 고정된 대화가 없음/);
});

test('v3: changed lines no step points at are reported as unexplained; too many steps warn', async () => {
  const root = await fixture();
  const d = draft();
  d.steps = d.steps.slice(0, 1);
  assert.deepEqual((await run(root, d)).warnings, ['설명되지 않은 변경 2곳 (src/log.mjs, src/gone.mjs). 사람이 화면에서 하나씩 확인한다. 설명이 필요한 줄이면 그 줄을 가리키는 설명 단계를 더한다']);
  const many = draft();
  for (let i = 4; i <= 8; i += 1) many.steps.push({ id: `s${i}`, title: `단계 ${i}`, body: ['내용.'], locs: [{ file: 'src/order.mjs', lines: [1, 1] }] });
  assert.deepEqual((await run(root, many)).warnings, ['$.steps: 설명 단계가 8개. 이 변경은 한 번에 이해하기에 클 수 있음(기본 7개 이하)']);
  const recheck = { kind: 'explanation', basedOn: 'ap-0123456789ab', mergeBaseChanged: false, changes: [], unlinked: ['src/order.mjs', 'src/cart.mjs'] };
  assert.deepEqual((await run(root, draft(), { input: input({ recheck }) })).warnings, ['재확인: 어느 설명 단계도 가리키지 않는 바뀐 파일 (src/order.mjs)']);
});

test('v3: a step range holds at most STEP_CONTEXT_MAX unchanged lines; a new file and flow nodes are exempt', async () => {
  const root = await fixture();
  const fresh = Array.from({ length: 60 }, (_, i) => `export const n${i + 1} = ${i + 1};`);
  const wide = Array.from({ length: 42 }, (_, i) => `const w${i + 1} = ${i + 1};`);
  await writeFile(path.join(root, 'src/fresh.mjs'), `${fresh.join('\n')}\n`);
  await writeFile(path.join(root, 'src/wide.mjs'), `${wide.join('\n')}\n`);
  const map = diffs();
  map.set('src/fresh.mjs', { path: 'src/fresh.mjs', status: 'A', head: fresh, ...parseUnifiedDiff(`@@ -0,0 +1,60 @@\n${fresh.map((l) => `+${l}`).join('\n')}\n`) });
  map.set('src/wide.mjs', { path: 'src/wide.mjs', status: 'M', head: wide, ...parseUnifiedDiff('@@ -42 +42 @@\n-const w42 = 0;\n+const w42 = 42;\n') });
  const files = [...input().source.files, { path: 'src/fresh.mjs', status: 'A', sha256: H }, { path: 'src/wide.mjs', status: 'M', sha256: H }];
  const d = draft();
  d.steps[1].locs.push({ file: 'src/fresh.mjs', lines: [1, 60] });
  d.steps[0].locs.push({ file: 'src/wide.mjs', lines: [1, 42] });
  d.flow.push({ id: 'wide', label: '넓은 노드', file: 'src/wide.mjs', lines: [1, 42], explain: '흐름 노드는 넓어도 된다' });
  const check = (/** @type {any} */ draftValue) =>
    checkDraft({ root, input: input({ source: { hash: SOURCE_HASH, files } }), draft: draftValue, repoFiles: ['docs/specs/cart.md', 'src/cart.mjs', 'src/order.mjs', 'src/log.mjs', 'src/fresh.mjs', 'src/wide.mjs'], diffs: map, conversation: null, probes: probes() });
  assert.equal(STEP_CONTEXT_MAX, 40);
  assert.deepEqual((await check(d)).errors, ['$.steps[0].locs[1].lines: src/wide.mjs 1-42행에 바뀌지 않은 줄이 41행으로 40행을 넘음. 단계가 설명하는 바뀐 줄 둘레로 범위를 좁혀야 함']);
  d.steps[0].locs[1].lines = [2, 42];
  assert.deepEqual((await check(d)).errors, [], '40 unchanged lines pass');
});

test('a draft of another schema version is refused (prediction drafts are no longer written)', async () => {
  const root = await fixture();
  const result = await run(root, { schemaVersion: 2, questions: [] });
  assert.deepEqual(result.errors, ['$.schemaVersion: 3이어야 함. prepare-handoff 스킬의 스키마 3(설명 단계) 형식으로 쓴다']);
  assert.deepEqual((await run(root, 'nope')).errors, result.errors);
});
