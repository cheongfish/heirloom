// The judgment screen's frame: the form, its tabs, progress, save, and discard.

import { post } from './api.js';
import { SVG_NS, h, replace, svgEl } from './dom.js';
import { clearBanner, loadTask, notify, showBanner, showError, state } from './page.js';
import { BUTTON, TABS, badge, button, confirmDialog, fold, positionIndicator, showTab, tabPanel, tabTrigger } from './seed.js';
import { attentionCount, headRow, navTitle } from './task-info.js';

/** @typedef {import('./dom.js').Child} Child */
/** @typedef {import('./api.js').ApiError} ApiError */

/** What the spec becomes when a reverted step cites it. @type {[string, string][]} */
export const SPEC_CHOICE_OPTIONS = [['spec-wrong', 'spec이 틀렸다'], ['defer', '미룬다'], ['snapshot', 'spec은 스냅샷']];
/** @type {Record<string, string>} */
export const SPEC_CHOICE_HELP = {
  'spec-wrong': '원래 하면 안 되는 동작입니다. 에이전트가 spec의 인용한 줄을 고치거나 지우고 "거절: <이유>"를 남깁니다. 줄이 그대로면 다시 인계할 수 없습니다.',
  defer: '맞는 동작이지만 이번에는 하지 않습니다. 에이전트가 인용한 줄에 "보류: <후속 이슈>"를 표시합니다. 줄이 그대로면 다시 인계할 수 없습니다.',
  snapshot: 'spec을 고치지 않습니다. PR 본문에 "spec의 이 부분은 구현하지 않음"이 남습니다.',
};
/** The spec's lifetime once everything is accepted. @type {[string, string][]} */
export const AFTER_MERGE_OPTIONS = [['delete', '삭제'], ['archive', '보관'], ['keep', '유지']];
/** @type {Record<string, string>} */
export const AFTER_MERGE_HELP = {
  delete: 'git 이력과 PR에 남습니다. 오래 남길 내용은 테스트, PR 본문, 결정 기록이 맡습니다.',
  archive: '`docs/specs/archive/`로 옮깁니다. 과거 기록으로 읽힙니다.',
  keep: '그 자리에 둡니다. 저장소의 기준 문서로 계속 씁니다. 소유자를 적으면 PR 본문에 남습니다.',
};

/** @typedef {'compare' | 'steps' | 'decision' | 'info'} ExplainTab */

/** The explanation screen's sections, in reading order (prev/next walk them). @type {[ExplainTab, string][]} */
const EXPLAIN_TABS = [
  ['compare', '수정 전·후'],
  ['steps', '이해 점검'],
  ['decision', '결정 기록'],
];

/** Sections that became part of another tab, for links made before they were merged. @type {Record<string, ExplainTab>} */
const MERGED_TABS = { flow: 'compare', lanes: 'compare', extra: 'steps' };

/** Every tab's label: the sections, then 작업 정보 outside their order. */
const TAB_LABEL = /** @type {Record<ExplainTab, string>} */ ({ ...Object.fromEntries(EXPLAIN_TABS), info: '작업 정보' });

/** Verdicts per item kind as the server takes them, with their label and pill tone. @type {Record<'step' | 'unexplained', [string, string, string][]>} */
export const VERDICT_OPTIONS = {
  step: [['understood', '이해함', 'ok'], ['question', '질문 있음', 'ask'], ['revert', '되돌림', 'back']],
  unexplained: [['checked', '확인함', 'ok'], ['ask', '설명 요청', 'ask']],
};
/** @type {Record<string, string>} */
export const VERDICT_LABEL = { understood: '이해함', question: '질문 있음', revert: '되돌림', checked: '확인함', ask: '설명 요청', split: '분리' };
export const ACCEPTING = new Set(['understood', 'checked']);
/** Verdicts whose text is required. */
export const NEEDS_TEXT = new Set(['question', 'revert']);

