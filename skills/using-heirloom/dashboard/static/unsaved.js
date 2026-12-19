// What the person chose or typed and has not sent survives a reload of the same task.

import { currentTask, state } from './page.js';
import { permitReason } from './permit.js';

/** @typedef {import('./judge.js').JudgeForm} JudgeForm */

/**
 * What the person chose or typed and has not sent: the judgment, or a denial reason. The browser
 * asks before the page goes with it, and this tab keeps it, so the next load of the same task
 * brings it back (after a reload or a restart of the server).
 */
export const unsaved = () => Boolean(state.judge?.dirty || permitReason.text.trim());
const UNSAVED_KEY = `heirloom:unsaved:${currentTask}`;
const FORM_MAPS = /** @type {const} */ (['verdicts', 'reasons', 'specChoices', 'keeps', 'retires', 'discussions']);
/** @type {any} */
let kept = currentTask ? JSON.parse(sessionStorage.getItem(UNSAVED_KEY) ?? 'null') : null;
sessionStorage.removeItem(UNSAVED_KEY);
if (kept?.permit) Object.assign(permitReason, kept.permit);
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
export function restoreJudgment(f) {
  const k = kept?.judge;
  if (!k || k.draftSha256 !== f.task.draftSha256) return;
  kept = null;
  Object.assign(f, { afterMerge: k.afterMerge, owner: k.owner, dirty: true, ...Object.fromEntries(FORM_MAPS.map((n) => [n, new Map(k[n])])) });
}

/** Reload the page on purpose, with the input kept and without the browser asking first. */
export function reloadKeepingInput() {
  leaving = true;
  window.location.reload();
}
