// The task screen: fetch a task and draw it, in the judgment screen while it waits for
// judgment, otherwise in a frame with tabs.

import { latestOnly } from './api.js';
import { h, replace } from './dom.js';
import { ACCEPTING, AFTER_MERGE_OPTIONS, ENDED, SPEC_CHOICE_OPTIONS, VERDICT_LABEL, discardSection, explainScreen, newJudgeForm, redraw, refreshChrome } from './judge.js';
import { APPLYING, APPLY_HINT, clearBanner, main, showBanner, showError, state, taskScreenMode, timeAgo } from './page.js';
import { permitPanel } from './permit.js';
import { BADGE_LARGE, BANNER, TABS, badge, callout, fold, positionIndicator } from './seed.js';
import { attentionCount, boundaryCard, headRow, navTitle, noticesBlock, prLink, taskTitle } from './task-info.js';
import { restoreJudgment } from './unsaved.js';

/** @typedef {import('./seed.js').Tone} Tone */
/** @typedef {import('./dom.js').Child} Child */

// ---------------------------------------------- the signed judgment

/** @type {Record<string, [Tone, string, string]>} */
const OUTCOME = {
  accepted: ['positive', '서명 완료', '서명 완료 · 에이전트가 PR을 만들 수 있음'],
  asked: ['informative', '질문 보냄', '질문을 보냄 · 에이전트가 답하면 다시 열림'],
  returned: ['critical', '되돌림', '되돌림으로 저장됨 · 작업이 에이전트에게 돌아감'],
};

/** The signed judgment, after it was saved: the 판정 내용 panel. @param {any} task @returns {Child[] | null} */
function judgmentSummaryCard(task) {
  const a = task.latestApproval;
  if (!a || a.kind !== 'judgment') return null;
  const [tone, label, message] = OUTCOME[a.outcome] ?? ['neutral', a.outcome, ''];
  // The record keeps ids; the words are in the draft it judged.
  const draft = task.draftSha256 === a.target.draftSha256 ? task.draft : null;
  /** @param {string} list @param {string} id */
  const choiceOf = (list, id) => draft?.[list]?.find((/** @type {any} */ x) => x.id === id)?.choice ?? '';
  /** @param {string} v @returns {Tone} */
  const verdictTone = (v) => (ACCEPTING.has(v) ? 'positive' : v === 'revert' || v === 'split' ? 'critical' : 'informative');
  return [
    h('div', { class: 'hl-spread' }, h('h2', { class: 'hl-x-h2' }, message || '판정 내용'), badge(/** @type {Tone} */ (tone), label, BADGE_LARGE)),
    fold(
      { title: [timeAgo(a.judgedAt), ' 판정 · 자세히'], class: 'hl-x-more' },
      h('span', { class: 'hl-muted hl-small' }, `판정 ${a.id} · head ${a.target.headSha ? a.target.headSha.slice(0, 12) : '알 수 없음'}${a.basedOn ? ` · 이전 판정 ${a.basedOn}` : ''}`),
    ),
    h(
      'ul',
      { class: 'hl-files hl-stack-tight' },
      a.items.map((/** @type {any} */ i) =>
        h(
          'li',
          {},
          badge(verdictTone(i.verdict), VERDICT_LABEL[i.verdict] ?? i.verdict),
          ` ${i.kind === 'unexplained' ? `설명되지 않은 변경 ${i.title}` : i.title ?? i.prompt ?? i.id}`,
          i.carried ? h('span', { class: 'hl-muted' }, ' · 이전 판정 유지') : null,
          i.reason ? h('span', { class: 'hl-muted' }, ` · ${i.reason}`) : null,
          i.spec ? h('span', { class: 'hl-muted' }, ` · spec: ${SPEC_CHOICE_OPTIONS.find(([v]) => v === i.spec.choice)?.[1] ?? i.spec.choice}`) : null,
        ),
      ),
      (a.decisions ?? []).map((/** @type {any} */ d) =>
        h('li', {}, badge(d.keep ? 'positive' : 'neutral', d.keep ? '결정 유지' : '남기지 않음'), ` ${choiceOf('decisions', d.id) || d.id}`, d.recordId ? h('span', { class: 'hl-muted' }, ` · 결정 기록 ${d.recordId}`) : null),
      ),
      (a.retires ?? []).map((/** @type {any} */ r) => h('li', {}, badge(r.confirmed ? 'critical' : 'neutral', r.confirmed ? '기록 지움' : '기록 유지'), ` 결정 기록 ${r.id}`)),
      (a.discussions ?? []).map((/** @type {any} */ c) =>
        h('li', {}, badge(c.confirmed ? 'positive' : 'neutral', c.confirmed ? '토론 결정 기록' : '기록하지 않음'), ` ${choiceOf('discussions', c.id) || c.id}`, c.recordId ? h('span', { class: 'hl-muted' }, ` · 결정 기록 ${c.recordId}`) : null),
      ),
    ),
    a.specAfterMerge
      ? h('p', { class: 'hl-muted hl-small' }, `머지할 때 spec: ${AFTER_MERGE_OPTIONS.find(([v]) => v === a.specAfterMerge.action)?.[1] ?? a.specAfterMerge.action}${a.specAfterMerge.owner ? ` (소유자: ${a.specAfterMerge.owner})` : ''} — ${a.specAfterMerge.specs.join(', ')}`)
      : null,
  ];
}