/**
 * @typedef {object} JudgeForm
 * @property {any} task
 * @property {ExplainTab} tab
 * @property {'before' | 'after'} side the code shown in 수정 전·후: before or after the change
 * @property {string | null} node selected flow node
 * @property {string | null} row selected row of the behavior view
 * @property {number} step item shown in 이해 점검: a step, then the unexplained changes
 * @property {Map<string, string>} verdicts
 * @property {Map<string, string>} reasons
 * @property {Map<string, string>} specChoices what the spec becomes, per reverted step citing it
 * @property {Map<string, boolean>} keeps whether each proposed decision is kept in the repository
 * @property {Map<string, boolean>} retires whether each record proposed for removal is removed
 * @property {Map<string, boolean>} discussions whether each discussion decision is confirmed
 * @property {string} afterMerge the spec's lifetime when everything is accepted
 * @property {string} owner who owns a kept spec
 * @property {Set<string>} openProbes evidence opened on the screen
 * @property {{ nav: HTMLElement, tabs: HTMLElement, tabIndicator: HTMLElement, panels: Record<ExplainTab, HTMLElement>, scroller: HTMLElement, prev: HTMLButtonElement, next: HTMLButtonElement, jump: HTMLButtonElement, save: HTMLButtonElement, saveWrap: HTMLElement, saveHelp: HTMLElement, saveWhy: HTMLElement, stepnav: HTMLElement | null }} el
 * @property {boolean} dirty
 * @property {boolean} busy
 */



// ---------------------------------------------- judged items

/**
 * @typedef {object} JudgedItem
 * @property {string} id
 * @property {'step' | 'unexplained'} kind
 * @property {any} data
 */

/** Every step and unexplained change, in screen order. @param {JudgeForm} f @returns {JudgedItem[]} */
export const allItems = (f) => [
  ...f.task.judge.steps.map((/** @type {any} */ s) => ({ id: s.id, kind: /** @type {const} */ ('step'), data: s })),
  ...f.task.judge.unexplained.map((/** @type {any} */ u) => ({ id: u.id, kind: /** @type {const} */ ('unexplained'), data: u })),
];

/** What still keeps one item from being saved, or null when it is complete. @param {JudgeForm} f @param {JudgedItem} item */
function itemMissing(f, item) {
  if (item.data.carried) return null;
  if (item.data.pathCheck === null) return 'pick';
  const v = f.verdicts.get(item.id);
  if (!v) return 'verdict';
  if (NEEDS_TEXT.has(v) && !f.reasons.get(item.id)?.trim()) return 'text';
  if (item.kind === 'step' && v === 'revert' && item.data.citesSpec && !f.specChoices.has(item.id)) return 'spec';
  return null;
}

/** The verdict shown for an item: chosen here, or carried from the last round. @param {JudgeForm} f @param {JudgedItem} item */
export const verdictOf = (f, item) => (item.data.carried ? item.data.carried.verdict : f.verdicts.get(item.id) ?? null);

/** @param {JudgeForm} f @returns {'accepted' | 'asked' | 'returned'} */
function outcomeOf(f) {
  const vs = allItems(f).map((i) => verdictOf(f, i)).filter((v) => v !== null);
  if (vs.includes('revert')) return 'returned';
  return vs.some((v) => !ACCEPTING.has(v)) ? 'asked' : 'accepted';
}

/** Whether nothing chosen so far keeps the work from being accepted. @param {JudgeForm} f */
export const mayAccept = (f) => outcomeOf(f) === 'accepted';

/**
 * The buttons that pick a step, then after a divider the changed lines no step explains.
 * @param {JudgeForm} f
 */
export function drawStepNav(f) {
  const nav = f.el.stepnav;
  if (!nav) return;
  /** @type {Record<string, string>} */
  const tone = { understood: 'ok', question: 'ask', revert: 'back', checked: 'ok', ask: 'ask' };
  const items = allItems(f);
  const shown = JSON.stringify([f.step, items.map((item) => [verdictOf(f, item), !itemMissing(f, item)])]);
  if (nav.dataset.shown === shown) return;
  nav.dataset.shown = shown;
  const steps = f.task.judge.steps.length;
  /** @param {JudgedItem} item @param {number} i */
  const button = (item, i) => {
    const v = verdictOf(f, item);
    const done = !itemMissing(f, item);
    const step = item.kind === 'step';
    const name = step ? `${i + 1}단계` : `설명 안 된 줄 ${i - steps + 1}`;
    return h(
      'button',
      {
        type: 'button',
        class: `hl-x-stepbtn${step ? '' : ' hl-x-stepbtn--extra'}${v ? ` hl-x-stepbtn--${tone[v]}` : ''}`,
        'aria-current': i === f.step ? 'step' : 'false',
        'aria-label': `${name}${v ? ` ${VERDICT_LABEL[v]}` : ''}`,
        'data-key': `stepnav:${i}`,
        onclick: () => { f.step = i; redraw(f); },
      },
      ACCEPTING.has(v ?? '') && done ? '✓' : step ? String(i + 1) : `!${i - steps + 1}`,
    );
  };
  replace(
    nav,
    items.slice(0, steps).map(button),
    items.length > steps ? [h('span', { class: 'hl-x-stepnav-sep', 'aria-hidden': 'true' }), h('span', { class: 'hl-x-stepnav-label' }, '설명 안 된 줄'), items.slice(steps).map((item, k) => button(item, steps + k))] : null,
  );
  noKeyboard(nav);
}

