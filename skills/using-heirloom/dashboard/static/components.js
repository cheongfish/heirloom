// Heirloom components, for what SEED has no recipe for: evidenceChip, beforeAfterValue, codeHunk,
// flowLane and judgmentBar. compareView is in compare.js.

import { SVG_NS, h, svgEl } from './dom.js';
import { NEEDS_TEXT, SPEC_CHOICE_HELP, SPEC_CHOICE_OPTIONS, VERDICT_OPTIONS, redraw, refreshChrome, verdictOf } from './judge.js';
import { badge, chip, fieldBlock, fold, radioGroup, textInput } from './seed.js';

/** @typedef {import('./dom.js').Child} Child */
/** @typedef {import('./judge.js').JudgeForm} JudgeForm */
/** @typedef {import('./judge.js').JudgedItem} JudgedItem */

/** @param {string[]} run */
export const commandText = (run) => run.map((a) => (/[\s"'$`\\]/.test(a) ? JSON.stringify(a) : a)).join(' ');

/** @param {any} run */
function outputBlock(run) {
  const tail = run.error ? `실행 못 함: ${run.error}` : run.timedOut ? '시간 초과' : run.exitCode !== 0 ? `종료 코드 ${run.exitCode}` : null;
  return h('div', { class: 'hl-stack-tight' }, h('pre', { class: 'hl-output' }, run.stdout || h('span', { class: 'hl-muted' }, '(출력 없음)')), tail ? h('span', { class: 'hl-muted hl-small' }, tail, run.stderr ? ` — ${run.stderr.slice(0, 300)}` : '') : null);
}

/** The chevron between flow nodes and modules. */
export const chevron = () => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'hl-x-chev');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 18 18');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.append(svgEl('path', { d: 'M6 3 L12 9 L6 15' }));
  return svg;
};

// ---------------------------------------------- EvidenceChip

/**
 * @typedef {object} EvidenceChipProps
 * @property {JudgeForm} f
 * @property {{ probe: string, text: string } | undefined} evidence the probe run a claim rests on
 * @property {string} key keeps the chip open across redraws
 */

/**
 * A probe run that backs a claim, folded under a chip "실행 확인 · <text>"; opened, the command
 * and its output at base and head.
 * @param {EvidenceChipProps} p
 */
export function evidenceChip({ f, evidence: ev, key }) {
  if (!ev) return null;
  const probe = f.task.judge.probes.find((/** @type {any} */ p) => p.id === ev.probe);
  return fold(
    {
      title: ev.text,
      prefix: badge('positive', '실행 확인'),
      open: f.openProbes.has(key),
      class: 'hl-x-evidence',
      ontoggle: (open) => void (open ? f.openProbes.add(key) : f.openProbes.delete(key)),
    },
    probe
      ? h(
          'div',
          { class: 'hl-stack-tight' },
          h('div', { class: 'hl-row' }, h('strong', {}, probe.title), probe.same ? badge('neutral', 'base와 같음') : null),
          h('code', { class: 'hl-command' }, commandText(probe.run)),
          h('div', { class: 'hl-compare' }, h('div', {}, h('span', { class: 'hl-muted hl-small' }, '변경 전'), outputBlock(probe.base)), h('div', {}, h('span', { class: 'hl-muted hl-small' }, '변경 후'), outputBlock(probe.head))),
        )
      : h('p', { class: 'hl-muted hl-small' }, `탐침 ${ev.probe}의 실행 기록을 찾지 못했습니다.`),
  );
}

// ---------------------------------------------- sides

/** @typedef {'before' | 'after'} Side */

/** Header of the column that shows one side. @type {Record<Side, string>} */
export const SIDE_LABEL = { before: '수정 전', after: '수정 후' };

// ---------------------------------------------- BeforeAfterValue

/**
 * The part of `before` and `after` that differs: the common head and tail are kept, the middle
 * is marked. `words` compares whole words (values people read), otherwise characters (code).
 * @param {string} before
 * @param {string} after
 * @param {Side} side which string to show
 * @param {boolean} [words]
 * @returns {Child[]}
 */
export function diffMarked(before, after, side, words = true) {
  const split = (/** @type {string} */ s) => (words ? s.split(/(\s+)/) : [...s]);
  const b = split(before);
  const a = split(after);
  let head = 0;
  while (head < b.length && head < a.length && b[head] === a[head]) head += 1;
  let tail = 0;
  while (tail < b.length - head && tail < a.length - head && b[b.length - 1 - tail] === a[a.length - 1 - tail]) tail += 1;
  const shown = side === 'after' ? a : b;
  const mid = shown.slice(head, shown.length - tail).join('');
  return [shown.slice(0, head).join(''), mid ? h('mark', { class: `hl-x-mk hl-x-mk--${side}` }, mid) : null, shown.slice(shown.length - tail).join('')];
}

/**
 * @typedef {object} BeforeAfterValueProps
 * @property {string | boolean | null} before
 * @property {string | boolean | null} after
 * @property {Side} side which value to show
 * @property {(v: string | boolean) => Child} [format] draws a value whole; without it a value is
 *   text, and the words that changed are marked
 */

/**
 * One side of a value that may have changed. Before the change, a changed value is marked as
 * one that will change; after it, the old value is struck through next to the new one.
 * @param {BeforeAfterValueProps} p
 */
export function beforeAfterValue({ before, after, side, format }) {
  /** @param {string | boolean | null} v */
  const show = (v) => (v === null ? h('span', { class: 'hl-muted' }, '없음') : format ? format(v) : String(v));
  if (before === after) return show(side === 'after' ? after : before);
  const marked = !format && before !== null && after !== null;
  if (side === 'before') return marked ? diffMarked(String(before), String(after), 'before') : show(before);
  return [before === null ? null : h('s', { class: 'hl-x-was' }, show(before)), marked ? diffMarked(String(before), String(after), 'after') : show(after)];
}

/** The note beside a changed row. @param {Side} side */
export const changeNote = (side) => h('span', { class: `hl-x-note hl-x-note--${side}` }, side === 'after' ? '바뀜' : '수정 후 달라짐');

// ---------------------------------------------- CodeHunk

/** A line Heirloom cut from the diff, with its head (`n`) and merge-base (`o`) numbers. @typedef {{ kind: 'ctx' | 'add' | 'del', text: string, n?: number, o?: number }} CodeLine */

/**
 * @typedef {object} CodeHunkProps
 * @property {Child} head where the code is; beside `title` on one row when there is one
 * @property {string} [title]
 * @property {Child} body the lines: diffLines, sideLines or codeRows
 * @property {Child} [foot] prose under the lines
 */

/**
 * A code box: its head, the lines, and prose under them.
 * @param {CodeHunkProps} p
 */
export const codeHunk = ({ head, title, body, foot }) =>
  h(
    'div',
    { class: 'hl-x-code' },
    title ? h('div', { class: 'hl-x-code-head hl-x-code-head-row' }, h('span', { class: 'hl-x-code-title' }, title), head) : h('div', { class: 'hl-x-code-head' }, head),
    body,
    foot ? h('div', { class: 'hl-x-code-foot' }, h('div', { class: 'hl-x-prose' }, foot)) : null,
  );

/** The lines of a code box, scrolling sideways. @param {Child} rows */
export const codeRows = (rows) => h('div', { class: 'hl-x-code-body seed-scroll-fog' }, rows);

/** @param {Child} n @param {Child} text @param {string} [sign] */
const codeLine = (n, text, sign) => [h('span', { class: 'hl-x-ln-n', 'aria-hidden': 'true' }, n), sign === undefined ? null : h('span', { class: 'hl-x-ln-sign', 'aria-hidden': 'true' }, sign), h('span', {}, text)];

/**
 * Lines as Heirloom cut them from the diff: context, added and deleted lines, with the head line
 * number when there is one.
 * @param {CodeLine[]} lines
 * @param {number} [omitted] lines left out after these
 */
export const diffLines = (lines, omitted = 0) =>
  codeRows([
    lines.length
      ? lines.map((l) => h('div', { class: `hl-x-ln hl-x-ln--${l.kind}` }, codeLine(l.n ?? '', l.text, l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' ')))
      : h('div', { class: 'hl-x-ln hl-muted' }, '(표시할 줄 없음)'),
    omitted ? h('div', { class: 'hl-x-ln hl-muted' }, `(이하 ${omitted}줄 생략)`) : null,
  ]);

/**
 * One side of the lines: before the change the context and deleted lines with their merge-base
 * numbers, after it the context and added lines with their head numbers. A changed line is marked
 * inside, against the line it replaced.
 * @param {CodeLine[]} code
 * @param {Side} side
 */
export function sideLines(code, side) {
  const mine = side === 'after' ? 'add' : 'del';
  // A run of deleted lines followed by added lines pairs them up in order.
  /** @type {Map<number, string>} */
  const partner = new Map();
  for (let i = 0; i < code.length; ) {
    if (code[i].kind === 'ctx') {
      i += 1;
      continue;
    }
    const dels = [];
    const adds = [];
    while (i < code.length && code[i].kind === 'del') dels.push(i++);
    while (i < code.length && code[i].kind === 'add') adds.push(i++);
    for (let k = 0; k < Math.min(dels.length, adds.length); k += 1) {
      partner.set(dels[k], code[adds[k]].text);
      partner.set(adds[k], code[dels[k]].text);
    }
  }
  const lines = code.map((l, i) => ({ ...l, i })).filter((l) => l.kind === 'ctx' || l.kind === mine);
  if (!lines.length) return codeRows(h('div', { class: 'hl-x-ln hl-muted' }, side === 'before' ? '(수정 전에는 없던 코드)' : '(수정 후에는 없는 코드)'));
  return codeRows(
    lines.map((l) => {
      const other = partner.get(l.i);
      const text = l.kind === 'ctx' || other === undefined ? l.text : side === 'after' ? diffMarked(other, l.text, 'after', false) : diffMarked(l.text, other, 'before', false);
      return h('div', { class: `hl-x-ln${l.kind === 'ctx' ? '' : ` hl-x-ln--${side}`}` }, codeLine((side === 'after' ? l.n : l.o) ?? '', text));
    }),
  );
}

// ---------------------------------------------- FlowLane

/** A right arrow between a before and an after value. */
const arrow = () => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'hl-x-arrow');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 18 10');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '10');
  svg.append(svgEl('path', { d: 'M1 5 H16 M12 1 L16 5 L12 9' }));
  return svg;
};

