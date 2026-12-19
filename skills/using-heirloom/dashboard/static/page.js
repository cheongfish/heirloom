// What every screen of the page shares: the main area, the banner and snackbar, the error
// screen, the route, the task on screen, and the labels of task states.

import { h, replace, svgEl } from './dom.js';
import { BADGE_LARGE, BANNER, badge, callout } from './seed.js';
import { relativeTime } from './time.js';

/** @typedef {import('./seed.js').Tone} Tone */
/** @typedef {import('./judge.js').JudgeForm} JudgeForm */

/** @param {string | null | undefined} hash */
export const short = (hash) => (hash ? hash.replace(/^sha256:/, '').slice(0, 12) : '없음');
/**
 * A timestamp as how long ago it was ("3시간 전"), the exact time in its tooltip. Every time the
 * list and the task screens print goes through here; a timer below keeps the words current.
 * @param {string | null | undefined} iso
 */
export const timeAgo = (iso) => h('time', iso ? { datetime: iso, title: new Date(iso).toLocaleString('ko-KR') } : {}, relativeTime(iso));
window.setInterval(() => {
  for (const el of document.querySelectorAll('time[datetime]')) el.textContent = relativeTime(el.getAttribute('datetime'));
}, 60_000);

// ------------------------------------------------------------------ labels

/** @type {Record<string, [Tone, string]>} */
const STATE = {
  prepared: ['neutral', '준비됨'],
  drafted: ['neutral', '초안 검사 통과'],
  awaiting_approval: ['informative', '승인 대기'],
  approved: ['positive', '승인됨'],
  applied: ['positive', '기록 반영됨'],
  pr_created: ['positive', 'PR 작성됨'],
  merged: ['positive', '머지됨'],
  failed: ['critical', '실패'],
  stale: ['critical', '재확인 필요'],
  returned: ['warning', '되돌림'],
  discarded: ['neutral', '폐기됨'],
  expired: ['neutral', '만료됨'],
};
/** @param {string | null} state */
export const stateBadge = (state) => {
  const [tone, label] = STATE[state ?? ''] ?? ['neutral', state ?? '알 수 없음'];
  return badge(tone, label, BADGE_LARGE);
};

export const FINISHED = new Set(['pr_created', 'merged', 'discarded', 'expired']);
/** Approved, waiting for the agent to write the records and open the PR. */
export const APPLYING = new Set(['approved', 'applied']);
/** What the person does next for an approved task. */
export const APPLY_HINT = '에이전트에게 "승인한 작업 반영해 줘"라고 요청하세요. 에이전트가 apply-approval로 결정 기록을 쓰고 PR을 엽니다.';

/** @param {string} taskId @param {string | null} repoId @param {string | null} worktreeId */
export const taskHref = (taskId, repoId, worktreeId) => `/r/${repoId ?? '-'}/w/${worktreeId ?? '-'}/t/${taskId}`;

// ------------------------------------------------------------------ banner

const bannerSlot = /** @type {HTMLElement} */ (document.getElementById('banner'));
export const main = /** @type {HTMLElement} */ (document.getElementById('app'));

/**
 * @param {'informative' | 'critical'} tone
 * @param {string} title
 * @param {string} description
 * @param {{ label: string, onclick: () => void }} [action]
 */
export function showBanner(tone, title, description, action) {
  const c = BANNER[tone];
  replace(
    bannerSlot,
    h(
      'div',
      { class: c.root, role: tone === 'critical' ? 'alert' : 'status' },
      h(
        'div',
        { class: 'seed-page-banner__content' },
        h('div', { class: 'seed-page-banner__body' }, h('span', { class: c.title }, title), h('span', { class: c.description }, description)),
        action ? h('button', { type: 'button', class: c.button, onclick: action.onclick }, action.label) : null,
      ),
    ),
  );
}
export const clearBanner = () => bannerSlot.replaceChildren();

const snackbarRegion = h('div', { class: 'seed-snackbar-region hl-snackbars', role: 'status', 'aria-live': 'polite' });
document.body.append(snackbarRegion);
/** @type {number | undefined} */
let snackbarTimer;

/**
 * Say that a request went through: a SEED snackbar at the bottom of the window, gone after four
 * seconds. One at a time; a failure goes to the banner instead, where it stays.
 * @param {string} message
 */
export function notify(message) {
  const icon = svgEl('svg', { class: 'seed-snackbar__prefixIcon seed-snackbar__prefixIcon--variant_positive', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svgEl('circle', { cx: 12, cy: 12, r: 10 }), svgEl('path', { d: 'M7.5 12.5 10.5 15.5 16.5 9' }));
  const bar = h('div', { class: 'seed-snackbar__root', 'data-open': true }, icon, h('div', { class: 'seed-snackbar__content' }, h('p', { class: 'seed-snackbar__message' }, message)));
  replace(snackbarRegion, bar);
  window.clearTimeout(snackbarTimer);
  snackbarTimer = window.setTimeout(() => {
    bar.removeAttribute('data-open');
    bar.addEventListener('animationend', () => bar.remove(), { once: true });
  }, 4000);
}

/** The repository's folder name; the full path is on the task screen. @param {string | null} root */
export const repoName = (root) => (root ? root.split(/[\\/]/).filter(Boolean).at(-1) : null) ?? '저장소 알 수 없음';

/**
 * What the screens of a task share: the task last fetched, and the judgment form on screen while
 * the task waits for judgment.
 */
export const state = {
  /** @type {any} */
  latest: null,
  /** @type {JudgeForm | null} */
  judge: null,
};

/** @type {(taskId: string, options?: { force?: boolean }) => Promise<void>} */
let load;
/**
 * Fetch the task and redraw. task.js does it, but the screens it draws call it too, so app.js
 * hands it over (setLoadTask) instead of those screens importing task.js.
 * @param {string} taskId
 * @param {{ force?: boolean }} [options]
 */
export const loadTask = (taskId, options) => load(taskId, options);
/** @param {typeof load} fn */
export const setLoadTask = (fn) => {
  load = fn;
};

/** A task screen fills the window; the list and an error scroll as a page. @param {boolean} on */
export function taskScreenMode(on) {
  document.body.classList.toggle('hl-task-screen', on);
}

// ------------------------------------------------------------------ error screen and route

/** @param {unknown} err */
export function showError(err) {
  state.judge = null;
  taskScreenMode(false);
  replace(main, h('p', {}, h('a', { href: '/', class: 'hl-back' }, '← 전체 목록')), callout('critical', '불러오지 못함', /** @type {Error} */ (err).message));
}

const route = /^\/r\/[^/]+\/w\/[^/]+\/t\/([^/]+)$/.exec(window.location.pathname);
export const currentTask = route ? decodeURIComponent(route[1]) : null;
document.title = currentTask ? `인계 검토 · Heirloom` : '전체 목록 · Heirloom';
