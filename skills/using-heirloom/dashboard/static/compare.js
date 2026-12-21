// The Heirloom component compareView: how the feature behaves on the side shown, drawn by the
// comparison's kind.

import { SIDE_LABEL, beforeAfterValue, changeNote, chevron, codeHunk } from './components.js';
import { h, svgEl } from './dom.js';
import { redraw } from './judge.js';
import { main } from './page.js';
import { badge, callout, chip } from './seed.js';

/** @typedef {import('./dom.js').Child} Child */
/** @typedef {import('./judge.js').JudgeForm} JudgeForm */
/** @typedef {import('./components.js').Side} Side */

// ---------------------------------------------- CompareView

/**
 * Select the flow node a row of the view names; rows without one fall back to the view's node.
 * @param {JudgeForm} f
 * @param {any} c
 * @param {string} key
 * @param {string | undefined} node
 */
function selectRow(f, c, key, node) {
  f.row = key;
  const id = node ?? c.node;
  if (id && f.task.judge.flow.some((/** @type {any} */ n) => n.id === id)) f.node = id;
  redraw(f);
}

/**
 * Rows of a table showing one side: a label, the value and a note when it changed. Each row
 * selects the flow node behind it.
 * @param {JudgeForm} f
 * @param {any} c
 * @param {string} labelHead
 * @param {{ label: string, before: string | null, after: string | null, node?: string }[]} rows
 */
function sideTable(f, c, labelHead, rows) {
  const side = f.side;
  return h(
    'table',
    { class: 'hl-x-table hl-x-rows' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, labelHead), h('th', { scope: 'col' }, SIDE_LABEL[side]), h('td', {}))),
    h(
      'tbody',
      {},
      rows.map((r, i) => {
        const changed = r.before !== r.after;
        const key = `row:${i}`;
        return h(
          'tr',
          { class: f.row === key ? 'hl-x-row--sel' : undefined, 'data-key': key, onclick: () => selectRow(f, c, key, r.node) },
          h('th', { scope: 'row' }, r.label),
          h('td', { class: changed ? `hl-x-val hl-x-val--${side}` : 'hl-x-val' }, beforeAfterValue({ before: r.before, after: r.after, side })),
          h('td', { class: 'hl-x-note-cell' }, changed ? changeNote(side) : null),
        );
      }),
    ),
  );
}

/** @param {JudgeForm} f @param {any} c */
const compareTable = (f, c) => sideTable(f, c, '상황', c.rows.map((/** @type {any} */ r) => ({ label: r.situation, before: r.before, after: r.after, node: r.node })));

/** @param {JudgeForm} f @param {any} c */
const compareRecord = (f, c) => sideTable(f, c, '항목', c.fields.map((/** @type {any} */ x) => ({ label: x.name, before: x.before, after: x.after, node: x.node })));

/** @param {JudgeForm} f @param {any} c */
const compareCases = (f, c) =>
  h(
    'div',
    { class: 'hl-x-cases' },
    c.cases.map((/** @type {any} */ x, /** @type {number} */ i) => {
      const changed = x.before !== x.after;
      const key = `row:${i}`;
      return h(
        'div',
        { class: `hl-x-case${changed ? ` hl-x-case--${f.side}` : ''}${f.row === key ? ' hl-x-row--sel' : ''}`, 'data-key': key, onclick: () => selectRow(f, c, key, x.node) },
        h('div', { class: 'hl-x-case-head' }, h('strong', {}, x.title), changed ? changeNote(f.side) : null),
        h('div', { class: 'hl-x-case-value' }, beforeAfterValue({ before: x.before, after: x.after, side: f.side })),
      );
    }),
  );

/** @param {JudgeForm} f @param {any} c */
const compareText = (f, c) =>
  h('div', { class: `hl-x-case${c.before !== c.after ? ` hl-x-case--${f.side}` : ''}` }, h('div', { class: 'hl-x-case-value' }, beforeAfterValue({ before: c.before, after: c.after, side: f.side })));

const SEG_TONES = ['informative', 'positive', 'warning', 'critical', 'neutral'];

/** @param {number} v @param {string | undefined} unit */
const numText = (v, unit) => `${v.toLocaleString('ko-KR')}${unit ?? ''}`;

