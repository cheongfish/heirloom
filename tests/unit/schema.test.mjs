import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  validate,
  assertValid,
  recordMetaSchema,
  inputSchema,
  eventSchema,
  indexSchema,
  projectConfigSchema,
  draftV3Schema,
  judgmentSchema,
  decisionSchema,
} from '../../skills/using-heirloom/lib/schema.mjs';

const H = 'a'.repeat(64);

function recordMeta() {
  return {
    schemaVersion: 1,
    id: 'd-7k3q9m2x',
    kind: 'decision',
    title: 't',
    active: true,
    codePaths: ['src/a.mjs', 'src/**/*.mjs'],
    topics: [],
    supersedes: [{ id: 'd-2b8n4k1q', reason: 'r' }],
    supersededBy: null,
    relations: [{ type: 'exception', id: 'd-2b8n4k1q', condition: 'c' }],
    sources: [{ ref: 'docs/spec.md', lines: [1, 2], sha256: H, quote: 'q' }],
    taskId: 't-20261112-3h7k2p9m',
    approval: { id: 'ap-000000000000', signer: 'SHA256:x', approvedAt: '2026-11-12T00:00:00Z' },
  };
}

function input() {
  return {
    schemaVersion: 1,
    taskId: 't-20261112-3h7k2p9m',
    repo: { id: 'r-0000000000', root: '/r', remote: null },
    worktree: { id: 'w-0000000000', path: '/r' },
    branch: 'feat/x',
    base: { ref: 'origin/main', mergeBase: 'f'.repeat(40) },
    sdlcTaskRef: null,
    trigger: 'auto',
    source: { hash: `sha256:${H}`, files: [{ path: 'src/a.mjs', status: 'M', sha256: H }] },
    materials: [{ role: 'spec', ref: 'docs/spec.md', sha256: H }],
    unknowns: ['sdlcTaskRef'],
    projectRules: { prTemplates: [], commitGuides: [] },
    createdAt: '2026-11-12T00:00:00Z',
  };
}

test('valid documents pass', () => {
  assert.deepEqual(validate(recordMetaSchema, recordMeta()), []);
  assert.deepEqual(validate(inputSchema, input()), []);
  assert.deepEqual(validate(eventSchema, { at: '2026-11-12T00:00:00Z', type: 'approved', approvalId: 'ap-000000000000' }), []);
  assert.deepEqual(validate(indexSchema, { schemaVersion: 1, worktrees: {}, tasks: {}, reminders: {}, lastFetch: {} }), []);
  assert.deepEqual(validate(projectConfigSchema, { schemaVersion: 1, baseBranch: 'main' }), []);
});

test('record meta: markdown code paths are rejected with a pointed message', () => {
  const errors = validate(recordMetaSchema, { ...recordMeta(), codePaths: ['src/a.mjs', 'docs/**/*.md'] });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^\$\.codePaths\[1\]: .*마크다운/);
});

test('record meta: absolute and parent-escaping code paths are rejected', () => {
  assert.equal(validate(recordMetaSchema, { ...recordMeta(), codePaths: ['/etc/passwd'] }).length, 1);
  assert.equal(validate(recordMetaSchema, { ...recordMeta(), codePaths: ['../x.mjs'] }).length, 1);
});

test('record meta: id prefix must match kind, unknown fields rejected', () => {
  assert.match(validate(recordMetaSchema, { ...recordMeta(), kind: 'axiom' }).join('\n'), /\$\.id/);
  assert.match(validate(recordMetaSchema, { ...recordMeta(), extra: 1 }).join('\n'), /\$\.extra: 허용되지 않는 필드/);
  assert.match(validate(recordMetaSchema, { ...recordMeta(), schemaVersion: 2 }).join('\n'), /\$\.schemaVersion/);
});

test('input: unknown trigger and bad hash are rejected', () => {
  assert.match(validate(inputSchema, { ...input(), trigger: 'magic' }).join('\n'), /\$\.trigger/);
  assert.match(validate(inputSchema, { ...input(), source: { hash: 'x', files: [] } }).join('\n'), /\$\.source\.hash/);
});

test('event: unknown type is rejected, extra fields allowed', () => {
  assert.equal(validate(eventSchema, { at: '2026-11-12T00:00:00Z', type: 'prepared', sourceHash: `sha256:${H}`, attempt: 1 }).length, 0);
  assert.equal(validate(eventSchema, { at: '2026-11-12T00:00:00Z', type: 'exploded' }).length, 1);
});

test('index: an entry of a keyed map is named by its key in the error', () => {
  const index = {
    schemaVersion: 1,
    worktrees: { 'wt-1': { repoId: 'not a repo id', lastSeen: '2026-11-12T00:00:00Z' } },
    tasks: { 'wt-1|main|': 't-20261101-77777777', 'wt-1|"q"|': 'nope' },
    reminders: {},
    lastFetch: {},
  };
  assert.deepEqual(validate(indexSchema, index), [
    '$.worktrees["wt-1"].repoId: 형식이 맞지 않음 ("not a repo id")',
    '$.worktrees["wt-1"].path: 필수 필드가 없음',
    '$.tasks["wt-1|\\"q\\"|"]: 형식이 맞지 않음 ("nope")',
  ]);
});