/**
 * @typedef {object} FlowLaneProps
 * @property {any[]} flow the flow nodes; `module` is the index of the module holding one
 * @property {{ modules: any[], notes: string[] }} lanes
 * @property {Side} side
 * @property {string | null} selected the node whose code is shown
 * @property {(id: string) => void} onselect
 */

/**
 * The modules in order, each holding its flow nodes; nodes no module holds come last. A module
 * whose responsibility changed shows how.
 * @param {FlowLaneProps} p
 */
export function flowLane({ flow, lanes, side, selected, onselect }) {
  const modules = lanes.modules;
  /** @param {any} n */
  const nodeButton = (n) =>
    h(
      'button',
      {
        type: 'button',
        class: `hl-x-node${n.changed ? ` hl-x-node--changed hl-x-node--${side}` : ''}`,
        'aria-pressed': String(n.id === selected),
        'data-key': `node:${n.id}`,
        onclick: () => onselect(n.id),
      },
      h('b', {}, n.label),
      n.symbol ? h('span', { class: 'hl-x-fn' }, n.symbol) : null,
      n.changed ? h('span', { class: 'hl-x-tag' }, '바뀜') : null,
    );
  const groups = modules.map((/** @type {any} */ m, /** @type {number} */ i) => ({ m, nodes: flow.filter((n) => n.module === i) }));
  const loose = flow.filter((n) => !(n.module >= 0 && n.module < modules.length));
  /** @type {Child[]} */
  const parts = groups.map(({ m, nodes }) =>
    h(
      'div',
      { class: `hl-x-lane${m.changed || m.delta?.length ? ` hl-x-lane--changed hl-x-lane--${side}` : ''}` },
      h('div', { class: 'hl-x-lane-head' }, h('b', {}, m.name), h('span', { class: 'hl-muted' }, m.role), (m.delta ?? []).map(deltaLine)),
      nodes.length ? h('div', { class: 'hl-x-lane-nodes' }, nodes.map(nodeButton)) : null,
    ),
  );
  if (loose.length) parts.push(h('div', { class: 'hl-x-lane hl-x-lane--loose' }, h('div', { class: 'hl-x-lane-nodes' }, loose.map(nodeButton))));
  return h(
    'div',
    { class: 'hl-stack-tight' },
    h('div', { class: 'hl-x-lanes seed-scroll-fog' }, parts.map((p, i) => [i ? chevron() : null, p])),
    lanes.notes.length ? h('div', { class: 'hl-x-chips' }, lanes.notes.map((n) => chip(n))) : null,
  );
}

