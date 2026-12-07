import { test } from 'node:test';
import assert from 'node:assert/strict';

import { flowDiagram, statesDiagram } from '../../skills/using-heirloom/lib/mermaid.mjs';

// The free shipping example of the prepare-handoff skill: the order passes the total to the
// shipping policy, whose rule changed.
const FLOW = [
  { id: 'order', label: '주문 확정', file: 'src/order.mjs', symbol: 'placeOrder', lines: [18, 22], explain: '상품 금액 합계를 배송비 계산에 넘긴다.' },
  { id: 'judge', label: '무료 배송 판단', file: 'src/shipping.mjs', symbol: 'isFreeShipping', lines: [12, 14], explain: '합계가 기준 이상이면 무료 배송이다.' },
];
const LANES = {
  modules: [
    { name: '주문', role: '상품 금액 합산', files: ['src/order.mjs'] },
    { name: '배송 정책', role: '무료 배송 여부 판단', files: ['src/shipping.mjs'], delta: [{ before: '5만 원 초과', after: '5만 원 이상' }] },
  ],
  notes: ['책임 이동 없음'],
};
const CHANGED = { flow: [{ changed: false }, { changed: true }], lanes: [{ changed: false }, { changed: true }] };

/** @param {number} n */
const nodes = (n) => Array.from({ length: n }, (_, i) => ({ id: `f${i}`, label: `단계 ${i}`, file: 'src/a.mjs', lines: [i + 1, i + 1], explain: '설명' }));

/**
 * Every line of a generated flow diagram has one of the shapes Heirloom writes, and the text in
 * labels holds no character that mermaid would read as syntax.
 * @param {string} source
 */