test('assertValid throws E_INPUT with all errors', () => {
  assert.throws(
    () => assertValid(projectConfigSchema, { schemaVersion: 1, baseBranch: 3, recall: { maxRecords: -1 } }, 'config.json'),
    (err) => {
      const e = /** @type {any} */ (err);
      return e.code === 'E_INPUT' && /config\.json/.test(e.message) && /baseBranch/.test(e.message) && /maxRecords/.test(e.message);
    },
  );
});

/** A schema 3 draft with a decision proposal and a discussion, each anchored by a test. */
function draft() {
  const anchors = [
    { file: 'src/cart.mjs', symbol: 'total' },
    { file: 'test/cart.test.mjs', test: 'small orders pay full price', plain: '5개 구매는 정가로 결제된다' },
  ];
  return {
    schemaVersion: 3,
    taskId: 't-20261112-3h7k2p9m',
    inputSourceHash: `sha256:${H}`,
    summary: '대량 할인 경계를 10개에서 100개로 올림',
    compare: { type: 'text', node: 'total', before: '10개 이상 할인', after: '100개 이상 할인' },
    flow: [{ id: 'total', label: '결제액 계산', file: 'src/cart.mjs', lines: [1, 4], explain: '할인을 계산한다' }],
    lanes: { modules: [{ name: '장바구니', role: '결제액 계산', files: ['src/cart.mjs'] }], notes: [] },
    steps: [{ id: 's1', unit: '할인 판단', title: '경계가 바뀜', before: '10개 이상이면 할인', after: '100개 이상이면 할인', body: ['비교 기준이 100이 되었다.'], locs: [{ file: 'src/cart.mjs', lines: [3, 3] }] }],
    decisions: [{ id: 'k1', choice: '100개부터 할인', question: '할인 경계', scope: ['src/cart.mjs'], anchors }],
    discussions: [{ id: 'x1', url: 'https://example.com/pull/1', quote: 'q', choice: 'c', scope: ['src/cart.mjs'], anchors }],
  };
}

test('draft v3: the required parts; probes, decisions, retires, discussions, inferences and notes are optional', () => {
  assert.deepEqual(validate(draftV3Schema, draft()), []);
  const bare = /** @type {any} */ (draft());
  delete bare.decisions;
  delete bare.discussions;
  assert.deepEqual(validate(draftV3Schema, bare), []);
  for (const key of ['summary', 'compare', 'flow', 'lanes', 'steps']) {
    const d = /** @type {any} */ (draft());
    delete d[key];
    assert.ok(validate(draftV3Schema, d).includes(`$.${key}: 필수 필드가 없음`), key);
  }
});

test('draft v3: a step names the feature it explains and how that feature behaved before and after', () => {
  for (const key of ['unit', 'before', 'after']) {
    const d = /** @type {any} */ (draft());
    delete d.steps[0][key];
    assert.ok(validate(draftV3Schema, d).includes(`$.steps[0].${key}: 필수 필드가 없음`), key);
  }
  const d = /** @type {any} */ (draft());
  d.steps[0].unit = '할인\n판단';
  d.steps[0].after = '';
  const errors = validate(draftV3Schema, d);
  assert.ok(errors.includes('$.steps[0].unit: 한 줄로 쓴다'), errors.join('\n'));
  assert.ok(errors.includes('$.steps[0].after: 비어 있으면 안 됨'), errors.join('\n'));
});

test('draft v3: the before and after view and each of its rows name the flow node behind them', () => {
  const bare = /** @type {any} */ (draft());
  delete bare.compare.node;
  assert.ok(validate(draftV3Schema, bare).includes('$.compare.node: 필수 필드가 없음'));
  /** @type {[any, string][]} */
  const rows = [
    [{ type: 'table', node: 'total', rows: [{ situation: '12개', before: 'a', after: 'b' }] }, '$.compare.rows[0].node'],
    [{ type: 'cases', node: 'total', cases: [{ title: '12개', before: 'a', after: 'b' }] }, '$.compare.cases[0].node'],
    [{ type: 'record', node: 'total', fields: [{ name: 'n', before: 'a', after: 'b' }] }, '$.compare.fields[0].node'],
    [{ type: 'matrix', node: 'total', cols: ['조회'], rows: [{ label: '상담원', cells: [[true, false]] }] }, '$.compare.rows[0].node'],
  ];
  for (const [compare, at] of rows) {
    const d = /** @type {any} */ (draft());
    d.compare = compare;
    assert.ok(validate(draftV3Schema, d).includes(`${at}: 필수 필드가 없음`), compare.type);
  }
});