/** One side of a number line, with the boundaries that move marked. @param {JudgeForm} f @param {any} c */
function compareNumberline(f, c) {
  const side = f.side;
  const span = c.max - c.min || 1;
  /** @param {number} v */
  const at = (v) => ((Math.min(Math.max(v, c.min), c.max) - c.min) / span) * 100;
  const labels = [...new Set([...c.before, ...c.after].map((/** @type {any} */ s) => s.label))];
  /** @param {string} label */
  const tone = (label) => SEG_TONES[labels.indexOf(label) % SEG_TONES.length];
  const marks = c.marks ?? [];
  const ends = (/** @type {any[]} */ segs) => new Set(segs.map((s) => s.to).filter((v) => v < c.max && v > c.min));
  const mine = ends(c[side]);
  const other = ends(c[side === 'after' ? 'before' : 'after']);
  // Boundaries only this side has: where the range moves from (before) or to (after).
  const moved = new Set([...mine].filter((v) => !other.has(v)));
  let from = c.min;
  const bar = h(
    'div',
    { class: 'hl-x-bar' },
    c[side].map((/** @type {any} */ s) => {
      const w = Math.max(at(s.to) - at(from), 0);
      from = s.to;
      return h('div', { class: 'hl-x-seg', 'data-tone': tone(s.label), style: `width:${w}%`, title: s.label }, w >= 12 ? s.label : null);
    }),
    [...moved].map((v) => h('span', { class: `hl-x-edge-mark hl-x-edge-mark--${side}`, style: `left:${at(v)}%`, 'aria-hidden': 'true' })),
    marks.map((/** @type {any} */ m) => h('span', { class: 'hl-x-mark', style: `left:${at(m.at)}%`, 'aria-hidden': 'true' })),
  );
  // Ticks by importance; one too close to a placed tick is left out. An end of the axis stays
  // unless a tick sits on it, and a tick near an end starts past that end's label.
  const isEnd = (/** @type {number} */ v) => v <= c.min || v >= c.max;
  /** @type {{ v: number, label: string, strong: boolean }[]} */
  const wanted = [
    ...[...moved].map((v) => ({ v, label: numText(v, c.unit), strong: true })),
    ...marks.map((/** @type {any} */ m) => ({ v: m.at, label: `${m.label} ${numText(m.at, c.unit)}`, strong: true })),
    { v: c.min, label: numText(c.min, c.unit), strong: false },
    { v: c.max, label: numText(c.max, c.unit), strong: false },
    ...[...mine].filter((v) => !moved.has(v)).map((v) => ({ v, label: numText(v, c.unit), strong: false })),
  ];
  /** @type {{ v: number, label: string, strong: boolean }[]} */
  const ticks = [];
  for (const t of wanted) {
    const gap = (/** @type {{ v: number }} */ p) => Math.abs(at(p.v) - at(t.v));
    if (!ticks.some((p) => p.v === t.v || (isEnd(t.v) ? gap(p) === 0 : !isEnd(p.v) && gap(p) < 8))) ticks.push(t);
  }
  /** How far an end's label reaches, in em. @param {{ label: string }} e */
  const reach = (e) => {
    measure.font = `600 100px ${getComputedStyle(main).fontFamily}`;
    return measure.measureText(e.label).width / 100 + 0.8;
  };
  /** @param {{ v: number, label: string }} t */
  const tickPos = (t) => {
    if (t.v <= c.min) return 'left:0';
    if (t.v >= c.max) return 'right:0';
    const end = ticks.find((p) => isEnd(p.v) && Math.abs(at(p.v) - at(t.v)) < 8);
    if (!end) return `left:${at(t.v)}%;transform:translateX(-50%)`;
    return end.v <= c.min ? `left:max(${at(t.v)}%, ${reach(end)}em)` : `right:max(${100 - at(t.v)}%, ${reach(end)}em)`;
  };
  const axis = h(
    'div',
    { class: 'hl-x-axis' },
    ticks.map((t) =>
      h('span', { class: `hl-x-tick${t.strong ? ` hl-x-tick--strong hl-x-tick--${side}` : ''}`, style: tickPos(t) }, t.label),
    ),
  );
  const hl = c.highlight;
  return h(
    'div',
    { class: 'hl-stack' },
    h('div', { class: 'hl-x-bars' }, h('div', { class: 'hl-x-bar-row' }, bar), h('div', { class: 'hl-x-bar-row' }, axis)),
    h('div', { class: 'hl-x-legend' }, labels.map((l) => h('span', { class: 'hl-x-legend-item' }, h('span', { class: 'hl-x-swatch', 'data-tone': tone(l) }), l))),
    hl ? h('div', { class: `hl-x-callout hl-x-callout--${side}` }, h('b', {}, hl.label), h('span', {}, beforeAfterValue({ before: hl.before, after: hl.after, side }))) : null,
  );
}

