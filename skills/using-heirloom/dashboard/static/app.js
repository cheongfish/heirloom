// Heirloom dashboard. Vanilla JS on top of the vendored SEED Design CSS, in native ES modules
// with no build step. This one sets the theme, joins the modules and keeps the screen live.

import { latestOnly, post } from './api.js';
import { commandText } from './components.js';
import { h, replace } from './dom.js';
import { ACCEPTING, AFTER_MERGE_OPTIONS, ENDED, SPEC_CHOICE_OPTIONS, VERDICT_LABEL, discardSection, explainScreen, newJudgeForm, redraw, refreshChrome, setPanels } from './judge.js';
import { renderOverview } from './overview.js';
import { APPLYING, APPLY_HINT, clearBanner, currentTask, main, notify, setLoadTask, showBanner, showError, state, taskScreenMode, timeAgo } from './page.js';
import { PANELS } from './panels.js';
import { BADGE_LARGE, BANNER, BUTTON, TABS, badge, button, callout, confirmDialog, fieldBlock, fold, positionIndicator, textInput } from './seed.js';
import { attentionCount, boundaryCard, changedFiles, headRow, navTitle, noticesBlock, prLink, taskTitle } from './task-info.js';

/** @typedef {import('./seed.js').Tone} Tone */
/** @typedef {import('./dom.js').Child} Child */
/** @typedef {import('./judge.js').JudgeForm} JudgeForm */
/** @typedef {import('./api.js').ApiError} ApiError */

// ------------------------------------------------------------------ theme

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
const applyScheme = () => document.documentElement.setAttribute('data-seed-user-color-scheme', darkQuery.matches ? 'dark' : 'light');
applyScheme();
darkQuery.addEventListener('change', applyScheme);

// The sticky banner sits right under the top bar, whose height depends on
// the font and zoom: measure it instead of hard-coding it in the CSS.
const topbar = document.querySelector('.hl-topbar');
if (topbar) {
  const setTopbarHeight = () => document.documentElement.style.setProperty('--hl-topbar-h', `${topbar.getBoundingClientRect().height}px`);
  setTopbarHeight();
  new ResizeObserver(setTopbarHeight).observe(topbar);
}

// The judgment screen's panels and the screens loadTask draws call back up into judge.js and
// this module: they are handed over here, so no module imports one that imports it.
setPanels(PANELS);
setLoadTask(loadTask);

// ------------------------------------------------------------------ probe permit

const PERMIT_ROLE = { setup: '준비', probe: '탐침', tests: '테스트' };
/** Reason typed for a denial, kept across redraws of the same request. */
let permitReason = { sha: '', text: '' };

/**
 * The probe commands waiting for the person's allowance: every command is shown in full
 * before anything runs.
 * @param {any} task
 */
function permitPanel(task) {
  const request = task.probePermit.request;
  if (permitReason.sha !== request.sha256) permitReason = { sha: request.sha256, text: '' };
  const allow = /** @type {HTMLButtonElement} */ (button(BUTTON.primary, '허락하고 실행', () => void decide('allowed')));
  const deny = /** @type {HTMLButtonElement} */ (button(BUTTON.outline, '거절', () => void decide('denied')));
  const sync = () => {
    deny.disabled = !permitReason.text.trim();
  };
  /** @param {'allowed' | 'denied'} decision */
  async function decide(decision) {
    if (decision === 'allowed' && !(await confirmDialog({ title: '명령을 실행할까요?', description: '이 명령들을 base와 head 임시 worktree에서 실행합니다. 이 저장소에서 같은 명령은 다시 묻지 않습니다.', confirm: '실행' }))) return;
    allow.disabled = true;
    deny.disabled = true;
    clearBanner();
    try {
      await post(`/api/tasks/${encodeURIComponent(task.taskId)}/probe-permit`, { requestSha256: request.sha256, decision, ...(decision === 'denied' ? { reason: permitReason.text.trim() } : {}) });
      permitReason = { sha: '', text: '' };
      notify(decision === 'allowed' ? '허락했습니다. 에이전트가 탐침을 실행합니다' : '거절했습니다. 에이전트가 이유를 받습니다');
      await loadTask(task.taskId, { force: true });
    } catch (err) {
      const e = /** @type {ApiError} */ (err);
      showBanner('critical', '답을 저장하지 못함', e.message);
      allow.disabled = false;
      sync();
    }
  }
  sync();
  return [
    h('h2', { class: 'hl-x-h2' }, '탐침 실행 허락'),
    h('p', {}, '이 명령을 변경 전과 변경 후의 임시 작업 트리에서 실행해 결과를 비교합니다.'),
    task.input?.source.files.length ? changedFiles(task.input.source.files) : null,
    h(
      'ul',
      { class: 'hl-files' },
      request.commands.map((/** @type {any} */ c) =>
        h(
          'li',
          { class: 'hl-stack-tight' },
          h('div', { class: 'hl-row' }, c.known ? badge('neutral', '이전에 허락함') : badge('warning', '새 명령'), h('span', { class: 'hl-muted hl-small' }, `${PERMIT_ROLE[/** @type {'setup'} */ (c.role)] ?? c.role}${c.id ? ` ${c.id}` : ''}${c.title ? `: ${c.title}` : ''}`)),
          h('code', { class: 'hl-command' }, commandText(c.run)),
        ),
      ),
    ),
    fieldBlock('거절 이유 (거절할 때 필수)', textInput({ value: permitReason.text, multiline: true, label: '거절 이유', oninput: (v) => { permitReason.text = v; sync(); } }), '에이전트가 이 이유를 받아 탐침 파일을 고칩니다.'),
    h('div', { class: 'hl-row' }, allow, deny),
  ];
}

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

