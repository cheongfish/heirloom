// Heirloom dashboard. Vanilla JS on top of the vendored SEED Design CSS.
// SEED class names are written out in full (never assembled from parts) so the layout test
// can check that each one exists in the vendored CSS.

import { webHref } from './links.js';
import { relativeTime } from './time.js';

const TOKEN = document.querySelector('meta[name="heirloom-token"]')?.getAttribute('content') ?? '';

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

// ------------------------------------------------------------------ SEED class names

const BUTTON = {
  primary:
    'seed-action-button seed-action-button--variant_brandSolid seed-action-button--size_medium seed-action-button--layout_withText seed-action-button--size_medium-layout_withText',
  neutral:
    'seed-action-button seed-action-button--variant_neutralSolid seed-action-button--size_medium seed-action-button--layout_withText seed-action-button--size_medium-layout_withText',
  outline:
    'seed-action-button seed-action-button--variant_neutralOutline seed-action-button--size_medium seed-action-button--layout_withText seed-action-button--size_medium-layout_withText',
  critical:
    'seed-action-button seed-action-button--variant_criticalSolid seed-action-button--size_medium seed-action-button--layout_withText seed-action-button--size_medium-layout_withText',
  smallWeak:
    'seed-action-button seed-action-button--variant_neutralWeak seed-action-button--size_small seed-action-button--layout_withText seed-action-button--size_small-layout_withText',
  smallOutline:
    'seed-action-button seed-action-button--variant_neutralOutline seed-action-button--size_small seed-action-button--layout_withText seed-action-button--size_small-layout_withText',
  smallGhost:
    'seed-action-button seed-action-button--variant_ghost seed-action-button--size_small seed-action-button--layout_withText seed-action-button--size_small-layout_withText',
};

/** @typedef {'neutral' | 'informative' | 'positive' | 'warning' | 'critical'} Tone */

/** @type {Record<Tone, string>} */
const BADGE = {
  neutral: 'seed-badge__root seed-badge__root--size_medium seed-badge__root--variant_weak seed-badge__root--tone_neutral-variant_weak',
  informative: 'seed-badge__root seed-badge__root--size_medium seed-badge__root--variant_weak seed-badge__root--tone_informative-variant_weak',
  positive: 'seed-badge__root seed-badge__root--size_medium seed-badge__root--variant_weak seed-badge__root--tone_positive-variant_weak',
  warning: 'seed-badge__root seed-badge__root--size_medium seed-badge__root--variant_weak seed-badge__root--tone_warning-variant_weak',
  critical: 'seed-badge__root seed-badge__root--size_medium seed-badge__root--variant_weak seed-badge__root--tone_critical-variant_weak',
};

/** State badges, read at a glance on the task list and the task title. @type {Record<Tone, string>} */
const BADGE_LARGE = {
  neutral: 'seed-badge__root seed-badge__root--size_large seed-badge__root--variant_weak seed-badge__root--tone_neutral-variant_weak hl-state',
  informative: 'seed-badge__root seed-badge__root--size_large seed-badge__root--variant_weak seed-badge__root--tone_informative-variant_weak hl-state',
  positive: 'seed-badge__root seed-badge__root--size_large seed-badge__root--variant_weak seed-badge__root--tone_positive-variant_weak hl-state',
  warning: 'seed-badge__root seed-badge__root--size_large seed-badge__root--variant_weak seed-badge__root--tone_warning-variant_weak hl-state',
  critical: 'seed-badge__root seed-badge__root--size_large seed-badge__root--variant_weak seed-badge__root--tone_critical-variant_weak hl-state',
};

/** Labels on the judgment screen: SEED badges whose text wraps instead of being cut. @type {Record<Tone, string>} */
const CHIP = {
  neutral: 'seed-badge__root seed-badge__root--size_large seed-badge__root--variant_weak seed-badge__root--tone_neutral-variant_weak hl-x-chip',
  informative: 'seed-badge__root seed-badge__root--size_large seed-badge__root--variant_weak seed-badge__root--tone_informative-variant_weak hl-x-chip',
  positive: 'seed-badge__root seed-badge__root--size_large seed-badge__root--variant_weak seed-badge__root--tone_positive-variant_weak hl-x-chip',
  warning: 'seed-badge__root seed-badge__root--size_large seed-badge__root--variant_weak seed-badge__root--tone_warning-variant_weak hl-x-chip',
  critical: 'seed-badge__root seed-badge__root--size_large seed-badge__root--variant_weak seed-badge__root--tone_critical-variant_weak hl-x-chip',
};

/** @type {Record<Tone, { root: string, title: string, description: string }>} */
const CALLOUT = {
  neutral: {
    root: 'seed-callout__root seed-callout__root--tone_neutral',
    title: 'seed-callout__title seed-callout__title--tone_neutral',
    description: 'seed-callout__description seed-callout__description--tone_neutral',
  },
  informative: {
    root: 'seed-callout__root seed-callout__root--tone_informative',
    title: 'seed-callout__title seed-callout__title--tone_informative',
    description: 'seed-callout__description seed-callout__description--tone_informative',
  },
  positive: {
    root: 'seed-callout__root seed-callout__root--tone_positive',
    title: 'seed-callout__title seed-callout__title--tone_positive',
    description: 'seed-callout__description seed-callout__description--tone_positive',
  },
  warning: {
    root: 'seed-callout__root seed-callout__root--tone_warning',
    title: 'seed-callout__title seed-callout__title--tone_warning',
    description: 'seed-callout__description seed-callout__description--tone_warning',
  },
  critical: {
    root: 'seed-callout__root seed-callout__root--tone_critical',
    title: 'seed-callout__title seed-callout__title--tone_critical',
    description: 'seed-callout__description seed-callout__description--tone_critical',
  },
};

const BANNER = {
  informative: {
    root: 'seed-page-banner__root seed-page-banner__root--tone_informative-variant_weak',
    title: 'seed-page-banner__title seed-page-banner__title--tone_informative-variant_weak',
    description: 'seed-page-banner__description seed-page-banner__description--tone_informative-variant_weak',
    button: 'seed-page-banner__button seed-page-banner__button--tone_informative-variant_weak',
  },
  critical: {
    root: 'seed-page-banner__root seed-page-banner__root--tone_critical-variant_weak',
    title: 'seed-page-banner__title seed-page-banner__title--tone_critical-variant_weak',
    description: 'seed-page-banner__description seed-page-banner__description--tone_critical-variant_weak',
    button: 'seed-page-banner__button seed-page-banner__button--tone_critical-variant_weak',
  },
};

const TABS = {
  list: 'seed-tabs__list seed-tabs__list--size_medium seed-tabs__list--triggerLayout_hug',
  trigger: 'seed-tabs__trigger seed-tabs__trigger--size_medium seed-tabs__trigger--triggerLayout_hug',
  indicator: 'seed-tabs__indicator seed-tabs__indicator--triggerLayout_hug',
};

const INPUT_ROOT = 'seed-text-input__root seed-text-input__root--variant_outline seed-text-input__root--variant_outline-size_medium';
const INPUT_VALUE = 'seed-text-input__value seed-text-input__value--size_medium seed-text-input__value--variant_outline-size_medium';

// ------------------------------------------------------------------ DOM helpers

/**
 * SEED scroll-fog fades an edge of a scroller while content is hidden past it; it reads
 * --scrollable-<side> (0 or 1), which this keeps in step with the scroll position.
 * @param {HTMLElement} el
 */
function updateFog(el) {
  const x = el.scrollLeft;
  const y = el.scrollTop;
  el.style.setProperty('--scrollable-left', x > 1 ? '1' : '0');
  el.style.setProperty('--scrollable-right', x + el.clientWidth < el.scrollWidth - 1 ? '1' : '0');
  el.style.setProperty('--scrollable-top', y > 1 ? '1' : '0');
  el.style.setProperty('--scrollable-bottom', y + el.clientHeight < el.scrollHeight - 1 ? '1' : '0');
}
let fogQueued = false;
/** Recheck every scroller once per frame after the page changed. */
function updateFogs() {
  if (fogQueued) return;
  fogQueued = true;
  window.requestAnimationFrame(() => {
    fogQueued = false;
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('.seed-scroll-fog'))) updateFog(el);
  });
}
document.addEventListener('scroll', (ev) => void (ev.target instanceof HTMLElement && ev.target.classList.contains('seed-scroll-fog') && updateFog(ev.target)), true);
document.addEventListener('toggle', updateFogs, true);
window.addEventListener('resize', updateFogs);
void document.fonts.ready.then(updateFogs);
new MutationObserver(updateFogs).observe(document.body, { childList: true, subtree: true });


/** @typedef {Node | string | number | null | undefined | false | Child[]} Child */

/**
 * @param {Element} el
 * @param {Child[]} children
 */
function append(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(typeof c === 'number' ? String(c) : c);
  }
}

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {Record<string, unknown>} [props]
 * @param {...Child} children
 * @returns {HTMLElementTagNameMap[K]}
 */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), /** @type {EventListener} */ (value));
    else if (key === 'value') /** @type {HTMLInputElement} */ (el).value = String(value);
    // The page's CSP refuses style attributes; properties set through the CSSOM are allowed.
    else if (key === 'style') {
      for (const decl of String(value).split(';')) {
        const at = decl.indexOf(':');
        if (at > 0) el.style.setProperty(decl.slice(0, at).trim(), decl.slice(at + 1).trim());
      }
    }
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
  return el;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/**
 * @param {string} tag
 * @param {Record<string, string | number>} attrs
 * @param {...(Node | string)} children
 */
function svgEl(tag, attrs, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...children);
  return el;
}

/** @param {Element} el @param {...Child} children */
function replace(el, ...children) {
  el.replaceChildren();
  append(el, children);
}

/** @param {Tone} tone @param {string} label @param {Record<Tone, string>} [size] */
const badge = (tone, label, size = BADGE) => h('span', { class: size[tone] }, h('span', { class: 'seed-badge__label' }, label));

/**
 * @param {Tone} tone
 * @param {string} title
 * @param {Child} [description]
 */
