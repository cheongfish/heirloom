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

const SEG_TONES = ['informative', 'positive', 'warning', 'neutral', 'critical'];

/**
 * Keep tick labels from overlapping at any width: each takes the first row with room for it,
 * those first in the list first.
 * @param {HTMLElement} axis @param {HTMLElement[]} labels
 */
function stackTicks(axis, labels) {
  const ROW = 24;
  const GAP = 6;
  /** @type {{ left: number, right: number }[][]} */
  const rows = [];
  for (const label of labels) {
    const { left, right } = label.getBoundingClientRect();
    let k = 0;
    while (rows[k]?.some((p) => left < p.right + GAP && p.left < right + GAP)) k += 1;
    (rows[k] ??= []).push({ left, right });
    label.style.top = `${k * ROW}px`;
  }
  axis.style.height = `${Math.max(rows.length, 1) * ROW + 2}px`;
}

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
  const gone = [...other].filter((v) => !mine.has(v));
  let from = c.min;
  const segs = c[side].map((/** @type {any} */ s) => {
    const w = Math.max(at(s.to) - at(from), 0);
    from = s.to;
    return { label: s.label, width: `width:${w}%`, named: w >= 12 };
  });
  // After the change, one boundary that moved is drawn as an arrow from where it was.
  const [was, now] = side === 'after' && gone.length === 1 && moved.size === 1 ? [at(gone[0]), at([...moved][0])] : [0, 0];
  const line = h(
    'div',
    { class: 'hl-x-line-track' },
    segs.map((/** @type {any} */ s) => h('div', { class: 'hl-x-seg', 'data-tone': tone(s.label), style: s.width, title: s.label })),
    marks.map((/** @type {any} */ m) => h('span', { class: 'hl-x-mark', style: `left:${at(m.at)}%`, 'aria-hidden': 'true' })),
    side === 'after' ? gone.map((v) => h('span', { class: 'hl-x-edge-was', style: `left:${at(v)}%`, 'aria-hidden': 'true' })) : null,
    Math.abs(now - was) >= 4 ? h('span', { class: `hl-x-shift${now < was ? ' hl-x-shift--back' : ''}`, style: `left:${Math.min(was, now)}%;width:${Math.abs(now - was)}%`, 'aria-hidden': 'true' }) : null,
    [...moved].map((v) => h('span', { class: `hl-x-edge-mark hl-x-edge-mark--${side}`, style: `left:${at(v)}%`, 'aria-hidden': 'true' })),
  );
  // Ticks by importance; one too close to a placed tick is left out. An end of the axis stays
  // unless a tick sits on it, and a tick near an end starts past that end's label.
  const isEnd = (/** @type {number} */ v) => v <= c.min || v >= c.max;
  /** @type {{ v: number, label: string, strong: boolean, was?: boolean, mark?: boolean }[]} */
  const wanted = [
    ...[...moved].map((v) => ({ v, label: numText(v, c.unit), strong: true })),
    ...marks.map((/** @type {any} */ m) => ({ v: m.at, label: `${m.label} ${numText(m.at, c.unit)}`, strong: true, mark: true })),
    { v: c.min, label: numText(c.min, c.unit), strong: false },
    { v: c.max, label: numText(c.max, c.unit), strong: false },
    ...[...mine].filter((v) => !moved.has(v)).map((v) => ({ v, label: numText(v, c.unit), strong: false })),
    ...(side === 'after' ? gone.map((v) => ({ v, label: numText(v, c.unit), strong: false, was: true })) : []),
  ];
  /** @type {{ v: number, label: string, strong: boolean, was?: boolean, mark?: boolean }[]} */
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
  // The ends of the axis keep the first row, and marks are the first to leave it.
  const rank = (/** @type {{ v: number, mark?: boolean }} */ t) => (isEnd(t.v) ? 0 : t.mark ? 2 : 1);
  const tickLabels = [...ticks]
    .sort((a, b) => rank(a) - rank(b))
    .map((t) => h(t.was ? 's' : 'span', { class: `hl-x-tick${t.strong ? ' hl-x-tick--strong' : ''}${t.strong && !t.mark ? ` hl-x-tick--${side}` : ''}`, style: tickPos(t) }, t.label));
  const axis = h('div', { class: 'hl-x-axis' }, tickLabels);
  new ResizeObserver(() => stackTicks(axis, tickLabels)).observe(axis);
  const hl = c.highlight;
  return h(
    'div',
    { class: 'hl-stack' },
    h(
      'div',
      { class: 'hl-x-numberline' },
      h('div', { class: 'hl-x-seg-names' }, segs.map((/** @type {any} */ s) => h('div', { class: 'hl-x-seg-name', 'data-tone': tone(s.label), style: s.width }, s.named ? s.label : null))),
      line,
      axis,
    ),
    // Only a range too narrow for its name needs the legend.
    segs.every((/** @type {any} */ s) => s.named)
      ? null
      : h('div', { class: 'hl-x-legend' }, [...new Set(segs.map((/** @type {any} */ s) => s.label))].map((l) => h('span', { class: 'hl-x-legend-item' }, h('span', { class: 'hl-x-swatch hl-x-swatch--line', 'data-tone': tone(l) }), l))),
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

/** A state whose every way in the change removed. */
const CUT_LABEL = '들어오는 전이가 없어진 상태';

const measure = /** @type {CanvasRenderingContext2D} */ (document.createElement('canvas').getContext('2d'));
/**
 * A state's name in lines no wider than `width` as the diagram draws it: broken at spaces, and a
 * word wider than that cut where it stops fitting.
 * @param {string} label @param {number} width
 */
function stateLines(label, width) {
  measure.font = `600 16px ${getComputedStyle(main).fontFamily}`;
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

/**
 * States from top to bottom, in the given order: transitions to the next state straight down, the
 * others on lanes to the right (forward) or left (back) of the boxes. After the change, a state
 * nothing leads to any more is faded.
 * @param {JudgeForm} f @param {any} c
 */
function compareStates(f, c) {
  const side = f.side;
  /** @type {any[]} */
  const states = c.states;
  const idx = new Map(states.map((s, i) => [s.id, i]));
  const shown = side === 'after' ? ['same', 'added'] : ['same', 'removed'];
  /** @type {any[]} */
  const ts = c.transitions.filter((/** @type {any} */ t) => idx.has(t.from) && idx.has(t.to) && shown.includes(t.change));
  const W = Math.min(240, states.map((s) => [...s.label].length * 17 + 40).reduce((a, b) => Math.max(a, b), 168));
  // A name wider than the widest box goes on more lines, and every box grows to the most lines.
  const lines = states.map((s) => stateLines(s.label, W - 40));
  const LINE = 21;
  // Many states: lower boxes, closer together, so that the column stays short.
  const many = states.length > 6;
  const H = (many ? 44 : 52) + (lines.map((l) => l.length).reduce((a, b) => Math.max(a, b)) - 1) * LINE;
  const GAP = many ? 32 : 36;
  const PAD = 2;
  /** @param {any} t */
  const from = (t) => /** @type {number} */ (idx.get(t.from));
  /** @param {any} t */
  const to = (t) => /** @type {number} */ (idx.get(t.to));
  const straight = (/** @type {any} */ t) => to(t) === from(t) + 1;
  const forward = ts.filter((t) => !straight(t) && to(t) > from(t));
  const back = ts.filter((t) => !straight(t) && to(t) <= from(t));
  /** The lane of each transition that is not straight, 0 nearest the boxes. @type {Map<any, number>} */
  const lanes = new Map();
  for (const list of [forward, back]) {
    /** @type {[number, number][][]} */
    const taken = [];
    const reach = (/** @type {any} */ t) => Math.abs(to(t) - from(t));
    for (const t of [...list].sort((a, b) => reach(a) - reach(b))) {
      const lo = Math.min(from(t), to(t));
      const hi = Math.max(from(t), to(t));
      let k = 0;
      while (taken[k]?.some(([a, b]) => a < hi && lo < b)) k += 1;
      (taken[k] ??= []).push([lo, hi]);
      lanes.set(t, k);
    }
  }
  /** @param {any} t */
  const lift = (t) => 36 + /** @type {number} */ (lanes.get(t)) * 22;
  /** @param {any[]} list */
  const room = (list) => (list.length ? list.map(lift).reduce((a, b) => Math.max(a, b)) + 2 : 0) + PAD;
  const x = room(back);
  const width = x + W + room(forward);
  const height = PAD * 2 + states.length * H + (states.length - 1) * GAP;
  /** @param {number} i */
  const top = (i) => PAD + i * (H + GAP);
  // Line ends on the same side of a box are spread over its height, in an order that keeps lines
  // from crossing: those going up first, nearest lane outermost, then those going down.
  /** @type {Map<string, [any, string][]>} */
  const ports = new Map();
  for (const [edge, list] of /** @type {[string, any[]][]} */ ([['right', forward], ['left', back]]))
    for (const t of list)
      for (const [end, i] of /** @type {[string, number][]} */ ([['from', from(t)], ['to', to(t)]])) {
        const k = `${i}:${edge}`;
        ports.set(k, [...(ports.get(k) ?? []), [t, end]]);
      }
  /** @param {number} i @param {[any, string]} port */
  const portOrder = (i, [t]) => {
    const far = from(t) === i ? to(t) : from(t);
    const lane = /** @type {number} */ (lanes.get(t)) + 1;
    return far < i ? lane - 1000 : far > i ? 1000 - lane : 0;
  };
  for (const [k, list] of ports) list.sort((a, b) => portOrder(Number.parseInt(k, 10), a) - portOrder(Number.parseInt(k, 10), b));
  /** @param {number} i @param {string} edge @param {any} t @param {string} end */
  const portY = (i, edge, t, end) => {
    const list = ports.get(`${i}:${edge}`) ?? [];
    const k = list.findIndex(([p, e]) => p === t && e === end);
    const step = Math.min(24, (H - 20) / Math.max(list.length - 1, 1));
    return top(i) + H / 2 + (k - (list.length - 1) / 2) * step;
  };
  /** @param {any} t */
  const path = (t) => {
    if (straight(t)) return `M${x + W / 2} ${top(from(t)) + H} V${top(to(t)) - 3}`;
    const edge = to(t) > from(t) ? 'right' : 'left';
    const y1 = portY(from(t), edge, t, 'from');
    const y2 = portY(to(t), edge, t, 'to');
    const out = edge === 'right' ? 1 : -1;
    const x0 = edge === 'right' ? x + W : x;
    const lane = x0 + out * lift(t);
    const dir = Math.sign(y2 - y1);
    const r = Math.min(12, Math.abs(y2 - y1) / 2);
    return `M${x0} ${y1} H${lane - out * r} Q${lane} ${y1} ${lane} ${y1 + dir * r} V${y2 - dir * r} Q${lane} ${y2} ${lane - out * r} ${y2} H${x0 + out * 3}`;
  };
  const kinds = [...new Set(ts.map((t) => t.change))];
  /** @param {any[]} list @param {string} id */
  const entered = (list, id) => list.some((t) => t.to === id && t.from !== id);
  const cut = new Set(side === 'after' ? states.filter((s) => entered(c.transitions, s.id) && !entered(ts, s.id)).map((s) => s.id) : []);
  const name = (/** @type {string} */ id) => states.find((s) => s.id === id)?.label ?? id;
  const svg = svgEl(
    'svg',
    {
      class: 'hl-x-states',
      role: 'img',
      viewBox: `0 0 ${width} ${height}`,
      width,
      height,
      'aria-label': `${SIDE_LABEL[side]} 상태 전이도. ${ts.map((t) => `${name(t.from)} → ${name(t.to)}${t.change === 'same' ? '' : ` (${TRANSITION_LABEL[side][t.change]})`}`).join(', ')}${cut.size ? `. ${CUT_LABEL}: ${[...cut].map(name).join(', ')}` : ''}`,
    },
    svgEl('defs', {}, ...['same', 'added', 'removed'].map((k) => svgEl('marker', { id: `hl-x-arrowhead-${k}`, orient: 'auto', markerUnits: 'userSpaceOnUse', markerWidth: 12, markerHeight: 12, refX: 9, refY: 6 }, svgEl('path', { d: 'M0 0 L12 6 L0 12 Z', class: `hl-x-arrowhead hl-x-arrowhead--${k}` })))),
    ...ts.map((t) => svgEl('path', { d: path(t), class: `hl-x-edge hl-x-edge--${t.change}`, 'marker-end': `url(#hl-x-arrowhead-${t.change})` })),
    ...states.map((s, i) =>
      svgEl(
        'g',
        cut.has(s.id) ? { class: 'hl-x-st-cut' } : {},
        svgEl('rect', { x, y: top(i), width: W, height: H, rx: 12, class: `hl-x-st${s.end ? ' hl-x-st--end' : ''}` }),
        svgEl(
          'text',
          { x: x + W / 2, y: top(i) + H / 2 + 6 - ((lines[i].length - 1) * LINE) / 2, 'text-anchor': 'middle', class: 'hl-x-st-label' },
          ...(lines[i].length === 1 ? [s.label] : lines[i].map((line, k) => svgEl('tspan', { x: x + W / 2, dy: k ? LINE : 0 }, line))),
        ),
      ),
    ),
  );
  // With many lanes it shrinks to the card, down to where its names are still easy to read; then it scrolls.
  svg.style.minWidth = `${Math.round(width * 0.75)}px`;
  return h(
    'div',
    { class: 'hl-x-states-view' },
    h('div', { class: 'hl-x-scroll seed-scroll-fog' }, svg),
    h('div', { class: 'hl-x-legend' }, kinds.map((k) => h('span', { class: 'hl-x-legend-item' }, h('span', { class: `hl-x-line hl-x-line--${k}` }), TRANSITION_LABEL[side][k] ?? k)), cut.size ? h('span', { class: 'hl-x-legend-item' }, h('span', { class: 'hl-x-swatch hl-x-swatch--cut' }), CUT_LABEL) : null),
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