/**
 * What the person chose or typed and has not sent: the judgment, or a denial reason. The browser
 * asks before the page goes with it, and this tab keeps it, so the next load of the same task
 * brings it back (after a reload or a restart of the server).
 */
const unsaved = () => Boolean(state.judge?.dirty || permitReason.text.trim());
const UNSAVED_KEY = `heirloom:unsaved:${currentTask}`;
const FORM_MAPS = /** @type {const} */ (['verdicts', 'reasons', 'specChoices', 'keeps', 'retires', 'discussions']);
/** @type {any} */
let kept = currentTask ? JSON.parse(sessionStorage.getItem(UNSAVED_KEY) ?? 'null') : null;
sessionStorage.removeItem(UNSAVED_KEY);
if (kept?.permit) permitReason = kept.permit;
/** Set when the page reloads on purpose with the input kept. */
let leaving = false;
window.addEventListener('beforeunload', (ev) => {
  if (!leaving && unsaved()) ev.preventDefault();
});
window.addEventListener('pagehide', () => {
  if (!currentTask || !unsaved()) return;
  const f = state.judge?.dirty ? state.judge : null;
  const form = f && { draftSha256: f.task.draftSha256, afterMerge: f.afterMerge, owner: f.owner, ...Object.fromEntries(FORM_MAPS.map((n) => [n, [...f[n]]])) };
  sessionStorage.setItem(UNSAVED_KEY, JSON.stringify({ permit: permitReason, judge: form }));
});

/** Put the judgment kept before a reload back into a new form of the same draft, once. @param {JudgeForm} f */
function restoreJudgment(f) {
  const k = kept?.judge;
  if (!k || k.draftSha256 !== f.task.draftSha256) return;
  kept = null;
  Object.assign(f, { afterMerge: k.afterMerge, owner: k.owner, dirty: true, ...Object.fromEntries(FORM_MAPS.map((n) => [n, new Map(k[n])])) });
}

// ------------------------------------------------------------------ routing and live updates

/** @type {number | undefined} */
let refreshTimer;
function scheduleRefresh() {
  window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => {
    const work = currentTask ? loadTask(currentTask) : renderOverview();
    work.catch((err) => {
      if (currentTask && state.latest) showBanner('critical', '갱신 실패', /** @type {Error} */ (err).message);
      else showError(err);
    });
  }, 200);
}

const events = new EventSource('/api/events');
events.addEventListener('task-updated', (ev) => {
  const { taskId } = JSON.parse(/** @type {MessageEvent} */ (ev).data);
  if (!currentTask || taskId === currentTask) scheduleRefresh();
});
let disconnected = false;
events.addEventListener('error', () => {
  if (disconnected) return;
  disconnected = true;
  showBanner('critical', '서버 연결 끊김', '대시보드 서버가 종료되었을 수 있습니다. 에이전트에게 open-dashboard 실행을 요청하면 다시 열립니다.');
});
events.addEventListener('open', () => {
  if (!disconnected) return;
  disconnected = false;
  // A restarted server has a new session token: reload, but not under a person who is typing.
  if (!unsaved()) {
    window.location.reload();
    return;
  }
  showBanner('informative', '서버에 다시 연결됨', '서버가 다시 시작됐을 수 있습니다. 화면을 새로 고쳐도 작성 중인 내용은 남습니다.', {
    label: '새로 고침',
    onclick: () => {
      leaving = true;
      window.location.reload();
    },
  });
});

(currentTask ? loadTask(currentTask) : renderOverview()).catch(showError);