function assertFlowShape(source) {
  const shapes = [/^flowchart LR$/, /^ {2}subgraph m\d+\["[^"]*"\]$/, /^ {2}( {2})?n\d+\["[^"]*"\]$/, /^ {2}end$/, /^ {2}n\d+ --> n\d+$/, /^ {2}classDef changed [^"]+$/, /^ {2}class [mn\d,]+ changed$/];
  for (const line of source.split('\n')) assert.ok(shapes.some((re) => re.test(line)), `unexpected line: ${line}`);
  for (const [, text] of source.matchAll(/\["([^"]*)"\]/g)) assert.doesNotMatch(text.replaceAll('<br/>', '').replace(/#(quot|\d+);/g, ''), /[[\](){}|<>;#%`&\n]/, text);
}

test('flowDiagram: one subgraph per module, nodes in call order, changed nodes and modules marked', () => {
  const d = flowDiagram({ flow: FLOW, lanes: LANES, changed: CHANGED });
  assert.deepEqual(d, {
    source: [
      'flowchart LR',
      '  subgraph m0["주문"]',
      '    n0["주문 확정<br/>placeOrder"]',
      '  end',
      '  subgraph m1["배송 정책"]',
      '    n1["무료 배송 판단<br/>isFreeShipping"]',
      '  end',
      '  n0 --> n1',
      '  classDef changed fill:#fff4d6,stroke:#d4a017,stroke-width:2px',
      '  class n1,m1 changed',
    ].join('\n'),
  });
  assertFlowShape(d.source);
});

test('flowDiagram: a module whose responsibility changed is marked even when its files are not', () => {
  const d = /** @type {{ source: string }} */ (flowDiagram({ flow: FLOW, lanes: LANES, changed: { flow: [{ changed: false }, { changed: false }], lanes: [{ changed: false }, { changed: false }] } }));
  assert.match(d.source, /\n {2}class m1 changed$/);
});

test('flowDiagram: no changed line when nothing changed', () => {
  const lanes = { modules: [{ name: '주문', role: '합산', files: ['src/**'] }], notes: [] };
  const d = /** @type {{ source: string }} */ (flowDiagram({ flow: FLOW, lanes, changed: { flow: [{ changed: false }, { changed: false }], lanes: [{ changed: false }] } }));
  assert.doesNotMatch(d.source, /class /);
  // The glob holds both files, so both nodes sit in the one subgraph.
  assert.match(d.source, /subgraph m0\["주문"\]\n {4}n0\[.*\n {4}n1\[.*\n {2}end/);
});

test('flowDiagram: a node outside every module is drawn outside the subgraphs', () => {
  const flow = [...FLOW, { id: 'mail', label: '안내 메일', file: 'src/mail.mjs', lines: [1, 3], explain: '메일을 보낸다.' }];
  const d = /** @type {{ source: string }} */ (flowDiagram({ flow, lanes: LANES, changed: { flow: [{ changed: false }, { changed: false }, { changed: true }], lanes: [{ changed: false }, { changed: false }] } }));
  const lines = d.source.split('\n');
  const lastEnd = lines.lastIndexOf('  end');
  assert.ok(lines.indexOf('  n2["안내 메일"]') > lastEnd, d.source);
  assert.match(d.source, /\n {2}n1 --> n2\n/);
  assertFlowShape(d.source);
});

test('flowDiagram: agent text cannot break the syntax or add nodes', () => {
  const evil = ['say "hi"] --> x["pwned', 'a [b] (c) {d} | e', 'x --> y', '%% comment', '%%{init: {"theme":"dark"}}%%', 'two\nlines', '<script>alert(1)</script>', 'a; b # c', '```'];
  const flow = evil.map((label, i) => ({ id: `e${i}`, label, symbol: label, file: 'src/a.mjs', lines: [1, 1], explain: '-' }));
  const lanes = { modules: [{ name: 'mod "x"] end\nsubgraph y', role: 'r', files: ['src/a.mjs'] }], notes: [] };
  const d = /** @type {{ source: string }} */ (flowDiagram({ flow, lanes, changed: { flow: flow.map(() => ({ changed: true })), lanes: [{ changed: true }] } }));
  assertFlowShape(d.source);
  assert.equal(d.source.match(/\["/g)?.length, evil.length + 1);
  assert.doesNotMatch(d.source, /```/);
  assert.match(d.source, /n0\["say #quot;hi#quot;#93; --#62; x#91;#quot;pwned<br\/>/);
  assert.match(d.source, /n5\["two lines<br\/>two lines"\]/);
});

test('flowDiagram: more than 12 flow nodes is left out with the count', () => {
  const lanes = { modules: [{ name: 'a', role: 'r', files: ['src/a.mjs'] }], notes: [] };
  /** @param {number} n */
  const changed = (n) => ({ flow: nodes(n).map(() => ({ changed: false })), lanes: [{ changed: false }] });
  assert.ok('source' in flowDiagram({ flow: nodes(12), lanes, changed: changed(12) }));
  assert.deepEqual(flowDiagram({ flow: nodes(13), lanes, changed: changed(13) }), { omitted: 13 });
});

const STATES = {
  type: 'states',
  node: 'judge',
  states: [
    { id: 'cart', label: '장바구니' },
    { id: 'paid', label: '결제 "완료"' },
    { id: 'shipped', label: '배송', end: true },
    { id: 'cancel', label: '취소', end: true },
  ],
  transitions: [
    { from: 'cart', to: 'paid', change: 'same' },
    { from: 'paid', to: 'shipped', change: 'same' },
    { from: 'paid', to: 'cancel', change: 'added' },
    { from: 'shipped', to: 'cancel', change: 'removed' },
  ],
};

test('statesDiagram: transitions after the change, added and removed ones labelled', () => {
  assert.deepEqual(statesDiagram(STATES), {
    source: [
      'stateDiagram-v2',
      '  state "장바구니" as s0',
      '  state "결제 #quot;완료#quot;" as s1',
      '  state "배송" as s2',
      '  state "취소" as s3',
      '  s0 --> s1',
      '  s1 --> s2',
      '  s1 --> s3 : + 추가',
      '  s2 --> s3 : - 삭제',
      '  s2 --> [*]',
      '  s3 --> [*]',
    ].join('\n'),
  });
});

test('statesDiagram: only for the states form, and left out past 15 states', () => {
  assert.equal(statesDiagram({ type: 'table', node: 'judge', rows: [{ situation: 'a', before: 'b', after: 'c', node: 'judge' }] }), null);
  const many = (/** @type {number} */ n) => ({ ...STATES, states: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, label: `${i}` })), transitions: [{ from: 's0', to: 's1', change: 'same' }] });
  assert.ok('source' in /** @type {any} */ (statesDiagram(many(15))));
  assert.deepEqual(statesDiagram(many(16)), { omitted: 16 });
});