function callout(tone, title, description) {
  const c = CALLOUT[tone];
  return h(
    'div',
    { class: c.root, role: tone === 'critical' ? 'alert' : 'note' },
    h('div', { class: 'seed-callout__content' }, h('span', { class: c.title }, title), description ? h('span', { class: c.description }, description) : null),
  );
}

/**
 * @param {string} cls
 * @param {string} label
 * @param {(ev: Event) => void} onclick
 * @param {Record<string, unknown>} [props]
 */
const button = (cls, label, onclick, props = {}) => h('button', { type: 'button', class: cls, onclick, ...props }, label);

/** SEED alert dialog (a confirmation) and dialog (an offer or a notice). */
const DIALOG = {
  alert: {
    role: 'alertdialog',
    positioner: 'seed-alert-dialog__positioner hl-dialog',
    backdrop: 'seed-alert-dialog__backdrop seed-alert-dialog__backdrop--skipAnimation_false',
    content: 'seed-alert-dialog__content seed-alert-dialog__content--skipAnimation_false',
    header: 'seed-alert-dialog__header',
    title: 'seed-alert-dialog__title',
    description: 'seed-alert-dialog__description',
    footer: 'seed-alert-dialog__footer',
  },
  plain: {
    role: 'dialog',
    positioner: 'seed-dialog__positioner hl-dialog',
    backdrop: 'seed-dialog__backdrop',
    content: 'seed-dialog__content seed-dialog__content--size_medium',
    header: 'seed-dialog__header',
    title: 'seed-dialog__title',
    description: 'seed-dialog__description',
    footer: 'seed-dialog__footer',
  },
};

/**
 * Ask in the page instead of window.confirm: a SEED dialog inside a native modal <dialog>, which
 * keeps focus inside, cancels on Escape and puts the page behind it out of reach. A step that
 * cannot be undone asks in an alert dialog; an offer or a notice (`alert: false`) in a plain one.
 * Focus starts on the confirming button; Escape or 취소 cancels, and focus goes back to where it
 * was.
 * @param {{ title: string, description: string, confirm: string, danger?: boolean, cancel?: boolean, alert?: boolean }} o
 *   cancel: false leaves only the confirming button, for a notice
 * @returns {Promise<boolean>}
 */
function confirmDialog({ title, description, confirm, danger = false, cancel = true, alert = true }) {
  const c = alert ? DIALOG.alert : DIALOG.plain;
  const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const ok = h('button', { type: 'submit', value: 'ok', class: danger ? BUTTON.critical : BUTTON.primary }, confirm);
  const dialog = h(
    'dialog',
    { class: c.positioner, role: c.role, 'aria-labelledby': 'hl-dialog-title', 'aria-describedby': 'hl-dialog-description' },
    h('div', { class: c.backdrop, 'data-open': true }),
    h(
      'form',
      { method: 'dialog', class: c.content, 'data-open': true },
      h('div', { class: c.header }, h('h2', { class: c.title, id: 'hl-dialog-title' }, title), h('p', { class: c.description, id: 'hl-dialog-description' }, description)),
      h('div', { class: c.footer }, h('div', { class: 'hl-dialog-actions' }, cancel ? h('button', { type: 'submit', value: 'cancel', class: BUTTON.outline }, '취소') : null, ok)),
    ),
  );
  document.body.append(dialog);
  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      dialog.remove();
      back?.focus();
      resolve(dialog.returnValue === 'ok');
    });
    dialog.showModal();
    ok.focus();
  });
}

/** @param {string | null | undefined} hash */
const short = (hash) => (hash ? hash.replace(/^sha256:/, '').slice(0, 12) : '없음');
/**
 * A timestamp as how long ago it was ("3시간 전"), the exact time in its tooltip. Every time the
 * list and the task screens print goes through here; a timer below keeps the words current.
 * @param {string | null | undefined} iso
 */
const timeAgo = (iso) => h('time', iso ? { datetime: iso, title: new Date(iso).toLocaleString('ko-KR') } : {}, relativeTime(iso));
window.setInterval(() => {
  for (const el of document.querySelectorAll('time[datetime]')) el.textContent = relativeTime(el.getAttribute('datetime'));
}, 60_000);
/**
 * A text input or textarea in SEED's outline style. Focus is mirrored to data-focus on the
 * root because the focus ring is drawn by the root. `oneLine` is a textarea that wraps long
 * text but takes no line breaks (titles): a single-line input would hide most of a long title.
 * @param {{ value: string, multiline?: boolean, oneLine?: boolean, label: string, placeholder?: string, oninput: (value: string) => void }} o
 */
function textInput({ value, multiline = false, oneLine = false, label, placeholder, oninput }) {
  const field = multiline || oneLine
    ? h('textarea', { class: oneLine ? `${INPUT_VALUE} hl-one-line` : INPUT_VALUE, 'aria-label': label, placeholder, rows: oneLine ? 1 : 2 })
    : h('input', { class: INPUT_VALUE, type: 'text', 'aria-label': label, placeholder });
  field.value = value;
  const root = h('div', { class: multiline || oneLine ? `${INPUT_ROOT} hl-textarea-root` : INPUT_ROOT }, field);
  field.addEventListener('focus', () => root.setAttribute('data-focus', ''));
  field.addEventListener('blur', () => root.removeAttribute('data-focus'));
  if (oneLine) {
    field.addEventListener('keydown', (ev) => {
      if (/** @type {KeyboardEvent} */ (ev).key === 'Enter') ev.preventDefault();
    });
  }
  field.addEventListener('input', () => {
    if (oneLine && /[\r\n]/.test(field.value)) field.value = field.value.replace(/\s*[\r\n]+\s*/g, ' ');
    oninput(field.value);
  });
  return root;
}

/**
 * Labeled field (SEED field + field-label).
 * @param {string} label
 * @param {Child} control
 * @param {string} [description]
 */
const fieldBlock = (label, control, description) =>
  h(
    'div',
    { class: 'seed-field__root' },
    h('div', { class: 'seed-field__header' }, h('span', { class: 'seed-field-label__root seed-field-label__root--weight_bold' }, label)),
    control,
    description ? h('div', { class: 'seed-field__footer' }, h('span', { class: 'seed-field__description' }, description)) : null,
  );

/**
 * A fold: a SEED accordion item on a native <details>, which opens and closes it. The chevron
 * and the content take its state as data-open. `prefix` goes before the title.
 * @param {{ title: Child, prefix?: Child, open?: boolean, class?: string, ontoggle?: (open: boolean) => void }} o
 * @param {...Child} content
 */
function fold({ title, prefix, open = false, class: cls, ontoggle }, ...content) {
  const icon = svgEl('svg', { class: 'seed-accordion__suffixIcon seed-accordion__suffixIcon--size_medium', viewBox: '0 0 20 20', 'aria-hidden': 'true' }, svgEl('path', { d: 'M5 7.5 10 12.5 15 7.5' }));
  const body = h('div', { class: 'seed-accordion__content' }, content);
  const details = h(
    'details',
    { class: `seed-accordion__item seed-accordion__item--variant_separated hl-fold${cls ? ` ${cls}` : ''}`, open },
    h(
      'summary',
      { class: 'seed-accordion__trigger seed-accordion__trigger--variant_separated seed-accordion__trigger--size_medium' },
      prefix ? h('span', { class: 'seed-accordion__prefix seed-accordion__prefix--size_medium' }, prefix) : null,
      h('span', { class: 'seed-accordion__body' }, h('span', { class: 'seed-accordion__title seed-accordion__title--size_medium' }, title)),
      icon,
    ),
    body,
  );
  const sync = () => {
    for (const el of [icon, body]) el.toggleAttribute('data-open', details.open);
  };
  details.addEventListener('toggle', () => {
    sync();
    ontoggle?.(details.open);
  });
  sync();
  return details;
}

// ------------------------------------------------------------------ API