/** @param {boolean | string} v */
const cellText = (v) => (v === true ? h('span', { class: 'hl-x-yes' }, '✓ 허용') : v === false ? h('span', { class: 'hl-x-no' }, '✗ 불가') : h('span', {}, v));

/** Who may do what on one side; cells that change are marked. @param {JudgeForm} f @param {any} c */
function compareMatrix(f, c) {
  const side = f.side;
  let changed = 0;
  const rows = c.rows.map((/** @type {any} */ r, /** @type {number} */ i) => {
    const key = `row:${i}`;
    return h(
      'tr',
      { class: f.row === key ? 'hl-x-row--sel' : undefined, 'data-key': key, onclick: () => selectRow(f, c, key, r.node) },
      h('th', { scope: 'row' }, r.label),
      r.cells.map((/** @type {[boolean | string, boolean | string]} */ [b, a]) => {
        if (b !== a) changed += 1;
        return h('td', { class: b === a ? undefined : `hl-x-cell--${side}` }, beforeAfterValue({ before: b, after: a, side, format: cellText }));
      }),
    );
  });
  return h(
    'div',
    { class: 'hl-stack' },
    h('div', { class: 'hl-x-scroll seed-scroll-fog' }, h('table', { class: 'hl-x-matrix' }, h('thead', {}, h('tr', {}, h('td', {}), c.cols.map((/** @type {string} */ col) => h('th', { scope: 'col' }, col)))), h('tbody', {}, rows))),
    h('div', { class: 'hl-x-legend' }, h('span', { class: 'hl-x-legend-item' }, h('span', { class: 'hl-x-swatch', 'data-tone': side === 'after' ? 'new' : 'chg' }), side === 'after' ? `바뀐 칸 ${changed}개` : `수정 후 달라지는 칸 ${changed}개`)),
  );
}

/** Transitions one side has, and how each is marked there. @type {Record<Side, Record<string, string>>} */
const TRANSITION_LABEL = {
  before: { same: '그대로인 전이', removed: '수정 후 사라지는 전이' },
  after: { same: '그대로인 전이', added: '새로 생긴 전이' },
};

const measure = /** @type {CanvasRenderingContext2D} */ (document.createElement('canvas').getContext('2d'));
/**
 * A state's name in lines no wider than `width` as the diagram draws it: broken at spaces, and a
 * word wider than that cut where it stops fitting.
 * @param {string} label @param {number} width
 */
function stateLines(label, width) {
  measure.font = `600 14px ${getComputedStyle(main).fontFamily}`;
  const fits = (/** @type {string} */ text) => measure.measureText(text).width <= width;
  /** @type {string[]} */
  const lines = [];
  for (const word of label.trim().split(/\s+/)) {
    const last = lines.at(-1);
    if (last !== undefined && fits(`${last} ${word}`)) {
      lines[lines.length - 1] = `${last} ${word}`;
      continue;
    }
    let line = '';
    for (const ch of word) {
      if (line && !fits(line + ch)) {
        lines.push(line);
        line = '';
      }
      line += ch;
    }
    lines.push(line);
  }
  return lines;
}