// ---------------------------------------------- screen frame

/** @param {any} task @returns {JudgeForm} */
export function newJudgeForm(task) {
  const j = task.judge;
  const raw = window.location.hash.slice(1);
  const hash = /** @type {ExplainTab} */ (MERGED_TABS[raw] ?? raw);
  return {
    task,
    tab: [...EXPLAIN_TABS.map(([id]) => id), 'info'].includes(hash) ? hash : 'compare',
    side: 'before',
    node: (j.flow.find((/** @type {any} */ n) => n.changed) ?? j.flow[0])?.id ?? null,
    row: null,
    // A link to the old 설명되지 않은 변경 tab opens the first unexplained change.
    step: raw === 'extra' ? j.steps.length : 0,
    verdicts: new Map(),
    reasons: new Map(),
    specChoices: new Map(),
    keeps: new Map(),
    retires: new Map(),
    discussions: new Map(),
    afterMerge: j.specAfterMergeDefault ?? 'keep',
    owner: '',
    openProbes: new Set(),
    el: {
      nav: h('nav', { class: 'hl-x-nav', 'aria-label': '인계 섹션' }),
      tabs: h('div', { class: TABS.list, role: 'tablist', 'aria-label': '인계 섹션' }),
      tabIndicator: h('div', { class: TABS.indicator, 'aria-hidden': 'true' }),
      panels: /** @type {Record<ExplainTab, HTMLElement>} */ (Object.fromEntries(Object.entries(TAB_LABEL).map(([id, label]) => [id, tabPanel(id, label)]))),
      scroller: h('div', { class: 'hl-x-scroller' }),
      prev: /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: BUTTON.outline, 'data-key': 'prev' })),
      next: /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: BUTTON.outline, 'data-key': 'next' })),
      jump: /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: BUTTON.smallOutline, 'data-key': 'jump' })),
      save: /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: BUTTON.primary, id: 'judge-submit', 'data-key': 'save' })),
      saveWrap: h('span', { class: 'hl-x-save' }),
      saveHelp: h('div', { class: 'seed-help-bubble__positioner hl-x-save-help', hidden: true }),
      saveWhy: h('span', { class: 'seed-help-bubble__description', id: 'judge-save-why' }),
      stepnav: null,
    },
    dirty: false,
    busy: false,
  };
}

/** @type {Record<ExplainTab, (f: JudgeForm) => Child>} */
let PANELS;
/**
 * The panel of each tab. They live in panels.js and draw through this module, so app.js hands
 * them over instead of this module importing them.
 * @param {typeof PANELS} panels
 */
export const setPanels = (panels) => {
  PANELS = panels;
};

/** The radius of the progress ring, in a 24-unit box with a 3-unit stroke (SEED progress-circle size 24). */
const RING_R = 10.5;

/**
 * How far the judgment is: a SEED progress circle filled by the share done, then n/N.
 * @param {{ done: number, total: number }} p
 */
