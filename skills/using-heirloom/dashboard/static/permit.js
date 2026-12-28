// The probe permit: run the commands the agent asks to, or deny them with a reason.

import { post } from './api.js';
import { h } from './dom.js';
import { clearBanner, loadTask, notify, showBanner } from './page.js';
import { BUTTON, badge, button, confirmDialog, fieldBlock, textInput } from './seed.js';
import { changedFiles } from './task-info.js';

/** @param {string[]} run */
const commandText = (run) => run.map((a) => (/[\s"'$`\\]/.test(a) ? JSON.stringify(a) : a)).join(' ');

/** @typedef {import('./api.js').ApiError} ApiError */

// ------------------------------------------------------------------ probe permit

const PERMIT_ROLE = { setup: '준비', probe: '탐침', tests: '테스트' };
/** Reason typed for a denial, kept across redraws of the same request. */
export const permitReason = { sha: '', text: '' };

/**
 * The probe commands waiting for the person's allowance: every command is shown in full
 * before anything runs.
 * @param {any} task
 */
export function permitPanel(task) {
  const request = task.probePermit.request;
  if (permitReason.sha !== request.sha256) Object.assign(permitReason, { sha: request.sha256, text: '' });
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
      Object.assign(permitReason, { sha: '', text: '' });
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
