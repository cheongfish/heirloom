// The SEED Design pieces the dashboard draws with. SEED class names are written out in full
// (never assembled from parts) so the layout test can check that each one exists in the vendored CSS.

import { h, svgEl } from './dom.js';

/** @typedef {import('./dom.js').Child} Child */

// ------------------------------------------------------------------ SEED class names

export const BUTTON = {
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
export const BADGE_LARGE = {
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

export const BANNER = {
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

export const TABS = {
  list: 'seed-tabs__list seed-tabs__list--size_medium seed-tabs__list--triggerLayout_hug',
  trigger: 'seed-tabs__trigger seed-tabs__trigger--size_medium seed-tabs__trigger--triggerLayout_hug',
  indicator: 'seed-tabs__indicator seed-tabs__indicator--triggerLayout_hug',
};

const INPUT_ROOT = 'seed-text-input__root seed-text-input__root--variant_outline seed-text-input__root--variant_outline-size_medium';
const INPUT_VALUE = 'seed-text-input__value seed-text-input__value--size_medium seed-text-input__value--variant_outline-size_medium';

/** @param {Tone} tone @param {string} label @param {Record<Tone, string>} [size] */
export const badge = (tone, label, size = BADGE) => h('span', { class: size[tone] }, h('span', { class: 'seed-badge__label' }, label));

/**
 * @param {Tone} tone
 * @param {string} title
 * @param {Child} [description]
 */
export function callout(tone, title, description) {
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
export const button = (cls, label, onclick, props = {}) => h('button', { type: 'button', class: cls, onclick, ...props }, label);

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
export function confirmDialog({ title, description, confirm, danger = false, cancel = true, alert = true }) {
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
/**
 * A text input or textarea in SEED's outline style. Focus is mirrored to data-focus on the
 * root because the focus ring is drawn by the root. `oneLine` is a textarea that wraps long
 * text but takes no line breaks (titles): a single-line input would hide most of a long title.
 * @param {{ value: string, multiline?: boolean, oneLine?: boolean, label: string, placeholder?: string, oninput: (value: string) => void }} o
 */
export function textInput({ value, multiline = false, oneLine = false, label, placeholder, oninput }) {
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
export const fieldBlock = (label, control, description) =>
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
export function fold({ title, prefix, open = false, class: cls, ontoggle }, ...content) {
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

// ------------------------------------------------------------------ choices

/**
 * A view switch styled as a SEED segmented control, with any options. `tones` colour an option's
 * label while it is chosen. With `key`, each option gets `data-key="<key>:<value>"`, which keeps
 * focus across a redraw.
 * @param {{ label: string, options: [string, string][], value: string | null, tones?: Record<string, Tone>, key?: string, onchange: (value: string) => void }} o
 */
export function choiceControl({ label, options, value, tones = {}, key, onchange }) {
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
export function radioGroup({ label, name, options, help, value, disabled = false, onchange }) {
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

/**
 * A label on the judgment screen; `mono` sets code names in the code font.
 * @param {string} label @param {Tone} [tone] @param {Record<string, unknown> & { mono?: boolean }} [props]
 */
export const chip = (label, tone = 'neutral', { mono = false, ...props } = {}) =>
  h('span', { class: `${CHIP[tone]}${mono ? ' hl-x-chip--mono' : ''}`, ...props }, h('span', { class: 'seed-badge__label' }, label));

/**
 * A SEED tab trigger for the panel `tabPanel(id)`. Tabs are picked with a pointer only, so it takes no keyboard focus.
 * @param {string} id @param {() => void} onclick @param {Child} [label]
 */
export const tabTrigger = (id, onclick, label = null) =>
  h('button', { type: 'button', role: 'tab', class: TABS.trigger, id: `tab-${id}`, 'aria-controls': `panel-${id}`, 'aria-selected': 'false', tabindex: '-1', 'data-key': `tab:${id}`, 'data-tab': id, onclick }, label);

/** The panel of tab `id`, named after the tab without its badges. @param {string} id @param {string} label */
export const tabPanel = (id, label) => h('section', { class: 'hl-x-panel', role: 'tabpanel', id: `panel-${id}`, 'aria-label': label, hidden: true });

/**
 * Select tab `id` in its list, move the indicator under it, and show only its panel.
 * @param {HTMLElement} list @param {HTMLElement} indicator @param {Record<string, HTMLElement>} panels @param {string} id
 */
export function showTab(list, indicator, panels, id) {
  for (const t of /** @type {NodeListOf<HTMLElement>} */ (list.querySelectorAll('[role="tab"]'))) t.setAttribute('aria-selected', String(t.dataset.tab === id));
  for (const [key, panel] of Object.entries(panels)) panel.hidden = key !== id;
  window.requestAnimationFrame(() => positionIndicator(list, indicator));
}

/** Move a SEED tabs indicator under the selected trigger of its list. @param {HTMLElement} list @param {HTMLElement} indicator */
export function positionIndicator(list, indicator) {
  const selected = /** @type {HTMLElement | null} */ (list.querySelector('[aria-selected="true"]'));
  if (!selected) return;
  const pad = parseFloat(getComputedStyle(list).paddingLeft) || 0;
  indicator.style.setProperty('--indicator-left', `${selected.offsetLeft - pad}px`);
  indicator.style.setProperty('--indicator-width', `${selected.offsetWidth}px`);
}