/** States in a row, in the given order; adjacent forward transitions straight, others as arcs. @param {JudgeForm} f @param {any} c */
function compareStates(f, c) {
  const side = f.side;
  /** @type {any[]} */
  const states = c.states;
  const idx = new Map(states.map((s, i) => [s.id, i]));
  const shown = side === 'after' ? ['same', 'added'] : ['same', 'removed'];
  /** @type {any[]} */
  const ts = c.transitions.filter((/** @type {any} */ t) => idx.has(t.from) && idx.has(t.to) && shown.includes(t.change));
  const W = Math.min(220, states.map((s) => [...s.label].length * 15 + 28).reduce((a, b) => Math.max(a, b), 112));
  // A name wider than the widest box goes on more lines, and every box grows to the most lines.
  const lines = states.map((s) => stateLines(s.label, W - 28));
  const LINE = 18;
  const H = 48 + (lines.map((l) => l.length).reduce((a, b) => Math.max(a, b)) - 1) * LINE;
  const GAP = 60;
  const PAD = 16;
  /** @param {any} t */
  const from = (t) => /** @type {number} */ (idx.get(t.from));
  /** @param {any} t */
  const to = (t) => /** @type {number} */ (idx.get(t.to));
  const straight = (/** @type {any} */ t) => to(t) === from(t) + 1;
  const up = ts.filter((t) => !straight(t) && to(t) > from(t));
  const down = ts.filter((t) => !straight(t) && to(t) <= from(t));
  /** @param {any} t */
  const lift = (t) => 26 + Math.max(Math.abs(to(t) - from(t)) - 1, 0) * 16 + (to(t) === from(t) ? 8 : 0);
  const topRoom = (up.length ? up.map(lift).reduce((a, b) => Math.max(a, b)) : 0) + 16;
  const bottomRoom = (down.length ? down.map(lift).reduce((a, b) => Math.max(a, b)) : 0) + 16;
  const y = topRoom;
  const width = PAD * 2 + states.length * W + (states.length - 1) * GAP;
  const height = topRoom + H + bottomRoom;
  /** @param {number} i */
  const left = (i) => PAD + i * (W + GAP);
  // Arc ends on the same side of a box are spread over its width.
  /** @type {Map<string, any[]>} */
  const ports = new Map();
  /** @param {number} i @param {string} edge @param {any} key */
  const claim = (i, edge, key) => {
    const k = `${i}:${edge}`;
    ports.set(k, [...(ports.get(k) ?? []), key]);
  };
  for (const t of up) {
    claim(from(t), 'top', [t, 'from']);
    claim(to(t), 'top', [t, 'to']);
  }
  for (const t of down) {
    claim(from(t), 'bottom', [t, 'from']);
    claim(to(t), 'bottom', [t, 'to']);
  }
  /** @param {number} i @param {string} edge @param {any} t @param {string} end */
  const portX = (i, edge, t, end) => {
    const list = ports.get(`${i}:${edge}`) ?? [];
    const k = list.findIndex(([x, e]) => x === t && e === end);
    const step = Math.min(22, (W - 24) / Math.max(list.length - 1, 1));
    return left(i) + W / 2 + (k - (list.length - 1) / 2) * step;
  };
  /** @param {any} t */
  const path = (t) => {
    if (straight(t)) return `M${left(from(t)) + W} ${y + H / 2} H${left(to(t)) - 3}`;
    const edge = to(t) > from(t) ? 'top' : 'bottom';
    const x1 = portX(from(t), edge, t, 'from');
    const x2 = portX(to(t), edge, t, 'to');
    const y0 = edge === 'top' ? y : y + H;
    const dy = (edge === 'top' ? -1 : 1) * lift(t) * 1.33;
    const tip = edge === 'top' ? -3 : 3;
    return `M${x1} ${y0} C${x1} ${y0 + dy}, ${x2} ${y0 + dy}, ${x2} ${y0 + tip}`;
  };
  const kinds = [...new Set(ts.map((t) => t.change))];
  const name = (/** @type {string} */ id) => states.find((s) => s.id === id)?.label ?? id;
  const svg = svgEl(
    'svg',
    {
      class: 'hl-x-states',
      role: 'img',
      viewBox: `0 0 ${width} ${height}`,
      width,
      height,
      'aria-label': `${SIDE_LABEL[side]} 상태 전이도. ${ts.map((t) => `${name(t.from)} → ${name(t.to)}${t.change === 'same' ? '' : ` (${TRANSITION_LABEL[side][t.change]})`}`).join(', ')}`,
    },
    svgEl('defs', {}, ...['same', 'added', 'removed'].map((k) => svgEl('marker', { id: `hl-x-arrowhead-${k}`, orient: 'auto', markerUnits: 'userSpaceOnUse', markerWidth: 10, markerHeight: 10, refX: 8, refY: 5 }, svgEl('path', { d: 'M0 0 L10 5 L0 10 Z', class: `hl-x-arrowhead hl-x-arrowhead--${k}` })))),
    ...ts.map((t) => svgEl('path', { d: path(t), class: `hl-x-edge hl-x-edge--${t.change}`, 'marker-end': `url(#hl-x-arrowhead-${t.change})` })),
    ...states.map((s, i) =>
      svgEl(
        'g',
        {},
        svgEl('rect', { x: left(i), y, width: W, height: H, rx: 10, class: `hl-x-st${s.end ? ' hl-x-st--end' : ''}` }),
        svgEl(
          'text',
          { x: left(i) + W / 2, y: y + H / 2 + 5 - ((lines[i].length - 1) * LINE) / 2, 'text-anchor': 'middle', class: 'hl-x-st-label' },
          ...(lines[i].length === 1 ? [s.label] : lines[i].map((line, k) => svgEl('tspan', { x: left(i) + W / 2, dy: k ? LINE : 0 }, line))),
        ),
      ),
    ),
  );
  return h(
    'div',
    { class: 'hl-stack' },
    h('div', { class: 'hl-x-scroll seed-scroll-fog' }, svg),
    h('div', { class: 'hl-x-legend' }, kinds.map((k) => h('span', { class: 'hl-x-legend-item' }, h('span', { class: `hl-x-line hl-x-line--${k}` }), TRANSITION_LABEL[side][k] ?? k))),
  );
}