function progressRing({ done, total }) {
  const length = 2 * Math.PI * RING_R;
  const ring = svgEl(
    'svg',
    { class: 'seed-progress-circle__root seed-progress-circle__root--tone_brand seed-progress-circle__root--size_24 hl-progress', viewBox: '0 0 24 24', role: 'progressbar', 'aria-label': '판정한 항목', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': done },
    svgEl('circle', { class: 'seed-progress-circle__track', cx: 12, cy: 12, r: RING_R }),
  );
  // A round cap would draw a dot for nothing done.
  if (done) ring.append(svgEl('circle', { class: 'seed-progress-circle__range', cx: 12, cy: 12, r: RING_R, transform: 'rotate(-90 12 12)', 'stroke-dasharray': `${(length * done) / total} ${length}` }));
  return h('span', { class: 'hl-progress-count' }, ring, `${done}/${total}`);
}

/** Progress over the items to judge: n of N done. @param {JudgeForm} f @param {'step' | 'unexplained'} [kind] */
function progressOf(f, kind) {
  const items = allItems(f).filter((i) => !kind || i.kind === kind);
  return { done: items.filter((i) => !itemMissing(f, i)).length, total: items.length };
}

/** What still keeps the judgment from being saved. @param {JudgeForm} f @returns {string[]} */
function judgeBlockers(f) {
  const items = allItems(f);
  /** @param {string} why */
  const count = (why) => items.filter((i) => itemMissing(f, i) === why).length;
  /** @type {string[]} */
  const out = [];
  const pick = count('pick');
  if (pick) out.push(`줄을 고르지 않은 단계 ${pick}개`);
  const open = count('verdict');
  if (open) out.push(`판정하지 않은 항목 ${open}개`);
  const text = count('text');
  if (text) out.push(`내용을 적지 않은 질문·되돌림 ${text}개`);
  const spec = count('spec');
  if (spec) out.push(`spec 처리를 고르지 않은 단계 ${spec}개`);
  return out;
}

/** Whether 결정 기록 has nothing to answer: no decision, removal, discussion or spec. @param {any} j */
const nothingToRecord = (j) => !(j.decisions.length || j.retires.length || j.discussions.length || j.specs.length);

/**
 * Where the jump button in the judgment bar goes: the next item still missing something, else
 * 결정 기록. Whether it shows depends only on the other items, so choosing a verdict never adds
 * or removes it and moves the pills under the pointer.
 * @param {JudgeForm} f
 * @returns {{ to: number, label: string } | { tab: 'decision', label: string, disabled: boolean } | null}
 */
function jumpTarget(f) {
  const items = allItems(f);
  // The step can be past the last item; the panel clamps it.
  const at = Math.min(f.step, items.length - 1);
  if (at < 0) return null;
  const open = items.map((item, i) => (i !== at && itemMissing(f, item) ? i : -1)).filter((i) => i >= 0);
  const to = open.find((i) => i > at) ?? open[0];
  if (to !== undefined) return { to, label: items[to].kind === 'unexplained' && items[at].kind === 'step' ? '설명 안 된 줄로 →' : '다음 미판정 →' };
  if (nothingToRecord(f.task.judge)) return null;
  return { tab: 'decision', label: '결정 기록 →', disabled: Boolean(itemMissing(f, items[at])) };
}

/**
 * Where prev and next go: the neighbouring tab. 작업 정보 is outside the order, and an empty
 * 결정 기록 is skipped.
 * @param {JudgeForm} f @param {1 | -1} dir
 */
function neighbour(f, dir) {
  if (f.tab === 'info') return null;
  const order = EXPLAIN_TABS.filter(([id]) => id === f.tab || !(id === 'decision' && nothingToRecord(f.task.judge)));
  const to = order[order.findIndex(([id]) => id === f.tab) + dir];
  return to ? { tab: to[0], label: to[1] } : null;
}

/**
 * A panel's head: the title with its control below, and on the right the buttons that move
 * between tabs and save.
 * @param {JudgeForm} f
 * @param {string} title
 * @param {Child} under
 */
export const panelHead = (f, title, under) =>
  h(
    'div',
    { class: 'hl-x-panel-head' },
    h('div', { class: 'hl-x-panel-title' }, h('h2', { class: 'hl-x-h2' }, title), under),
    h('div', { class: 'hl-x-actions' }, f.el.prev, f.el.next, f.el.saveWrap),
  );

/**
 * The judgment screen is used with a pointer only: its controls, the lines of 줄 짚기 among them,
 * take no keyboard focus. Text fields keep it, since typing needs it.
 * @param {ParentNode} root
 */
function noKeyboard(root) {
  for (const el of root.querySelectorAll('button, a[href], summary, input[type="checkbox"], input[type="radio"], [role="radio"]')) /** @type {HTMLElement} */ (el).tabIndex = -1;
}

/** @param {JudgeForm} f @param {ExplainTab} tab */
function goTab(f, tab) {
  f.tab = tab;
  window.history.replaceState(null, '', `#${tab}`);
  redraw(f);
  f.el.scroller.scrollTop = 0;
  f.el.tabs.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/**
 * Tab badges, progress, prev/next and the save button: everything that follows the form. It runs
 * on every keystroke, so it changes only what changed.
 * @param {JudgeForm} f
 */
export function refreshChrome(f) {
  const all = progressOf(f);
  const attention = attentionCount(state.latest);
  const empty = nothingToRecord(f.task.judge);
  let moved = false;
  for (const tab of /** @type {NodeListOf<HTMLElement>} */ (f.el.tabs.querySelectorAll('[role="tab"]'))) {
    const id = /** @type {ExplainTab} */ (tab.dataset.tab);
    const mark = id === 'steps' ? `${all.done}/${all.total}` : id === 'decision' && empty ? '0' : id === 'info' && attention ? `확인 ${attention}` : '';
    tab.toggleAttribute('data-empty', id === 'decision' && empty);
    if (tab.dataset.mark === mark) continue;
    moved = true;
    tab.dataset.mark = mark;
    replace(tab, TAB_LABEL[id], id === 'steps' ? progressRing(all) : mark ? badge(id === 'info' ? 'warning' : 'neutral', mark) : null);
  }
  if (moved) window.requestAnimationFrame(() => positionIndicator(f.el.tabs, f.el.tabIndicator));
  drawStepNav(f);
  const why = judgeBlockers(f);
  const outcome = outcomeOf(f);
  const save = f.el.save;
  const label = outcome === 'returned' ? '되돌림으로 저장' : outcome === 'asked' ? '질문 보내기' : '서명하고 저장';
  save.textContent = f.busy ? '저장 중…' : label;
  save.className = outcome === 'returned' ? BUTTON.critical : BUTTON.primary;
  save.disabled = Boolean(why.length) || f.busy;
  save.toggleAttribute('data-disabled', save.disabled);
  f.el.saveWhy.textContent = why.join('\n');
  if (why.length) save.setAttribute('aria-describedby', f.el.saveWhy.id);
  else save.removeAttribute('aria-describedby');
  if (!save.disabled) showSaveHelp(f, false);
  const prev = neighbour(f, -1);
  const next = neighbour(f, 1);
  f.el.prev.textContent = prev ? `← ${prev.label}` : '이전';
  f.el.prev.disabled = !prev;
  f.el.next.textContent = next ? `${next.label} →` : '다음';
  f.el.next.disabled = !next;
  // 작업 정보 is outside the order, so the two could never be used there.
  f.el.prev.hidden = f.el.next.hidden = f.tab === 'info';
  const jump = jumpTarget(f);
  f.el.jump.hidden = !jump;
  if (jump) {
    f.el.jump.textContent = jump.label;
    f.el.jump.disabled = 'disabled' in jump && jump.disabled;
  }
  discardButton.disabled = f.busy;
}

/**
 * The SEED help bubble under a disabled save button lists what is left. A disabled button gets
 * no pointer events, so its wrapper opens the bubble on hover or click.
 * @param {JudgeForm} f @param {boolean} open
 */
function showSaveHelp(f, open) {
  const on = open && f.el.save.disabled && f.el.saveWhy.textContent !== '';
  const help = f.el.saveHelp;
  help.hidden = !on;
  help.querySelector('.seed-help-bubble__content')?.toggleAttribute('data-open', on);
  // On a narrow window the button can sit at the left edge: the bubble moves right into the window.
  help.style.removeProperty('--hl-help-shift');
  const over = on ? 8 - help.getBoundingClientRect().left : 0;
  if (over > 0) help.style.setProperty('--hl-help-shift', `${over}px`);
}

/** Redraw the panel and everything around it, keeping focus on the control that had it. @param {JudgeForm} f */
export function redraw(f) {
  const focused = document.activeElement?.getAttribute('data-key') ?? null;
  f.el.stepnav = null;
  // Only the open tab's panel holds content, so a control's data-key names one element.
  for (const [id, panel] of Object.entries(f.el.panels)) replace(panel, id === f.tab ? PANELS[f.tab](f) : null);
  showTab(f.el.tabs, f.el.tabIndicator, f.el.panels, f.tab);
  refreshChrome(f);
  noKeyboard(f.el.panels[f.tab]);
  if (focused) /** @type {HTMLElement | null} */ (document.querySelector(`[data-key="${CSS.escape(focused)}"]`))?.focus();
}

/** @param {JudgeForm} f */
export function explainScreen(f) {
  const j = f.task.judge;
  document.title = `${j.summary} · Heirloom`;
  /** @param {1 | -1} dir */
  const move = (dir) => {
    const to = neighbour(f, dir);
    if (to) goTab(f, to.tab);
  };
  f.el.prev.addEventListener('click', () => move(-1));
  f.el.next.addEventListener('click', () => move(1));
  f.el.jump.addEventListener('click', () => {
    const to = jumpTarget(f);
    if (!to) return;
    if ('tab' in to) {
      goTab(f, to.tab);
      return;
    }
    f.step = to.to;
    redraw(f);
    f.el.scroller.scrollTop = 0;
  });
  f.el.save.addEventListener('click', () => void saveJudgment());
  /** @param {ExplainTab} id */
  const tabButton = (id) => tabTrigger(id, () => goTab(f, id));
  replace(f.el.tabs, EXPLAIN_TABS.map(([id]) => tabButton(id)), h('span', { class: 'hl-x-tabs-sep', 'aria-hidden': 'true' }), tabButton('info'), f.el.tabIndicator);
  replace(f.el.nav, navTitle(j.summary), f.el.tabs);
  noKeyboard(f.el.nav);
  const arrow = document.createElementNS(SVG_NS, 'svg');
  arrow.setAttribute('class', 'seed-help-bubble__arrowTip');
  arrow.setAttribute('viewBox', '0 0 12 8');
  arrow.append(svgEl('path', { d: 'M0 8 L6 0 L12 8 Z' }));
  replace(
    f.el.saveHelp,
    h('div', { class: 'seed-help-bubble__arrow', 'aria-hidden': 'true' }, arrow),
    h('div', { class: 'seed-help-bubble__content', role: 'tooltip' }, h('div', { class: 'seed-help-bubble__body' }, h('span', { class: 'seed-help-bubble__title' }, '저장하려면 남은 것'), f.el.saveWhy)),
  );
  replace(f.el.saveWrap, f.el.save, f.el.saveHelp);
  f.el.saveWrap.addEventListener('mouseenter', () => showSaveHelp(f, true));
  f.el.saveWrap.addEventListener('click', () => showSaveHelp(f, true));
  f.el.saveWrap.addEventListener('mouseleave', () => showSaveHelp(f, false));
  replace(f.el.scroller, Object.values(f.el.panels));
  return h('div', { class: 'hl-x' }, h('div', { class: 'hl-x-head' }, headRow(f.task)), f.el.nav, f.el.scroller);
}

/**
 * Run a request that changes the task; success shows in a snackbar, a failure in the banner.
 * @param {JudgeForm} f
 * @param {string} title what failed
 * @param {string} done what was done
 * @param {() => Promise<unknown>} work
 * @returns {Promise<boolean>} whether the request succeeded
 */
async function judgeStep(f, title, done, work) {
  f.busy = true;
  clearBanner();
  refreshChrome(f);
  try {
    await work();
    f.dirty = false;
    clearBanner();
    notify(done);
    await loadTask(f.task.taskId, { force: true });
    return true;
  } catch (err) {
    const e = /** @type {ApiError} */ (err);
    f.busy = false;
    showBanner('critical', title, e.message, e.status === 409 ? { label: '새로 불러오기', onclick: () => void loadTask(f.task.taskId, { force: true }).catch(showError) } : undefined);
    refreshChrome(f);
    return false;
  }
}

/** What the snackbar says after a save. @type {Record<'accepted' | 'asked' | 'returned', string>} */
const SAVED = { accepted: '서명하고 저장했습니다', asked: '질문을 보냈습니다', returned: '되돌림으로 저장했습니다' };

async function saveJudgment() {
  if (!state.judge || judgeBlockers(state.judge).length) return;
  const f = state.judge;
  const j = f.task.judge;
  const outcome = outcomeOf(f);
  if (outcome === 'returned' && !(await confirmDialog({ title: '되돌림으로 저장할까요?', description: '되돌림이 있어 작업이 에이전트에게 돌아갑니다. PR은 열리지 않습니다.', confirm: '되돌림으로 저장', danger: true }))) return;
  const items = allItems(f)
    .filter((i) => !i.data.carried)
    .map((i) => {
      const verdict = /** @type {string} */ (f.verdicts.get(i.id));
      const reason = f.reasons.get(i.id)?.trim();
      const keepText = NEEDS_TEXT.has(verdict) || verdict === 'ask';
      return {
        id: i.id,
        verdict,
        ...(keepText && reason ? { reason } : {}),
        ...(i.kind === 'step' && verdict === 'revert' && i.data.citesSpec ? { spec: f.specChoices.get(i.id) } : {}),
      };
    });
  const accepted = outcome === 'accepted';
  const extras = accepted
    ? {
        ...(j.decisions.length ? { decisions: j.decisions.map((/** @type {any} */ d) => ({ id: d.id, keep: f.keeps.get(d.id) ?? true })) } : {}),
        ...(j.retires.length ? { retires: j.retires.map((/** @type {any} */ r) => ({ id: r.id, confirmed: f.retires.get(r.id) ?? true })) } : {}),
        ...(j.discussions.length ? { discussions: j.discussions.map((/** @type {any} */ d) => ({ id: d.id, confirmed: f.discussions.get(d.id) ?? true })) } : {}),
        ...(j.specs.length ? { specAfterMerge: { action: f.afterMerge, ...(f.afterMerge === 'keep' && f.owner.trim() ? { owner: f.owner.trim() } : {}) } } : {}),
      }
    : {};
  const saved = await judgeStep(f, '판정을 저장하지 못함', SAVED[outcome], () =>
    post(`/api/tasks/${encodeURIComponent(f.task.taskId)}/judge`, { draftSha256: f.task.draftSha256, sourceHash: f.task.input.source.hash, items, ...extras }),
  );
  if (saved && accepted) await offerClose();
}

/**
 * After signing, offer to close the dashboard tab. The server stops by itself once no tab is
 * open. A browser closes only a tab it allows scripts to close (one it opened, or one with a
 * single history entry); otherwise say so in a dialog, since a refresh after saving clears the
 * banner.
 */
async function offerClose() {
  if (!(await confirmDialog({ title: '서명을 마쳤습니다', description: '대시보드를 닫을까요?', confirm: '닫기', alert: false }))) return;
  window.close();
  window.setTimeout(() => {
    if (!window.closed) void confirmDialog({ title: '탭을 닫지 못했습니다', description: '브라우저가 이 탭을 닫지 못하게 했습니다. 탭을 직접 닫아 주세요.', confirm: '확인', cancel: false, alert: false });
  }, 300);
}

// ---------------------------------------------- discard

/** States in which a task has ended; the server takes a discard in every other one. */
export const ENDED = new Set(['discarded', 'expired', 'merged']);

const discardButton = button(BUTTON.critical, '작업 폐기', () => void discardTask());
/**
 * Discard is rare and cannot be undone: folded under 위험 영역 at the end of 작업 정보 on the
 * judgment screen, of 개요 on any other screen of a task that has not ended.
 */
export const discardSection = fold(
  { title: '위험 영역', class: 'hl-x-danger' },
  h('div', { class: 'hl-stack-tight' }, h('div', { class: 'hl-row' }, discardButton), h('p', { class: 'hl-muted hl-small' }, '이 인계를 끝냅니다. 폐기한 작업은 판정하거나 반영할 수 없습니다.')),
);

async function discardTask() {
  const j = state.judge;
  const taskId = (j?.task ?? state.latest)?.taskId;
  if (!taskId) return;
  if (!(await confirmDialog({ title: '이 인계를 폐기할까요?', description: '폐기한 작업은 판정하거나 반영할 수 없습니다.', confirm: '폐기', danger: true }))) return;
  const work = () => post(`/api/tasks/${encodeURIComponent(taskId)}/discard`, { reason: 'user' });
  if (j) {
    await judgeStep(j, '폐기 실패', '작업을 폐기했습니다', work);
    return;
  }
  discardButton.disabled = true;
  clearBanner();
  try {
    await work();
    notify('작업을 폐기했습니다');
    await loadTask(taskId, { force: true });
  } catch (err) {
    showBanner('critical', '폐기 실패', /** @type {Error} */ (err).message);
  }
  discardButton.disabled = false;
}