/** @param {{ subject?: string, before?: string, after: string }} d */
const deltaLine = (d) =>
  h(
    'span',
    { class: 'hl-x-delta-line' },
    d.subject ? h('b', {}, d.subject) : null,
    d.before ? [h('s', { class: 'hl-muted' }, d.before), arrow(), h('b', {}, d.after)] : h('span', {}, d.after),
  );

/**
 * @typedef {object} JudgmentBarProps
 * @property {JudgeForm} f
 * @property {JudgedItem} item the step or unexplained change judged
 */

/**
 * The bar under one item: which item it is, its verdict pills, and the text and spec fields
 * the verdict needs. It stays at the bottom of the panel while the item is taller than it.
 * @param {JudgmentBarProps} p
 */
export function judgmentBar({ f, item }) {
  const list = item.kind === 'step' ? f.task.judge.steps : f.task.judge.unexplained;
  const at = `${list.findIndex((/** @type {any} */ x) => x.id === item.id) + 1}/${list.length}`;
  const what = h(
    'div',
    { class: 'hl-x-judge-what' },
    h('span', { class: 'hl-x-judge-at' }, item.kind === 'step' ? `단계 ${at}` : `설명 안 된 줄 ${at}`),
    h('span', { class: 'hl-x-judge-title', title: item.data.title }, item.data.title),
  );
  const carried = item.data.carried;
  const v = verdictOf(f, item);
  const options = VERDICT_OPTIONS[item.kind];
  // In require mode a step whose line was missed cannot be 이해함.
  const barred = f.task.judge.pathCheck?.mode === 'require' && item.data.pathCheck?.hit === false ? 'understood' : null;
  const pills = h(
    'div',
    { class: 'hl-x-pills', role: 'group', 'aria-label': `${item.data.title} 판정` },
    options.map(([value, label, tone]) =>
      h(
        'button',
        {
          type: 'button',
          class: `hl-x-pill hl-x-pill--${tone}`,
          'aria-pressed': String(v === value),
          'data-key': `pill:${item.id}:${value}`,
          disabled: Boolean(carried) || f.busy || value === barred,
          title: value === barred ? '줄 짚기가 틀린 단계는 이해함을 고를 수 없습니다' : undefined,
          onclick: () => {
            f.verdicts.set(item.id, value);
            f.dirty = true;
            redraw(f);
          },
        },
        label,
      ),
    ),
    carried ? badge('neutral', '이전 판정 유지') : null,
  );
  /** @param {Child} [fields] */
  const bar = (fields) => h('div', { class: 'hl-x-judge' }, h('div', { class: 'hl-x-judge-row' }, what, h('div', { class: 'hl-x-judge-act' }, pills, h('div', { class: 'hl-x-jump' }, f.el.jump))), fields);
  if (carried || !v) return bar();
  const optional = item.kind === 'unexplained' && v === 'ask';
  const textLabel = v === 'revert' ? '되돌리는 이유' : optional ? '에이전트에게 물어볼 내용 (선택)' : '에이전트에게 물어볼 내용';
  const text = NEEDS_TEXT.has(v) || optional
    ? fieldBlock(textLabel, textInput({ value: f.reasons.get(item.id) ?? '', multiline: true, label: textLabel, oninput: (x) => { f.reasons.set(item.id, x); f.dirty = true; refreshChrome(f); } }))
    : null;
  let spec = null;
  if (item.kind === 'step' && v === 'revert' && item.data.citesSpec) {
    spec = fieldBlock(
      'spec 처리',
      radioGroup({
        label: 'spec 처리',
        name: `spec-${item.id}`,
        options: SPEC_CHOICE_OPTIONS,
        help: SPEC_CHOICE_HELP,
        value: f.specChoices.get(item.id) ?? null,
        onchange: (x) => {
          f.specChoices.set(item.id, x);
          f.dirty = true;
          refreshChrome(f);
        },
      }),
    );
  }
  return bar(text || spec ? h('div', { class: 'hl-stack' }, text, spec) : null);
}