/** One ordered list; before the change items that drop out are marked, after it how far each moved. @param {JudgeForm} f @param {any} c */
function compareRanking(f, c) {
  /** @type {string[]} */
  const before = c.before;
  /** @type {string[]} */
  const after = c.after;
  if (f.side === 'before') {
    return h('ol', { class: 'hl-x-rank' }, before.map((item, i) => h('li', {}, item, after.includes(item) ? (after.indexOf(item) === i ? null : chip('순위 바뀜', 'warning')) : chip('수정 후 빠짐', 'warning'))));
  }
  /** @param {string} item @param {number} i */
  const move = (item, i) => {
    const was = before.indexOf(item);
    if (was < 0) return chip('새로', 'positive');
    if (was === i) return null;
    return chip(was > i ? `▲ ${was - i}` : `▼ ${i - was}`, 'positive');
  };
  return h('ol', { class: 'hl-x-rank' }, after.map((item, i) => h('li', {}, item, move(item, i))));
}

/** One sequence; steps the other side lacks are marked. @param {JudgeForm} f @param {any} c */
function compareTimeline(f, c) {
  const side = f.side;
  /** @type {string[]} */
  const list = c[side];
  /** @type {string[]} */
  const other = c[side === 'after' ? 'before' : 'after'];
  return h(
    'div',
    { class: 'hl-x-seq' },
    list.map((item, i) => [i ? chevron() : null, h('span', { class: `hl-x-seq-item${other.includes(item) ? '' : ` hl-x-seq-item--${side}`}` }, item)]),
  );
}

/** @typedef {'table' | 'numberline' | 'matrix' | 'states' | 'cases' | 'record' | 'ranking' | 'timeline' | 'text'} CompareKind */

/** How each kind of comparison draws the side shown. @type {Record<CompareKind, (f: JudgeForm, c: any) => Child>} */
const COMPARE = {
  table: compareTable,
  numberline: compareNumberline,
  matrix: compareMatrix,
  states: compareStates,
  cases: compareCases,
  record: compareRecord,
  ranking: compareRanking,
  timeline: compareTimeline,
  text: compareText,
};

/**
 * @typedef {object} CompareViewProps
 * @property {JudgeForm} f
 * @property {any} compare the handoff's comparison; `type` names its kind
 */

/**
 * How the feature behaves on the side shown, drawn by the comparison's kind, and whether a probe
 * run backs it.
 * @param {CompareViewProps} p
 */
export function compareView({ f, compare: c }) {
  const draw = COMPARE[/** @type {CompareKind} */ (c?.type)];
  return codeHunk({
    title: '동작',
    head: c?.evidence ? badge('positive', '실행 확인') : badge('neutral', '에이전트 설명 · 실행으로 확인 안 됨'),
    body: h('div', { class: `hl-x-behave seed-scroll-fog${c?.evidence ? '' : ' hl-x-behave--claimed'}` }, draw ? draw(f, c) : callout('warning', `알 수 없는 형식: ${c?.type}`)),
  });
}