// ------------------------------------------------------------------ task screen layout

// Every task screen fills the window and only its panel scrolls: on top ← 전체 목록, where the
// work is and its state (headRow); under them the title on the left of the tab row (navTitle);
// then the panel. The judgment screen fills them while a task waits for judgment (explainScreen);
// every other task, finished or not, fills the same frame with the tabs below, the selected tab
// kept in the URL hash.

/** @typedef {'overview' | 'permit' | 'approval'} TabId */

const tabList = h('div', { class: TABS.list, role: 'tablist', 'aria-label': '인계 검토 화면' });
const tabIndicator = h('div', { class: TABS.indicator, 'aria-hidden': 'true' });
/** @param {TabId} id */
const tabPanel = (id) => h('section', { class: 'hl-x-panel', role: 'tabpanel', id: `panel-${id}`, 'aria-labelledby': `tab-${id}`, hidden: true });
/** @type {Record<TabId, HTMLElement>} */
const panels = { overview: tabPanel('overview'), permit: tabPanel('permit'), approval: tabPanel('approval') };
const screen = {
  head: h('div', { class: 'hl-x-head' }),
  nav: h('nav', { class: 'hl-x-nav', 'aria-label': '인계 섹션' }),
  scroller: h('div', { class: 'hl-x-scroller' }, Object.values(panels)),
};
const screenRoot = h('div', { class: 'hl-x' }, screen.head, screen.nav, screen.scroller);
/** @type {TabId[]} */
let tabIds = [];
/** @type {TabId} */
let activeTab = /** @type {TabId} */ (window.location.hash.slice(1) || 'overview');
/** Whether the URL named a tab or the person picked one, so the screen does not jump away from it. */
let activeTabChosen = Boolean(window.location.hash.slice(1));

/** @param {TabId} id @returns {Child} */
function tabLabel(id) {
  if (id === 'overview') {
    const n = attentionCount(state.latest);
    return [h('span', {}, '개요'), n ? badge('warning', `확인 ${n}`) : null];
  }
  if (id === 'approval') return '판정 내용';
  return [h('span', {}, '탐침 실행 허락'), badge('warning', '대기')];
}
window.addEventListener('resize', () => {
  positionIndicator(tabList, tabIndicator);
  if (state.judge) positionIndicator(state.judge.el.tabs, state.judge.el.tabIndicator);
});

/** Tabs are picked with a pointer only; they take no keyboard focus. @param {TabId} id */
function selectTab(id) {
  const moved = activeTab !== id;
  activeTab = id;
  for (const trigger of /** @type {NodeListOf<HTMLButtonElement>} */ (tabList.querySelectorAll('[role="tab"]'))) {
    trigger.setAttribute('aria-selected', String(trigger.dataset.tab === id));
    trigger.tabIndex = -1;
  }
  for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== id;
  if (moved) screen.scroller.scrollTop = 0;
  if (window.location.hash.slice(1) !== id) window.history.replaceState(null, '', `#${id}`);
  window.requestAnimationFrame(() => positionIndicator(tabList, tabIndicator));
}

/** @param {TabId[]} ids */
function drawTabs(ids) {
  tabIds = ids;
  const triggers = ids.map((id) => {
    const trigger = h('button', { type: 'button', role: 'tab', class: TABS.trigger, id: `tab-${id}`, 'aria-controls': `panel-${id}`, 'data-tab': id }, tabLabel(id));
    trigger.addEventListener('click', () => {
      activeTabChosen = true;
      selectTab(id);
    });
    return trigger;
  });
  replace(tabList, triggers, tabIndicator);
  if (!ids.includes(activeTab)) activeTab = ids.includes('approval') ? 'approval' : 'overview';
  selectTab(activeTab);
}