class ApiError extends Error {
  /** @param {number} status @param {string} code @param {string} message */
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** @param {string} path @param {RequestInit} [init] */
async function api(path, init) {
  let res;
  try {
    res = await fetch(path, { cache: 'no-store', ...init });
  } catch {
    throw new ApiError(0, 'E_NETWORK', '대시보드 서버에 연결할 수 없습니다. 에이전트에게 open-dashboard 실행을 요청하세요.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.ok === false) {
    const code = body.error?.code ?? 'E_INTERNAL';
    let message = body.error?.message ?? `요청 실패 (${res.status})`;
    if (res.status === 403 && code === 'E_FORBIDDEN') message = '대시보드 서버가 다시 시작됐습니다. 화면을 새로 고친 뒤 다시 시도하세요.';
    throw new ApiError(res.status, code, message);
  }
  return body;
}

/** Requests that draw the page, numbered: only the answer to the latest one draws. */
let draws = 0;
/**
 * GET what the page draws from; null when a later request started meanwhile, so an older answer
 * that arrives late never covers a newer one.
 * @param {string} path
 */
async function latestOnly(path) {
  const n = ++draws;
  const body = await api(path);
  return n === draws ? body : null;
}

/** @param {string} path @param {unknown} body */
const post = (path, body) =>
  api(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-heirloom-token': TOKEN }, body: JSON.stringify(body) });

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
const stateBadge = (state) => {
  const [tone, label] = STATE[state ?? ''] ?? ['neutral', state ?? '알 수 없음'];
  return badge(tone, label, BADGE_LARGE);
};

const FINISHED = new Set(['pr_created', 'merged', 'discarded', 'expired']);
/** Approved, waiting for the agent to write the records and open the PR. */
const APPLYING = new Set(['approved', 'applied']);
/** What the person does next for an approved task. */
const APPLY_HINT = '에이전트에게 "승인한 작업 반영해 줘"라고 요청하세요. 에이전트가 apply-approval로 결정 기록을 쓰고 PR을 엽니다.';

/** @param {string} taskId @param {string | null} repoId @param {string | null} worktreeId */
const taskHref = (taskId, repoId, worktreeId) => `/r/${repoId ?? '-'}/w/${worktreeId ?? '-'}/t/${taskId}`;

// ------------------------------------------------------------------ banner

const bannerSlot = /** @type {HTMLElement} */ (document.getElementById('banner'));
const main = /** @type {HTMLElement} */ (document.getElementById('app'));

/**
 * @param {'informative' | 'critical'} tone
 * @param {string} title
 * @param {string} description
 * @param {{ label: string, onclick: () => void }} [action]
 */
function showBanner(tone, title, description, action) {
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
const clearBanner = () => bannerSlot.replaceChildren();

const snackbarRegion = h('div', { class: 'seed-snackbar-region hl-snackbars', role: 'status', 'aria-live': 'polite' });
document.body.append(snackbarRegion);
/** @type {number | undefined} */
let snackbarTimer;

/**
 * Say that a request went through: a SEED snackbar at the bottom of the window, gone after four
 * seconds. One at a time; a failure goes to the banner instead, where it stays.
 * @param {string} message
 */
function notify(message) {
  const icon = svgEl('svg', { class: 'seed-snackbar__prefixIcon seed-snackbar__prefixIcon--variant_positive', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svgEl('circle', { cx: 12, cy: 12, r: 10 }), svgEl('path', { d: 'M7.5 12.5 10.5 15.5 16.5 9' }));
  const bar = h('div', { class: 'seed-snackbar__root', 'data-open': true }, icon, h('div', { class: 'seed-snackbar__content' }, h('p', { class: 'seed-snackbar__message' }, message)));
  replace(snackbarRegion, bar);
  window.clearTimeout(snackbarTimer);
  snackbarTimer = window.setTimeout(() => {
    bar.removeAttribute('data-open');
    bar.addEventListener('animationend', () => bar.remove(), { once: true });
  }, 4000);
}

// ------------------------------------------------------------------ overview

/**
 * @param {string} title
 * @param {number} count
 * @param {Child[]} rows
 * @param {string} empty
 */
function listSection(title, count, rows, empty) {
  return h(
    'section',
    { class: 'hl-card hl-list-card' },
    h('div', { class: 'seed-list-header seed-list-header--variant_boldSolid' }, h('span', {}, title), h('span', { class: 'hl-muted' }, String(count))),
    count ? rows : h('p', { class: 'hl-empty hl-muted hl-small' }, empty),
  );
}

/** The repository's folder name; the full path is on the task screen. @param {string | null} root */
const repoName = (root) => (root ? root.split(/[\\/]/).filter(Boolean).at(-1) : null) ?? '저장소 알 수 없음';

/** @param {any} t */
const rowTitle = (t) => t.summary ?? t.branch ?? '(브랜치 없음)';

/** A task's or a change's repository, as the `repo` query parameter names it. @param {string | null} repoId */
const repoKey = (repoId) => repoId ?? '-';

/**
 * The repositories in the list, in name order. Each is named by the folder most of its rows come
 * from (on a tie the shorter name, usually the main worktree's); two repositories with one name
 * show their full paths.
 * @param {{ repoId: string | null, root: string | null }[]} rows
 * @returns {Map<string, { name: string, root: string | null }>} by repoKey
 */
function listRepos(rows) {
  /** @type {Map<string, Map<string | null, number>>} */
  const roots = new Map();
  for (const r of rows) {
    const seen = roots.get(repoKey(r.repoId)) ?? new Map();
    roots.set(repoKey(r.repoId), seen.set(r.root, (seen.get(r.root) ?? 0) + 1));
  }
  const main = [...roots].map(([key, seen]) => /** @type {const} */ ([key, [...seen].sort(([a, m], [b, n]) => n - m || repoName(a).length - repoName(b).length)[0][0]]));
  const taken = main.map(([, root]) => repoName(root));
  const named = main.map(([key, root]) => /** @type {const} */ ([key, { name: taken.indexOf(repoName(root)) === taken.lastIndexOf(repoName(root)) ? repoName(root) : root ?? repoName(root), root }]));
  return new Map(named.sort(([, a], [, b]) => a.name.localeCompare(b.name)));
}

/**
 * Chips that narrow the list to one repository; 전체 shows them all. Picking one keeps it in the
 * URL, so a reload shows the same.
 * @param {Map<string, { name: string, root: string | null }>} repos @param {string | null} chosen
 */
function repoFilter(repos, chosen) {
  const options = [[null, '전체', ''], ...[...repos].map(([key, r]) => [key, r.name, r.root ?? ''])];
  return h(
    'div',
    { class: 'seed-chip-tabs__root seed-chip-tabs__root--contentLayout_hug hl-repo-filter', role: 'group', 'aria-label': '저장소' },
    h(
      'div',
      { class: 'seed-chip-tabs__list seed-chip-tabs__list--size_medium' },
      options.map(([key, name, root]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'seed-chip-tabs__trigger seed-chip-tabs__trigger--size_medium seed-chip-tabs__trigger--variant_neutralSolid',
            title: root,
            'aria-pressed': String(key === chosen),
            'data-selected': key === chosen,
            onclick: () => {
              const url = new URL(window.location.href);
              if (key) url.searchParams.set('repo', key);
              else url.searchParams.delete('repo');
              window.history.replaceState(null, '', url);
              renderOverview().catch(showError);
            },
          },
          name,
        ),
      ),
    ),
  );
}

/**
 * Names of the worktrees of rows that would otherwise look alike: when one repository lists one
 * title from more than one worktree, each of those rows gets its worktree's folder name, or the
 * full path when two folders have the same name. Rows of other repositories sit under their own
 * repository, so they need no name.
 * @param {any[]} tasks the listed tasks
 * @returns {Map<string, string>} by task ID
 */
function worktreeLabels(tasks) {
  /** @type {Map<string, any[]>} */
  const byTitle = new Map();
  for (const t of tasks) {
    const key = `${repoKey(t.repoId)} ${rowTitle(t)}`;
    byTitle.set(key, [...(byTitle.get(key) ?? []), t]);
  }
  /** @type {Map<string, string>} */
  const labels = new Map();
  for (const group of byTitle.values()) {
    if (new Set(group.map((t) => t.worktreeId)).size < 2) continue;
    const names = group.map((t) => repoName(t.repoRoot));
    const unique = new Set(names).size === new Set(group.map((t) => t.repoRoot)).size;
    group.forEach((t, i) => labels.set(t.taskId, unique ? names[i] : t.repoRoot ?? names[i]));
  }
  return labels;
}

/**
 * A task row: the title, then the branch, the worktree's folder and the last update. With a
 * worktree label the title carries it, and the detail line leaves the folder out; so it does
 * when `folder` is false.
 * @param {any} t @param {string} [worktree] @param {boolean} [folder]
 */
const taskRow = (t, worktree, folder = true) =>
  h(
    'a',
    { class: 'seed-list-item__root', href: taskHref(t.taskId, t.repoId, t.worktreeId) },
    h(
      'div',
      { class: 'seed-list-item__content' },
      h('span', { class: 'seed-list-item__title' }, rowTitle(t), worktree ? h('span', { class: 'hl-worktree', title: t.repoRoot ?? '' }, badge('neutral', `작업 트리 ${worktree}`)) : null),
      h('span', { class: 'seed-list-item__detail' }, [t.summary ? t.branch : null, worktree || !folder ? null : repoName(t.repoRoot)].filter(Boolean).map((s) => `${s} · `), '갱신 ', timeAgo(t.updatedAt)),
    ),
    h('div', { class: 'seed-list-item__suffix' }, h('div', { class: 'hl-row' }, t.permitPending ? badge('warning', '허락 대기', BADGE_LARGE) : null, t.merged === true ? badge('positive', '머지됨', BADGE_LARGE) : stateBadge(t.state))),
  );

/** @param {any} t a listed task: finished, or applied without a PR and already merged */
const isDone = (t) => FINISHED.has(t.state) || t.merged === true;

async function renderOverview() {
  const data = await latestOnly('/api/tasks');
  if (!data) return;
  // With more than one repository: a filter, and while it shows them all, rows under their repository.
  const repos = listRepos([...data.tasks.map((/** @type {any} */ t) => ({ repoId: t.repoId, root: t.repoRoot })), ...data.unhanded.map((/** @type {any} */ c) => ({ repoId: c.repoId, root: c.path }))]);
  const many = repos.size > 1;
  const asked = new URLSearchParams(window.location.search).get('repo');
  const chosen = many && asked && repos.has(asked) ? asked : null;
  /** @param {{ repoId: string | null }} x */
  const shown = (x) => !chosen || repoKey(x.repoId) === chosen;
  /** @type {any[]} */
  const tasks = data.tasks.filter(shown);
  const permits = tasks.filter((t) => t.permitPending);
  const waiting = tasks.filter((t) => t.state === 'awaiting_approval');
  const stale = tasks.filter((t) => t.stale && t.state !== 'awaiting_approval' && !t.permitPending);
  const active = tasks.filter((t) => !t.stale && t.state !== 'awaiting_approval' && !t.permitPending && !isDone(t));
  const applying = active.filter((t) => APPLYING.has(t.state));
  const open = active.filter((t) => !APPLYING.has(t.state));
  const done = tasks.filter((t) => isDone(t) && !t.stale).slice(0, 10);
  const labels = worktreeLabels([...permits, ...waiting, ...stale, ...active, ...done]);
  // Under a repository, or with one chosen, a row from its main folder need not name it.
  /** @param {any} t */
  const row = (t) => taskRow(t, labels.get(t.taskId), !many || t.repoRoot !== repos.get(repoKey(t.repoId))?.root);
  /** @param {any[]} items @param {(x: any) => Child} draw @returns {Child[]} */
  const grouped = (items, draw) =>
    !many || chosen
      ? items.map(draw)
      : [...repos].map(([key, r]) => {
          const mine = items.filter((x) => repoKey(x.repoId) === key);
          if (!mine.length) return null;
          return [h('div', { class: 'seed-list-header seed-list-header--variant_mediumWeak hl-repo-header', title: r.root ?? '' }, r.name), mine.map(draw)];
        });

  const unhanded = data.unhanded.filter(shown);
  /** @param {any} c */
  const unhandedRow = (c) =>
    h(
      'div',
      { class: 'seed-list-item__root', title: c.files.join('\n') },
      h(
        'div',
        { class: 'seed-list-item__content' },
        h('span', { class: 'seed-list-item__title' }, `${c.branch ?? '(브랜치 없음)'} · 코드 파일 ${c.files.length}개 변경`),
        h('span', { class: 'seed-list-item__detail' }, `${c.path} · 대상 ${c.base}`),
      ),
      h('div', { class: 'seed-list-item__suffix' }, badge('warning', '인계 안 됨')),
    );
  const uncheckedNote = data.unchecked.length
    ? h(
        'p',
        { class: 'hl-empty hl-muted hl-small' },
        `확인하지 못한 작업 트리 ${data.unchecked.length}개: `,
        data.unchecked.map((/** @type {any} */ u) => `${u.path} (${u.reason})`).join(', '),
      )
    : null;

  // Sections below the waiting approvals are drawn only when they have rows.
  /** @param {string} title @param {any[]} items @param {Child} [note] @param {(x: any) => Child} [draw] */
  const optional = (title, items, note = null, draw = row) => (items.length || note ? h('div', {}, listSection(title, items.length, grouped(items, draw), `${title} 항목이 없습니다.`), note) : null);
  replace(
    main,
    h('h1', { class: 'hl-title' }, '전체 목록'),
    many ? repoFilter(repos, chosen) : null,
    permits.length ? listSection('탐침 실행 허락 대기', permits.length, grouped(permits, row), '') : null,
    listSection('승인 대기', waiting.length, grouped(waiting, row), '승인을 기다리는 인계가 없습니다.'),
    optional('반영 대기', applying, applying.length ? h('p', { class: 'hl-empty hl-small' }, `다음 단계: ${APPLY_HINT}`) : null),
    optional('인계되지 않은 변경', unhanded, uncheckedNote, unhandedRow),
    optional(`오래된 미처리 건 (${data.staleDays}일 이상)`, stale),
    optional('진행 중', open),
    optional('최근 끝난 작업', done),
  );
}

// ------------------------------------------------------------------ task screen

/** @type {any} */
let latest = null;

/** @param {any} input */
function reviewMatch(input) {
  const reviewed = input.materials.filter((/** @type {any} */ m) => m.role === 'review' && m.reviewedSourceHash);
  if (!reviewed.length) return null;
  return reviewed.every((/** @type {any} */ m) => m.reviewedSourceHash === input.source.hash);
}

/** What the work did, in the agent's words; the branch for a draft without a summary. @param {any} task */
const taskTitle = (task) => task.draft?.summary ?? task.input?.branch ?? '인계 검토';

/** git name-status letters of the changed files, in display order. @type {[string, Tone, string][]} */
const FILE_STATUS = [
  ['A', 'positive', '신규'],
  ['M', 'informative', '수정'],
  ['D', 'critical', '삭제'],
];

/**
 * Changed files grouped as new, modified and deleted; the summary line shows the counts.
 * @param {{ path: string, status: string }[]} files
 */
function changedFiles(files) {
  const known = new Set(FILE_STATUS.map(([s]) => s));
  /** @type {[string, Tone, string][]} */
  const groups = [...FILE_STATUS, ['?', 'neutral', '기타']];
  const of = (/** @type {string} */ s) => files.filter((f) => (s === '?' ? !known.has(f.status) : f.status === s));
  const counts = groups.map(([s, , label]) => [label, of(s).length]).filter(([, n]) => n);
  return fold(
    { title: [`변경 파일 ${files.length}개`, counts.length ? h('span', { class: 'hl-muted hl-small' }, ` (${counts.map(([label, n]) => `${label} ${n}`).join(' · ')})`) : null], class: 'hl-x-files-fold' },
    h(
      'div',
      { class: 'hl-stack' },
      groups.map(([s, tone, label]) => {
        const list = of(s);
        if (!list.length) return null;
        return h(
          'div',
          { class: 'hl-stack-tight' },
          h('div', { class: 'hl-row' }, badge(tone, label), h('span', { class: 'hl-muted hl-small' }, `${list.length}개`)),
          h('ul', { class: 'hl-files' }, list.map((f) => h('li', {}, h('code', {}, f.path), s === '?' ? h('span', { class: 'hl-muted' }, ` ${f.status}`) : null))),
        );
      }),
    ),
  );
}

/** Changed files, and where the handoff came from behind 자세히. @param {any} task */
function boundaryCard(task) {
  const input = task.input;
  if (!input) return callout('critical', '입력 없음', '이 작업의 input.json을 찾지 못했습니다.');
  return h(
    'section',
    { class: 'hl-card' },
    h('h2', { class: 'hl-section-title' }, '작업 경계'),
    h(
      'div',
      { class: 'seed-accordion__root seed-accordion__root--variant_separated-size_medium' },
      changedFiles(input.source.files),
      fold(
        { title: '자세히', class: 'hl-x-more' },
        h(
          'dl',
          { class: 'hl-meta' },
          h('dt', {}, '작업 ID'),
          h('dd', {}, h('code', {}, task.taskId)),
          h('dt', {}, '저장소'),
          h('dd', {}, h('code', {}, input.repo.root)),
          h('dt', {}, '검토 대상 상태'),
          h('dd', {}, '소스 ', h('code', {}, short(input.source.hash)), ' · merge-base ', h('code', {}, input.base.mergeBase.slice(0, 12))),
          h('dt', {}, '인계 방식'),
          h('dd', {}, input.trigger === 'manual' ? '수동 요청' : '자동', input.sdlcTaskRef ? ` · ${input.sdlcTaskRef}` : ''),
          h('dt', {}, '준비 시각'),
          h('dd', {}, timeAgo(input.createdAt)),
          h('dt', {}, '자료'),
          h(
            'dd',
            {},
            input.materials.length
              ? h('ul', { class: 'hl-files' }, input.materials.map((/** @type {any} */ m) => h('li', {}, h('span', { class: 'hl-muted' }, `${m.role} `), h('code', {}, m.ref), h('span', { class: 'hl-muted' }, ` ${short(m.sha256)}`))))
              : '없음',
          ),
        ),
      ),
    ),
  );
}

/**
 * Number of notices that need attention (critical or warning), shown on the overview tab.
 * @param {any} task
 */
function attentionCount(task) {
  return (task?.input && reviewMatch(task.input) === false ? 1 : 0) + (task?.check?.warnings?.length ? 1 : 0) + (task?.repeatedReturns?.length ? 1 : 0);
}

/**
 * What prepare could not find (input.unknowns), in the person's words. A missing ticket, a
 * handoff without a spec and a detached HEAD are left out: nothing to act on, and the
 * branch line already shows the HEAD.
 * @type {Record<string, string | null>}
 */
const UNKNOWN = { sdlcTaskRef: null, spec: null, branch: null, review: '최종 리뷰 자료 없음', reviewedSourceHash: '최종 리뷰가 본 커밋을 알 수 없음' };
/** @param {string} u */
const unknownText = (u) => (u.startsWith('material:') ? `찾지 못한 자료 ${u.slice('material:'.length)}` : u in UNKNOWN ? UNKNOWN[u] : u);

/**
 * @param {any} task
 * @param {{ notes: boolean }} options notes: the agent's notes (the explanation screen shows them with the before and after)
 */
function noticesBlock(task, { notes }) {
  const draft = task.draft;
  const input = task.input;
  /** @type {Child[]} */
  const items = [];
  if (input && reviewMatch(input) === false) {
    items.push(callout('critical', '리뷰 대상 불일치', '최종 리뷰가 다룬 소스 상태와 인계한 소스 상태가 다릅니다. 리뷰 이후의 변경을 직접 확인하세요.'));
  }
  if (task.check?.warnings?.length) {
    const lines = /** @type {string[]} */ (task.check.warnings);
    items.push(callout('warning', '검사 경고', h('span', {}, lines.map((/** @type {string} */ l, /** @type {number} */ i) => [i ? h('br') : null, l]))));
  }
  if (task.repeatedReturns?.length) items.push(redesignCallout(task.repeatedReturns));
  const missing = (input?.unknowns ?? []).map(unknownText).filter(Boolean);
  if (missing.length) items.push(callout('neutral', '인계에 빠진 자료', missing.join(', ')));
  if (notes && draft?.notes) items.push(callout('informative', '에이전트 메모', draft.notes));
  return items.length ? h('section', { class: 'hl-stack' }, items) : null;
}

/** @param {{ reason: string }[]} returns @returns {Child[]} */
const returnLines = (returns) => returns.map((r, i) => [h('br'), `${i + 1}차: ${r.reason}`]);

/**
 * Steps reverted twice or more: recommend agreeing on the design before another round.
 * @param {{ id: string, returns: { verdict: string, reason: string }[] }[]} repeated
 */
function redesignCallout(repeated) {
  return callout(
    'warning',
    '설계부터 다시 합의하세요',
    h(
      'span',
      {},
      repeated.map((r, i) => [i ? h('br') : null, `${r.id}을 ${r.returns.length}번 되돌렸습니다. 다시 고치게 하기 전에 원하는 동작부터 정하세요.`, returnLines(r.returns)]),
    ),
  );
}

/** States in which a task has ended; the server takes a discard in every other one. */
const ENDED = new Set(['discarded', 'expired', 'merged']);

const discardButton = button(BUTTON.critical, '작업 폐기', () => void discardTask());
/**
 * Discard is rare and cannot be undone: folded under 위험 영역 at the end of 작업 정보 on the
 * judgment screen, of 개요 on any other screen of a task that has not ended.
 */
const discardSection = fold(
  { title: '위험 영역', class: 'hl-x-danger' },
  h('div', { class: 'hl-stack-tight' }, h('div', { class: 'hl-row' }, discardButton), h('p', { class: 'hl-muted hl-small' }, '이 인계를 끝냅니다. 폐기한 작업은 판정하거나 반영할 수 없습니다.')),
);

async function discardTask() {
  const j = judge;
  const taskId = (j?.task ?? latest)?.taskId;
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

/** @param {any} task */
function prLink(task) {
  const event = [...(task.events ?? [])].reverse().find((/** @type {any} */ e) => e.type === 'pr_created');
  if (!event?.url) return null;
  return h('p', {}, 'PR: ', h('a', { href: webHref(event.url), rel: 'noreferrer noopener', target: '_blank' }, event.url));
}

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

// ------------------------------------------------------------------ explanation and judgment

/**
 * A view switch styled as a SEED segmented control, with any options. `tones` colour an option's
 * label while it is chosen. With `key`, each option gets `data-key="<key>:<value>"`, which keeps
 * focus across a redraw.
 * @param {{ label: string, options: [string, string][], value: string | null, tones?: Record<string, Tone>, key?: string, onchange: (value: string) => void }} o
 */
function choiceControl({ label, options, value, tones = {}, key, onchange }) {
  const root = h('div', { class: 'seed-segmented-control__root hl-decision hl-choice', role: 'radiogroup', 'aria-label': label });
  root.style.setProperty('--segment-count', String(options.length));
  root.append(h('div', { class: 'seed-segmented-control__indicator', 'aria-hidden': 'true' }));
  /** @type {HTMLButtonElement[]} */
  const items = options.map(([v, text]) => h('button', { type: 'button', role: 'radio', class: 'seed-segmented-control__item', 'data-value': v, 'data-tone': tones[v], 'data-key': key && `${key}:${v}` }, text));
  root.append(...items);
  /** @param {string | null} v */
  const set = (v) => {
    const index = options.findIndex(([o]) => o === v);
    items.forEach((item, i) => {
      item.setAttribute('aria-checked', String(i === index));
      item.toggleAttribute('data-checked', i === index);
      item.tabIndex = i === (index < 0 ? 0 : index) ? 0 : -1;
    });
    root.toggleAttribute('data-has-value', index >= 0);
    root.style.setProperty('--segment-index', String(Math.max(index, 0)));
  };
  items.forEach((item, i) => {
    item.addEventListener('click', () => {
      set(options[i][0]);
      onchange(options[i][0]);
    });
  });
  set(value);
  return root;
}

/**
 * An answer picked from a few options, each shown with what it means: a SEED radio group whose
 * native inputs lie invisible over the marks, as in keepBox. Starts empty when `value` is null.
 * Each input gets `data-key="<name>:<value>"`, which keeps focus across a redraw.
 * @param {{ label: string, name: string, options: [string, string][], help: Record<string, string>, value: string | null, disabled?: boolean, onchange: (value: string) => void }} o
 */
function radioGroup({ label, name, options, help, value, disabled = false, onchange }) {
  const parts = options.map(([v, text]) => {
    const icon = svgEl('svg', { class: 'seed-radiomark__icon seed-radiomark__icon--tone_brand seed-radiomark__icon--size_medium', viewBox: '0 0 8 8', 'aria-hidden': 'true' }, svgEl('circle', { cx: 4, cy: 4, r: 4 }));
    const descId = `${name}-${v}-help`;
    const input = h('input', { type: 'radio', class: 'hl-mark-input', name, value: v, 'aria-label': text, 'aria-describedby': descId, 'data-key': `${name}:${v}`, disabled });
    input.checked = v === value;
    const mark = h('div', { class: 'seed-radiomark__root seed-radiomark__root--tone_brand seed-radiomark__root--size_medium' }, icon, input);
    const caption = h('span', { class: 'seed-radio__label seed-radio__label--size_medium seed-radio__label--weight_regular hl-radio-label' }, h('span', {}, text), h('span', { class: 'hl-radio-help', id: descId }, help[v]));
    const root = h('label', { class: 'seed-radio__root seed-radio__root--size_medium' }, mark, caption);
    for (const el of [root, mark, icon, caption]) el.toggleAttribute('data-disabled', disabled);
    return { input, marks: [mark, icon], root };
  });
  const sync = () => {
    for (const p of parts) for (const el of p.marks) el.toggleAttribute('data-checked', p.input.checked);
  };
  for (const p of parts) {
    p.input.addEventListener('change', () => {
      sync();
      onchange(p.input.value);
    });
  }
  sync();
  return h('div', { class: 'seed-radio-group hl-radios', role: 'radiogroup', 'aria-label': label }, parts.map((p) => p.root));
}

/** What the spec becomes when a reverted step cites it. @type {[string, string][]} */
const SPEC_CHOICE_OPTIONS = [['spec-wrong', 'spec이 틀렸다'], ['defer', '미룬다'], ['snapshot', 'spec은 스냅샷']];
/** @type {Record<string, string>} */
const SPEC_CHOICE_HELP = {
  'spec-wrong': '원래 하면 안 되는 동작입니다. 에이전트가 spec의 인용한 줄을 고치거나 지우고 "거절: <이유>"를 남깁니다. 줄이 그대로면 다시 인계할 수 없습니다.',
  defer: '맞는 동작이지만 이번에는 하지 않습니다. 에이전트가 인용한 줄에 "보류: <후속 이슈>"를 표시합니다. 줄이 그대로면 다시 인계할 수 없습니다.',
  snapshot: 'spec을 고치지 않습니다. PR 본문에 "spec의 이 부분은 구현하지 않음"이 남습니다.',
};
/** The spec's lifetime once everything is accepted. @type {[string, string][]} */
const AFTER_MERGE_OPTIONS = [['delete', '삭제'], ['archive', '보관'], ['keep', '유지']];
/** @type {Record<string, string>} */
const AFTER_MERGE_HELP = {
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
const VERDICT_OPTIONS = {
  step: [['understood', '이해함', 'ok'], ['question', '질문 있음', 'ask'], ['revert', '되돌림', 'back']],
  unexplained: [['checked', '확인함', 'ok'], ['ask', '설명 요청', 'ask']],
};
/** @type {Record<string, string>} */
const VERDICT_LABEL = { understood: '이해함', question: '질문 있음', revert: '되돌림', checked: '확인함', ask: '설명 요청', split: '분리' };
const ACCEPTING = new Set(['understood', 'checked']);
/** Verdicts whose text is required. */
const NEEDS_TEXT = new Set(['question', 'revert']);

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
 * @property {{ nav: HTMLElement, tabs: HTMLElement, tabIndicator: HTMLElement, panel: HTMLElement, scroller: HTMLElement, prev: HTMLButtonElement, next: HTMLButtonElement, save: HTMLButtonElement, saveWrap: HTMLElement, saveHelp: HTMLElement, saveWhy: HTMLElement, stepnav: HTMLElement | null }} el
 * @property {boolean} dirty
 * @property {boolean} busy
 */

/** @type {JudgeForm | null} */
let judge = null;

/** @param {string[]} run */
const commandText = (run) => run.map((a) => (/[\s"'$`\\]/.test(a) ? JSON.stringify(a) : a)).join(' ');

/** @param {any} run */
function outputBlock(run) {
  const tail = run.error ? `실행 못 함: ${run.error}` : run.timedOut ? '시간 초과' : run.exitCode !== 0 ? `종료 코드 ${run.exitCode}` : null;
  return h('div', { class: 'hl-stack-tight' }, h('pre', { class: 'hl-output' }, run.stdout || h('span', { class: 'hl-muted' }, '(출력 없음)')), tail ? h('span', { class: 'hl-muted hl-small' }, tail, run.stderr ? ` — ${run.stderr.slice(0, 300)}` : '') : null);
}

/** The chevron between flow nodes and modules. */
const chevron = () => {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'hl-x-chev');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('viewBox', '0 0 18 18');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.append(svgEl('path', { d: 'M6 3 L12 9 L6 15' }));
  return svg;
};

/**
 * A label on the judgment screen; `mono` sets code names in the code font.
 * @param {string} label @param {Tone} [tone] @param {Record<string, unknown> & { mono?: boolean }} [props]
 */
const chip = (label, tone = 'neutral', { mono = false, ...props } = {}) =>
  h('span', { class: `${CHIP[tone]}${mono ? ' hl-x-chip--mono' : ''}`, ...props }, h('span', { class: 'seed-badge__label' }, label));

/** @param {{ file: string, lines?: [number, number] | null }} loc */
const locText = (loc) => (loc.lines ? `${loc.file}:${loc.lines[0]}${loc.lines[1] !== loc.lines[0] ? `-${loc.lines[1]}` : ''}` : loc.file);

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
function evidenceChip({ f, evidence: ev, key }) {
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
const SIDE_LABEL = { before: '수정 전', after: '수정 후' };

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
function diffMarked(before, after, side, words = true) {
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
function beforeAfterValue({ before, after, side, format }) {
  /** @param {string | boolean | null} v */
  const show = (v) => (v === null ? h('span', { class: 'hl-muted' }, '없음') : format ? format(v) : String(v));
  if (before === after) return show(side === 'after' ? after : before);
  const marked = !format && before !== null && after !== null;
  if (side === 'before') return marked ? diffMarked(String(before), String(after), 'before') : show(before);
  return [before === null ? null : h('s', { class: 'hl-x-was' }, show(before)), marked ? diffMarked(String(before), String(after), 'after') : show(after)];
}

/** The note beside a changed row. @param {Side} side */
const changeNote = (side) => h('span', { class: `hl-x-note hl-x-note--${side}` }, side === 'after' ? '바뀜' : '수정 후 달라짐');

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
const codeHunk = ({ head, title, body, foot }) =>
  h(
    'div',
    { class: 'hl-x-code' },
    title ? h('div', { class: 'hl-x-code-head hl-x-code-head-row' }, h('span', { class: 'hl-x-code-title' }, title), head) : h('div', { class: 'hl-x-code-head' }, head),
    body,
    foot ? h('div', { class: 'hl-x-code-foot hl-x-prose' }, foot) : null,
  );

/** The lines of a code box, scrolling sideways. @param {Child} rows */
const codeRows = (rows) => h('div', { class: 'hl-x-code-body seed-scroll-fog' }, rows);

/** @param {Child} n @param {Child} text @param {string} [sign] */
const codeLine = (n, text, sign) => [h('span', { class: 'hl-x-ln-n', 'aria-hidden': 'true' }, n), sign === undefined ? null : h('span', { class: 'hl-x-ln-sign', 'aria-hidden': 'true' }, sign), h('span', {}, text)];

/**
 * Lines as Heirloom cut them from the diff: context, added and deleted lines, with the head line
 * number when there is one.
 * @param {CodeLine[]} lines
 */
const diffLines = (lines) =>
  codeRows(
    lines.length
      ? lines.map((l) => h('div', { class: `hl-x-ln hl-x-ln--${l.kind}` }, codeLine(l.n ?? '', l.text, l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' ')))
      : h('div', { class: 'hl-x-ln hl-muted' }, '(표시할 줄 없음)'),
  );

/**
 * One side of the lines: before the change the context and deleted lines with their merge-base
 * numbers, after it the context and added lines with their head numbers. A changed line is marked
 * inside, against the line it replaced.
 * @param {CodeLine[]} code
 * @param {Side} side
 */
function sideLines(code, side) {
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
function flowLane({ flow, lanes, side, selected, onselect }) {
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
  // Ticks by importance; one too close to a placed tick is left out.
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
  for (const t of wanted) if (!ticks.some((p) => p.v === t.v || Math.abs(at(p.v) - at(t.v)) < 8)) ticks.push(t);
  const axis = h(
    'div',
    { class: 'hl-x-axis' },
    ticks.map((t) =>
      h('span', { class: `hl-x-tick${t.strong ? ` hl-x-tick--strong hl-x-tick--${side}` : ''}`, style: t.v <= c.min ? 'left:0' : t.v >= c.max ? 'right:0' : `left:${at(t.v)}%;transform:translateX(-50%)` }, t.label),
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
  const W = Math.min(220, Math.max(112, ...states.map((s) => [...s.label].length * 15 + 28)));
  // A name wider than the widest box goes on more lines, and every box grows to the most lines.
  const lines = states.map((s) => stateLines(s.label, W - 28));
  const LINE = 18;
  const H = 48 + (Math.max(...lines.map((l) => l.length)) - 1) * LINE;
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
  const topRoom = (up.length ? Math.max(...up.map(lift)) : 0) + 16;
  const bottomRoom = (down.length ? Math.max(...down.map(lift)) : 0) + 16;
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
function compareView({ f, compare: c }) {
  const draw = COMPARE[/** @type {CompareKind} */ (c?.type)];
  return codeHunk({
    title: '동작',
    head: c?.evidence ? badge('positive', '실행 확인') : badge('neutral', '에이전트 설명 · 실행으로 확인 안 됨'),
    body: h('div', { class: `hl-x-behave seed-scroll-fog${c?.evidence ? '' : ' hl-x-behave--claimed'}` }, draw ? draw(f, c) : callout('warning', `알 수 없는 형식: ${c?.type}`)),
  });
}

// ---------------------------------------------- 수정 전·후

/**
 * The 수정 전 / 수정 후 switch: the behavior and the code both follow it. The side chosen takes
 * the colour its values have in the columns.
 * @param {JudgeForm} f
 */
const sideSwitch = (f) =>
  choiceControl({
    label: '코드 시점',
    key: 'side',
    options: [['before', SIDE_LABEL.before], ['after', SIDE_LABEL.after]],
    tones: { before: 'warning', after: 'positive' },
    value: f.side,
    onchange: (s) => {
      f.side = /** @type {Side} */ (s);
      redraw(f);
    },
  });

/** @param {JudgeForm} f */
function panelCompare(f) {
  const j = f.task.judge;
  const c = j.compare;
  /** @type {any} */
  const sel = j.flow.find((/** @type {any} */ n) => n.id === f.node) ?? j.flow[0];
  return [
    panelHead(f, '수정 전·후', sideSwitch(f)),
    flowLane({
      flow: j.flow,
      lanes: j.lanes,
      side: f.side,
      selected: f.node,
      onselect: (id) => {
        f.node = id;
        f.row = null;
        redraw(f);
      },
    }),
    h(
      'div',
      { class: 'hl-x-split' },
      compareView({ f, compare: c }),
      sel
        ? codeHunk({
            title: '이렇게 동작한 코드',
            head: h('span', {}, `${locText(sel)} · ${f.side === 'after' ? 'head' : '기준 커밋'}`),
            body: sideLines(sel.code, f.side),
            foot: sel.explain,
          })
        : null,
    ),
    evidenceChip({ f, evidence: c?.evidence, key: 'compare' }),
    j.inferences.length
      ? h(
          'div',
          { class: 'hl-stack-tight' },
          h('h3', { class: 'hl-x-h3' }, '실행으로 확인하지 못한 것'),
          h('ul', { class: 'hl-x-list' }, j.inferences.map((/** @type {any} */ x) => h('li', {}, x.text, h('span', { class: 'hl-muted' }, ` · ${x.reason}`)))),
        )
      : null,
    j.notes ? h('div', { class: 'hl-stack-tight' }, h('h3', { class: 'hl-x-h3' }, '에이전트 메모'), h('p', { class: 'hl-x-prose' }, j.notes)) : null,
  ];
}

// ---------------------------------------------- 이해 점검, 설명되지 않은 변경

/**
 * @typedef {object} JudgedItem
 * @property {string} id
 * @property {'step' | 'unexplained'} kind
 * @property {any} data
 */

/** Every step and unexplained change, in screen order. @param {JudgeForm} f @returns {JudgedItem[]} */
const allItems = (f) => [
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
const verdictOf = (f, item) => (item.data.carried ? item.data.carried.verdict : f.verdicts.get(item.id) ?? null);

/** @param {JudgeForm} f @returns {'accepted' | 'asked' | 'returned'} */
function outcomeOf(f) {
  const vs = allItems(f).map((i) => verdictOf(f, i)).filter((v) => v !== null);
  if (vs.includes('revert')) return 'returned';
  return vs.some((v) => !ACCEPTING.has(v)) ? 'asked' : 'accepted';
}

/** Whether nothing chosen so far keeps the work from being accepted. @param {JudgeForm} f */
const mayAccept = (f) => outcomeOf(f) === 'accepted';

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
function judgmentBar({ f, item }) {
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
  const bar = (fields) => h('div', { class: 'hl-x-judge' }, h('div', { class: 'hl-x-judge-row' }, what, pills), fields);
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

/**
 * What the person said about this item last round, with the agent's answer.
 * @param {any} data a step or an unexplained change
 */
function lastRound(data) {
  if (!data.previous && !data.reply) return null;
  const p = data.previous;
  return h(
    'div',
    { class: 'hl-x-round' },
    p
      ? h('div', { class: 'hl-x-round-row' }, h('span', { class: 'hl-x-round-label' }, p.verdict === 'revert' ? '지난번 되돌린 이유' : '지난번 질문'), h('span', {}, p.reason ?? VERDICT_LABEL[p.verdict] ?? p.verdict))
      : null,
    data.reply ? h('div', { class: 'hl-x-round-row' }, h('span', { class: 'hl-x-round-label' }, '에이전트 답'), h('span', {}, data.reply)) : null,
  );
}

/**
 * A step reverted before: once more would be as often as the screen allows before agreeing on
 * the design, so recommend that first.
 * @param {any} step
 * @param {number} limit
 * @param {string | null} verdict
 */
function stepRedesign(step, limit, verdict) {
  /** @type {{ reason: string }[]} */
  const past = step.returns ?? [];
  if (!past.length || past.length < limit - 1) return null;
  const times = past.length + (verdict === 'revert' ? 1 : 0);
  const lead = times > past.length ? `이번이 ${times}번째 되돌림입니다.` : `이 단계를 이미 ${past.length}번 되돌렸습니다.`;
  return callout('warning', '설계부터 다시 합의하세요', h('span', {}, `${lead} 다시 고치게 하기 전에 원하는 동작부터 정하세요.`, returnLines(past)));
}

/** @param {any[] | undefined} sources */
const sourceList = (sources) =>
  sources?.length
    ? h(
        'ul',
        { class: 'hl-x-sources' },
        sources.map((s) =>
          h('li', {}, s.quote ? h('q', {}, s.quote) : null, h('span', { class: 'hl-muted hl-small' }, s.ref === '@conversation' ? ' 대화' : ` ${s.ref}${s.lines ? ` ${s.lines[0] === s.lines[1] ? s.lines[0] : `${s.lines[0]}-${s.lines[1]}`}행` : ''}`)),
        ),
      )
    : null;

/**
 * The buttons that pick a step, then after a divider the changed lines no step explains.
 * @param {JudgeForm} f
 */
function drawStepNav(f) {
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

/** A step's before and after, as the agent wrote them. @param {any} s */
const beforeAfter = (s) =>
  s.before || s.after
    ? h(
        'dl',
        { class: `hl-x-ba${s.evidence ? '' : ' hl-x-ba--claimed'}` },
        s.before ? [h('dt', {}, '수정 전'), h('dd', {}, s.before)] : null,
        s.after ? [h('dt', {}, '수정 후'), h('dd', { class: 'hl-x-ba-after' }, s.before ? diffMarked(s.before, s.after, 'after') : s.after)] : null,
      )
    : null;

/**
 * 줄 짚기: every changed hunk of the handoff at head, grouped by file, each line a button to click.
 * @param {JudgeForm} f
 * @param {any} s the step asked
 */
function pickBlock(f, s) {
  /** @type {Map<string, any[]>} */
  const files = new Map();
  for (const hunk of f.task.judge.pathCheck.pool) files.set(hunk.file, [...(files.get(hunk.file) ?? []), hunk]);
  return h(
    'section',
    { class: 'hl-x-pick', 'aria-labelledby': `pick-${s.id}` },
    h('h4', { class: 'hl-x-pick-title', id: `pick-${s.id}` }, '이 동작이 결정되는 줄을 고르세요'),
    h(
      'div',
      { class: 'hl-x-pick-files', role: 'group', 'aria-label': '바뀐 코드' },
      [...files].map(([file, hunks]) =>
        codeHunk({
          head: file,
          body: codeRows(
            hunks.map((hunk, k) => [
              k ? h('div', { class: 'hl-x-pick-gap', 'aria-hidden': 'true' }, '⋯') : null,
              hunk.lines.map((/** @type {{ n: number, text: string }} */ l) =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'hl-x-ln hl-x-pick-ln',
                    'data-key': `pick:${file}:${l.n}`,
                    'aria-label': `${file} ${l.n}행: ${l.text.trim() || '빈 줄'}`,
                    disabled: f.busy,
                    onclick: () => void pickLine(f, s.id, file, l.n),
                  },
                  h('span', { class: 'hl-x-ln-n', 'aria-hidden': 'true' }, l.n),
                  h('span', { 'aria-hidden': 'true' }, l.text),
                ),
              ),
            ]),
          ),
        }),
      ),
    ),
    h('div', { class: 'hl-row' }, button(BUTTON.outline, '모르겠음', () => void pickLine(f, s.id, null, null), { 'data-key': `pick:${s.id}:unknown`, disabled: f.busy })),
  );
}

/** Where a pick had to land, as `file:line` names. @param {any} s */
const answerText = (s) => (s.answer ?? []).map(locText).join(', ');

/** What the pick of a step came to: right, or wrong with the line picked and the answer. @param {any} s */
function pickResult(s) {
  const c = s.pathCheck;
  const picked = c.line === null ? '모르겠음' : `고른 줄 ${c.file}:${c.line}`;
  return h(
    'div',
    { class: `hl-x-pick-result hl-x-pick-result--${c.hit ? 'hit' : 'miss'}`, role: 'status', 'data-key': `result:${s.id}` },
    badge(c.hit ? 'positive' : 'warning', c.hit ? '줄 짚기 맞음' : '줄 짚기 틀림'),
    h('span', {}, c.hit ? picked : `${picked} · 정답 ${answerText(s)}`),
  );
}

/**
 * Record the line picked for a step and show the step whole. The judgment chosen so far stays,
 * so the task is not reloaded: the step from the answer takes its place.
 * @param {JudgeForm} f
 * @param {string} stepId
 * @param {string | null} file
 * @param {number | null} line
 */
async function pickLine(f, stepId, file, line) {
  if (f.busy) return;
  f.busy = true;
  clearBanner();
  refreshChrome(f);
  try {
    const r = await post(`/api/tasks/${encodeURIComponent(f.task.taskId)}/path-check`, { stepId, file, line });
    const steps = f.task.judge.steps;
    steps[steps.findIndex((/** @type {any} */ x) => x.id === stepId)] = r.step;
  } catch (err) {
    const e = /** @type {ApiError} */ (err);
    showBanner('critical', '고른 줄을 기록하지 못함', e.message, e.status === 409 ? { label: '새로 불러오기', onclick: () => void loadTask(f.task.taskId, { force: true }).catch(showError) } : undefined);
  }
  f.busy = false;
  redraw(f);
}

/** A step: the feature it is about, how that feature behaved before and after, and why, beside the code it explains. @param {JudgeForm} f @param {JudgedItem} item @param {number} i */
function stepArticle(f, item, i) {
  const s = item.data;
  const j = f.task.judge;
  const head = [
    s.unit ? h('span', { class: 'hl-x-unit' }, s.unit) : null,
    h('h3', { class: 'hl-x-step-title' }, `${i + 1}. ${s.title}`),
    stepRedesign(s, j.redesignAfter, verdictOf(f, item)),
    lastRound(s),
  ];
  // 줄 짚기 first: the claim only, then the changed lines to pick from.
  if (s.pathCheck === null) return h('article', { class: 'hl-x-step', 'aria-label': `${i + 1}단계` }, head, beforeAfter(s), pickBlock(f, s));
  return h(
    'article',
    { class: 'hl-x-step', 'aria-label': `${i + 1}단계` },
    head,
    s.pathCheck ? pickResult(s) : null,
    h(
      'div',
      { class: 'hl-x-split' },
      h(
        'div',
        { class: 'hl-x-step-text' },
        beforeAfter(s),
        h('ul', { class: 'hl-x-body' }, s.body.map((/** @type {string} */ t) => h('li', {}, t))),
        evidenceChip({ f, evidence: s.evidence, key: `step:${s.id}` }),
        sourceList(s.sources),
      ),
      h('div', { class: 'hl-x-step-code' }, s.code.map((/** @type {any} */ loc) => codeHunk({ head: locText(loc), body: diffLines(loc.code) }))),
    ),
    judgmentBar({ f, item }),
  );
}

/** A changed line no step explains: the code itself, to check. @param {JudgeForm} f @param {JudgedItem} item */
const extraArticle = (f, item) =>
  h(
    'article',
    { class: 'hl-x-step hl-x-extra', 'aria-label': item.data.title },
    h('span', { class: 'hl-x-unit hl-x-unit--extra' }, '설명되지 않은 변경'),
    codeHunk({ head: item.data.title, body: diffLines(item.data.code) }),
    lastRound(item.data),
    judgmentBar({ f, item }),
  );

/** @param {JudgeForm} f */
function panelSteps(f) {
  const items = allItems(f);
  const i = Math.min(f.step, items.length - 1);
  const item = items[i];
  f.el.stepnav = h('div', { class: 'hl-x-stepnav', role: 'group', 'aria-label': '설명 단계 이동' });
  drawStepNav(f);
  return [panelHead(f, '이해 점검', f.el.stepnav), item.kind === 'step' ? stepArticle(f, item, i) : extraArticle(f, item)];
}

// ---------------------------------------------- 결정 기록

/** @param {any[]} anchors */
function anchorChips(anchors) {
  const tests = anchors.filter((a) => a.test);
  return h(
    'div',
    { class: 'hl-x-chips' },
    anchors.filter((a) => !a.test).map((a) => chip(a.symbol ?? a.file, 'neutral', { mono: true, title: a.symbol ? a.file : undefined })),
    tests.length ? chip(`지키는 테스트 ${tests.length}개`, 'positive', { title: tests.map((a) => a.plain).filter(Boolean).join('\n') || undefined }) : null,
  );
}

/**
 * A checkbox kept in the form: a SEED checkbox whose native input lies invisible over the mark.
 * The mark and its icon take the input's state as data attributes.
 * @param {JudgeForm} f
 * @param {string} label
 * @param {boolean} checked
 * @param {string} key
 * @param {(on: boolean) => void} onchange
 * @param {string} [describedBy]
 */
function keepBox(f, label, checked, key, onchange, describedBy) {
  const input = h('input', { type: 'checkbox', class: 'hl-mark-input', 'data-key': key, disabled: f.busy || !mayAccept(f), 'aria-describedby': describedBy });
  input.checked = checked;
  const icon = svgEl('svg', { class: 'seed-checkmark__icon seed-checkmark__icon--variant_square seed-checkmark__icon--size_medium-variant_square seed-checkmark__icon--variant_square-tone_brand', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svgEl('path', { d: 'M4 12.5 9.5 18 20 6.5' }));
  const mark = h('div', { class: 'seed-checkmark__root seed-checkmark__root--variant_square seed-checkmark__root--size_medium seed-checkmark__root--variant_square-tone_brand' }, icon, input);
  const text = h('span', { class: 'seed-checkbox__label seed-checkbox__label--size_medium seed-checkbox__label--weight_regular' }, label);
  const root = h('label', { class: 'seed-checkbox__root seed-checkbox__root--size_medium hl-x-keep' }, mark, text);
  for (const el of [mark, icon]) el.toggleAttribute('data-checked', checked);
  for (const el of [root, mark, icon, text]) el.toggleAttribute('data-disabled', input.disabled);
  input.addEventListener('change', () => {
    for (const el of [mark, icon]) el.toggleAttribute('data-checked', input.checked);
    onchange(input.checked);
    f.dirty = true;
  });
  return root;
}

/** @param {JudgeForm} f */
function panelDecision(f) {
  const j = f.task.judge;
  const accept = mayAccept(f);
  /** @type {Child[]} */
  const parts = [];
  for (const d of j.decisions) {
    const id = `decision-${d.id}`;
    parts.push(
      h(
        'section',
        { class: 'hl-x-decision' },
        h('h3', { class: 'hl-x-step-title', id }, d.choice),
        h('p', { class: 'hl-x-prose' }, d.question),
        anchorChips(d.anchors),
        sourceList(d.sources),
        keepBox(f, '저장소에 계속 유지', f.keeps.get(d.id) ?? true, `keep:${d.id}`, (on) => f.keeps.set(d.id, on), id),
      ),
    );
  }
  for (const r of j.retires) {
    const id = `retire-${r.id}`;
    parts.push(
      h(
        'section',
        { class: 'hl-x-decision' },
        h('h3', { class: 'hl-x-step-title', id }, r.record?.choice ?? `결정 기록 ${r.id}`),
        h('div', { class: 'hl-x-chips' }, chip(r.id, 'neutral', { mono: true }), r.record?.anchorCheck === 'possibly-stale' ? chip('다시 확인 필요', 'warning') : null),
        h('p', { class: 'hl-x-prose' }, r.reason),
        keepBox(f, '이 결정 기록 지우기', f.retires.get(r.id) ?? true, `retire:${r.id}`, (on) => f.retires.set(r.id, on), id),
      ),
    );
  }
  for (const d of j.discussions) {
    const id = `discussion-${d.id}`;
    parts.push(
      h(
        'section',
        { class: 'hl-x-decision' },
        h('h3', { class: 'hl-x-step-title', id }, d.choice),
        h('blockquote', { class: 'hl-x-quote' }, d.quote),
        h('p', { class: 'hl-small hl-muted' }, h('a', { href: webHref(d.url), target: '_blank', rel: 'noopener noreferrer' }, d.url), d.fetched?.author ? ` · ${d.fetched.author}` : ''),
        anchorChips(d.anchors),
        keepBox(f, '확정된 결정으로 기록', f.discussions.get(d.id) ?? true, `discussion:${d.id}`, (on) => f.discussions.set(d.id, on), id),
      ),
    );
  }
  if (j.specs.length) parts.push(lifetimeBlock(f, accept));
  return [
    panelHead(f, '결정 기록', parts.length && !accept ? badge('warning', '질문이나 되돌림이 있어 이번에는 남기지 않음') : null),
    parts.length ? parts : h('div', { class: 'hl-x-empty' }, chip('남길 결정 기록 없음')),
  ];
}

/** The spec's lifetime, chosen only when everything is accepted. @param {JudgeForm} f @param {boolean} accept */
function lifetimeBlock(f, accept) {
  const j = f.task.judge;
  const owner = h('div', {});
  const drawOwner = () =>
    replace(
      owner,
      f.afterMerge === 'keep'
        ? fieldBlock('spec 소유자 (선택)', textInput({ value: f.owner, oneLine: true, label: 'spec 소유자 (선택)', oninput: (x) => { f.owner = x; f.dirty = true; refreshChrome(f); } }))
        : null,
    );
  drawOwner();
  return h(
    'section',
    { class: 'hl-x-decision' },
    h('h3', { class: 'hl-x-step-title' }, '머지할 때 spec 처리'),
    h('div', { class: 'hl-x-chips' }, j.specs.map((/** @type {string} */ r) => chip(r, 'neutral', { mono: true }))),
    radioGroup({
      label: 'spec 수명',
      name: 'after-merge',
      options: AFTER_MERGE_OPTIONS,
      help: AFTER_MERGE_HELP,
      value: f.afterMerge,
      disabled: !accept || f.busy,
      onchange: (v) => {
        f.afterMerge = v;
        f.dirty = true;
        drawOwner();
        refreshChrome(f);
      },
    }),
    owner,
  );
}

// ---------------------------------------------- 작업 정보

/** Notices, the changed files and discard, behind their own tab. @param {JudgeForm} f */
function panelInfo(f) {
  const task = latest ?? f.task;
  const j = f.task.judge;
  const carried = allItems(f).filter((i) => i.data.carried).length;
  return [
    panelHead(f, '작업 정보', null),
    h(
      'div',
      { class: 'hl-x-chips' },
      chip(`바뀐 파일 ${j.files}개`),
      chip(`설명 단계 ${j.steps.length}개`),
      j.unexplained.length ? chip(`설명되지 않은 변경 ${j.unexplained.length}개`, 'critical') : chip('설명되지 않은 변경 없음', 'positive'),
      carried ? chip(`이전 판정 유지 ${carried}개`) : null,
      j.basedOn ? chip('이전 판정 이후 다시 인계됨', 'neutral', { title: j.basedOn }) : null,
    ),
    j.basedOn && j.unlinked.length ? callout('warning', '설명에 연결되지 않은 파일', j.unlinked.join(', ')) : null,
    noticesBlock(task, { notes: false }),
    boundaryCard(task),
    discardSection,
  ];
}

/** @type {Record<ExplainTab, (f: JudgeForm) => Child>} */
const PANELS = { compare: panelCompare, steps: panelSteps, decision: panelDecision, info: panelInfo };

// ---------------------------------------------- screen frame

/** @param {any} task @returns {JudgeForm} */
function newJudgeForm(task) {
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
      panel: h('section', { class: 'hl-x-panel', role: 'tabpanel', id: 'explain-panel' }),
      scroller: h('div', { class: 'hl-x-scroller' }),
      prev: /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: BUTTON.outline, 'data-key': 'prev' })),
      next: /** @type {HTMLButtonElement} */ (h('button', { type: 'button', class: BUTTON.outline, 'data-key': 'next' })),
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

/** @param {JudgeForm} f */
function tabPosition(f) {
  return EXPLAIN_TABS.findIndex(([id]) => id === f.tab);
}

/** Whether 결정 기록 has nothing to answer: no decision, removal, discussion or spec. @param {any} j */
const nothingToRecord = (j) => !(j.decisions.length || j.retires.length || j.discussions.length || j.specs.length);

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
const panelHead = (f, title, under) =>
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
function refreshChrome(f) {
  const all = progressOf(f);
  const attention = attentionCount(latest);
  const empty = nothingToRecord(f.task.judge);
  let moved = false;
  for (const tab of /** @type {NodeListOf<HTMLElement>} */ (f.el.tabs.querySelectorAll('[role="tab"]'))) {
    const id = /** @type {ExplainTab} */ (tab.dataset.tab);
    const selected = String(f.tab === id);
    const mark = id === 'steps' ? `${all.done}/${all.total}` : id === 'decision' && empty ? '0' : id === 'info' && attention ? `확인 ${attention}` : '';
    tab.toggleAttribute('data-empty', id === 'decision' && empty);
    if (tab.getAttribute('aria-selected') === selected && tab.dataset.mark === mark) continue;
    moved = true;
    tab.setAttribute('aria-selected', selected);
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
function redraw(f) {
  const focused = document.activeElement?.getAttribute('data-key') ?? null;
  f.el.stepnav = null;
  replace(f.el.panel, PANELS[f.tab](f));
  f.el.panel.setAttribute('aria-label', f.tab === 'info' ? '작업 정보' : EXPLAIN_TABS[tabPosition(f)][1]);
  refreshChrome(f);
  noKeyboard(f.el.panel);
  if (focused) /** @type {HTMLElement | null} */ (document.querySelector(`[data-key="${CSS.escape(focused)}"]`))?.focus();
}

/** @param {JudgeForm} f */
function explainScreen(f) {
  const j = f.task.judge;
  document.title = `${j.summary} · Heirloom`;
  /** @param {1 | -1} dir */
  const move = (dir) => {
    const to = neighbour(f, dir);
    if (to) goTab(f, to.tab);
  };
  f.el.prev.addEventListener('click', () => move(-1));
  f.el.next.addEventListener('click', () => move(1));
  f.el.save.addEventListener('click', () => void saveJudgment());
  /** @param {ExplainTab} id */
  const tabButton = (id) => h('button', { type: 'button', role: 'tab', class: TABS.trigger, 'aria-controls': f.el.panel.id, 'data-key': `tab:${id}`, 'data-tab': id, onclick: () => goTab(f, id) });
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
  replace(f.el.scroller, f.el.panel);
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
  if (!judge || judgeBlockers(judge).length) return;
  const f = judge;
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

/** ← 전체 목록, the repository and `branch → base`, and the state. @param {any} task @returns {Child[]} */
function headRow(task) {
  const input = task.input;
  return [
    h(
      'div',
      { class: 'hl-x-head-row' },
      h('a', { href: '/', class: 'hl-back' }, '← 전체 목록'),
      input ? h('span', { class: 'hl-muted hl-small hl-x-where' }, repoName(input.repo.root), ' · ', h('code', {}, input.branch ?? '(분리된 HEAD)'), ' → ', h('code', {}, input.base.ref)) : null,
      h('span', { class: 'hl-x-head-state' }, stateBadge(task.state)),
    ),
  ];
}

/** The task's name on the left of the tab row: two lines at most, whole on hover. @param {string} title */
const navTitle = (title) => h('h1', { class: 'hl-x-h1', title }, title);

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
    const n = attentionCount(latest);
    return [h('span', {}, '개요'), n ? badge('warning', `확인 ${n}`) : null];
  }
  if (id === 'approval') return '판정 내용';
  return [h('span', {}, '탐침 실행 허락'), badge('warning', '대기')];
}

/** Move a SEED tabs indicator under the selected trigger of its list. @param {HTMLElement} list @param {HTMLElement} indicator */
function positionIndicator(list, indicator) {
  const selected = /** @type {HTMLElement | null} */ (list.querySelector('[aria-selected="true"]'));
  if (!selected) return;
  const pad = parseFloat(getComputedStyle(list).paddingLeft) || 0;
  indicator.style.setProperty('--indicator-left', `${selected.offsetLeft - pad}px`);
  indicator.style.setProperty('--indicator-width', `${selected.offsetWidth}px`);
}
window.addEventListener('resize', () => {
  positionIndicator(tabList, tabIndicator);
  if (judge) positionIndicator(judge.el.tabs, judge.el.tabIndicator);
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

/** A task screen fills the window; the list and an error scroll as a page. @param {boolean} on */
function taskScreenMode(on) {
  document.body.classList.toggle('hl-task-screen', on);
}

/** @param {any} task */
function drawStatic(task) {
  if (judge) {
    // The explanation screen: its 작업 정보 tab and badges read the latest task.
    if (judge.tab === 'info') redraw(judge);
    else refreshChrome(judge);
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
    judge = f;
    taskScreenMode(true);
    replace(main, explainScreen(f));
    redraw(f);
    return;
  }
  // A judged task, a draft that cannot be judged here, or one waiting for probes.
  judge = null;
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
async function loadTask(taskId, { force = false } = {}) {
  forcing ||= force;
  const task = await latestOnly(`/api/tasks/${encodeURIComponent(taskId)}`);
  if (!task) return;
  force = forcing;
  forcing = false;
  latest = task;
  const active = judge;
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

// ------------------------------------------------------------------ routing and live updates

/** @param {unknown} err */
function showError(err) {
  judge = null;
  taskScreenMode(false);
  replace(main, h('p', {}, h('a', { href: '/', class: 'hl-back' }, '← 전체 목록')), callout('critical', '불러오지 못함', /** @type {Error} */ (err).message));
}

const route = /^\/r\/[^/]+\/w\/[^/]+\/t\/([^/]+)$/.exec(window.location.pathname);
const currentTask = route ? decodeURIComponent(route[1]) : null;
document.title = currentTask ? `인계 검토 · Heirloom` : '전체 목록 · Heirloom';

/**
 * What the person chose or typed and has not sent: the judgment, or a denial reason. The browser
 * asks before the page goes with it, and this tab keeps it, so the next load of the same task
 * brings it back (after a reload or a restart of the server).
 */
const unsaved = () => Boolean(judge?.dirty || permitReason.text.trim());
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
  const f = judge?.dirty ? judge : null;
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

/** @type {number | undefined} */
let refreshTimer;
function scheduleRefresh() {
  window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => {
    const work = currentTask ? loadTask(currentTask) : renderOverview();
    work.catch((err) => {
      if (currentTask && latest) showBanner('critical', '갱신 실패', /** @type {Error} */ (err).message);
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