test('draft v3: a multi-line summary, a step without locations, plain words on a symbol anchor and markdown locations are refused', () => {
  const d = /** @type {any} */ (draft());
  d.summary = '할인 경계를 올림\n그리고 테스트를 고침';
  d.steps[0].locs = [];
  d.flow[0].file = 'docs/x.md';
  d.decisions[0].anchors[0].plain = 'total이 결제액을 계산한다';
  d.discussions[0].anchors[1].plain = '';
  const errors = validate(draftV3Schema, d);
  assert.ok(errors.includes('$.summary: 한 줄로 쓴다'), errors.join('\n'));
  assert.ok(errors.includes('$.steps[0].locs: 항목이 1개 이상이어야 함'), errors.join('\n'));
  assert.ok(errors.some((e) => e.startsWith('$.flow[0].file: 마크다운 문서는')), errors.join('\n'));
  assert.ok(errors.includes('$.decisions[0].anchors[0]: plain은 테스트 앵커에만 쓴다'), errors.join('\n'));
  assert.ok(errors.includes('$.discussions[0].anchors[1].plain: 비어 있으면 안 됨'), errors.join('\n'));
});

test('judgment v3: step and unexplained items take their own verdicts', () => {
  const judgment = {
    schemaVersion: 3,
    id: 'ap-000000000000',
    taskId: 't-20261112-3h7k2p9m',
    kind: 'judgment',
    target: { sourceHash: `sha256:${H}`, headSha: null, draftSha256: H, probeSetHash: null, materials: {} },
    items: [
      { id: 's1', kind: 'step', title: '경계가 바뀜', fingerprint: H, verdict: 'understood' },
      { id: 'u-0123456789', kind: 'unexplained', title: 'src/a.mjs:3', fingerprint: H, verdict: 'checked', loc: { file: 'src/a.mjs', lines: [3, 3] } },
    ],
    outcome: 'accepted',
    decisions: [{ id: 'k1', keep: true, recordId: 'd-7k3q9m2x' }],
    judgedAt: '2026-11-30T00:00:00Z',
    approver: { fingerprint: 'SHA256:x', gitUser: null },
    signature: 's',
  };
  assert.deepEqual(validate(judgmentSchema, judgment), []);
  const bad = structuredClone(judgment);
  bad.items[0].verdict = 'checked';
  bad.items[1].verdict = 'understood';
  assert.deepEqual(validate(judgmentSchema, bad), [
    '$.items[0].verdict: "understood", "question", "revert" 중 하나여야 함',
    '$.items[1].verdict: "checked", "ask" 중 하나여야 함',
  ]);
});

test('decision record: the plain words of a draft anchor do not belong in the record', () => {
  const record = /** @type {any} */ ({
    schemaVersion: 2,
    id: 'd-7k3q9m2x',
    kind: 'decision',
    choice: 'c',
    question: 'q',
    scope: ['src/cart.mjs'],
    anchors: [{ file: 'test/cart.test.mjs', test: 'small orders pay full price' }],
    source: [{ kind: 'fork-answer', approval: 'ap-000000000000', question: 'q1' }],
    replaces: null,
    taskId: 't-20261112-3h7k2p9m',
    approval: { id: 'ap-000000000000', signer: 'SHA256:x', approvedAt: '2026-11-12T00:00:00Z' },
  });
  assert.deepEqual(validate(decisionSchema, record), []);
  record.anchors[0] = { ...record.anchors[0], plain: 'p' };
  assert.deepEqual(validate(decisionSchema, record), ['$.anchors[0].plain: 허용되지 않는 필드']);
});

test('decision record: an anchor file may be a dynamic route path, never a glob', () => {
  const record = /** @type {any} */ ({
    schemaVersion: 2,
    id: 'd-7k3q9m2x',
    kind: 'decision',
    choice: 'c',
    question: 'q',
    scope: ['app/users/**'],
    anchors: [
      { file: 'app/users/[id]/page.test.tsx', test: 'shows the user' },
      { file: 'src/routes/{lang}/index.ts', symbol: 'load' },
    ],
    source: [{ kind: 'fork-answer', approval: 'ap-000000000000', question: 'q1' }],
    replaces: null,
    taskId: 't-20261112-3h7k2p9m',
    approval: { id: 'ap-000000000000', signer: 'SHA256:x', approvedAt: '2026-11-12T00:00:00Z' },
  });
  assert.deepEqual(validate(decisionSchema, record), []);
  record.anchors[0].file = 'app/users/*/page.test.tsx';
  record.anchors[1].file = 'src/routes/?/index.ts';
  assert.deepEqual(validate(decisionSchema, record), ['$.anchors[0]: file은 glob이 아닌 파일 하나여야 함', '$.anchors[1]: file은 glob이 아닌 파일 하나여야 함']);
});