function refreshTabLabels() {
  for (const id of tabIds) {
    const trigger = tabList.querySelector(`#tab-${id}`);
    if (trigger) replace(trigger, tabLabel(id));
  }
  window.requestAnimationFrame(() => positionIndicator(tabList, tabIndicator));
}

/** @param {any} task */
function drawStatic(task) {
  if (state.judge) {
    // The explanation screen: its 작업 정보 tab and badges read the latest task.
    if (state.judge.tab === 'info') redraw(state.judge);
    else refreshChrome(state.judge);
    return;
  }
  document.title = `${taskTitle(task)} · Heirloom`;
  replace(screen.head, headRow(task));
  replace(screen.nav, navTitle(taskTitle(task)), tabList);
  replace(
    panels.overview,
    h('h2', { class: 'hl-x-h2' }, '개요'),
    task.judge?.ready === false && task.state === 'awaiting_approval' ? missingExplanation() : null,
    noticesBlock(task, { notes: true }),
    boundaryCard(task),
    ENDED.has(task.state) ? null : discardSection,
  );
  refreshTabLabels();
}

/** A schema 3 draft whose explanation data is missing: nothing to judge until it is handed in again. */
function missingExplanation() {
  const c = BANNER.critical;
  return h(
    'div',
    { class: c.root, role: 'alert' },
    h(
      'div',
      { class: 'seed-page-banner__content' },
      h(
        'div',
        { class: 'seed-page-banner__body' },
        h('span', { class: c.title }, '설명 자료가 없음'),
        h('span', { class: c.description }, '초안의 설명 자료(explain.json)가 없거나 초안과 맞지 않아 판정할 수 없습니다. 에이전트에게 초안을 다시 제출하게 하세요.'),
      ),
    ),
  );
}

/** @param {any} task */
function drawForm(task) {
  if (task.judge?.ready && task.state === 'awaiting_approval' && task.input) {
    const f = newJudgeForm(task);
    restoreJudgment(f);
    state.judge = f;
    taskScreenMode(true);
    replace(main, explainScreen(f));
    redraw(f);
    return;
  }
  // A judged task, a draft that cannot be judged here, or one waiting for probes.
  state.judge = null;
  taskScreenMode(true);
  if (!main.contains(screenRoot)) replace(main, screenRoot);
  if (task.probePermit?.pending) {
    replace(panels.approval);
    // The same request stays as drawn, so a reason being typed keeps its focus.
    if (panels.permit.dataset.request !== task.probePermit.request.sha256) {
      replace(panels.permit, permitPanel(task));
      panels.permit.dataset.request = task.probePermit.request.sha256;
    }
    drawTabs(['overview', 'permit']);
    if (!activeTabChosen) selectTab('permit');
    return;
  }
  replace(panels.permit);
  delete panels.permit.dataset.request;
  const card = judgmentSummaryCard(task);
  const pr = prLink(task);
  replace(panels.approval, card, APPLYING.has(task.state) ? callout('informative', '다음 단계: 반영 요청', APPLY_HINT) : null, pr);
  drawTabs(card || pr ? ['overview', 'approval'] : ['overview']);
  if (card && !activeTabChosen) selectTab('approval');
}

/** Whether a load that a later one overtook was forced: the later one is forced in its place. */
let forcing = false;

/**
 * Fetch the task and redraw. The judgment form is rebuilt only when nothing is being
 * edited; otherwise a banner offers to load the new version.
 * @param {string} taskId
 * @param {{ force?: boolean }} [options]
 */
export async function loadTask(taskId, { force = false } = {}) {
  forcing ||= force;
  const task = await latestOnly(`/api/tasks/${encodeURIComponent(taskId)}`);
  if (!task) return;
  force = forcing;
  forcing = false;
  state.latest = task;
  const active = state.judge;
  const shown = active?.task;
  const changed = !shown || shown.draftSha256 !== task.draftSha256 || shown.state !== task.state || Boolean(shown.judge?.ready) !== Boolean(task.judge?.ready);
  if (force || !active || !active.dirty) {
    if (force || changed || !active) drawForm(task);
    drawStatic(task);
    clearBanner();
    return;
  }
  drawStatic(task);
  if (changed) {
    showBanner(
      'informative',
      task.state === 'awaiting_approval' ? '새 초안이 있음' : '작업 상태가 바뀜',
      '판정 중인 내용은 그대로 두었습니다. 새로 불러오면 고른 판정이 사라집니다.',
      { label: '새로 불러오기', onclick: () => void loadTask(taskId, { force: true }).catch(showError) },
    );
  }
}
