// Parts of a task shown on more than one task screen: where it is, its changed files, notices
// and PR link.

import { h } from './dom.js';
import { webHref } from './links.js';
import { repoName, short, stateBadge, timeAgo } from './page.js';
import { badge, callout, fold } from './seed.js';

/** @typedef {import('./seed.js').Tone} Tone */
/** @typedef {import('./dom.js').Child} Child */

/** @param {any} input */
function reviewMatch(input) {
  const reviewed = input.materials.filter((/** @type {any} */ m) => m.role === 'review' && m.reviewedSourceHash);
  if (!reviewed.length) return null;
  return reviewed.every((/** @type {any} */ m) => m.reviewedSourceHash === input.source.hash);
}

/**
 * What the work did, in the agent's words; for a draft without a summary the repository and
 * branch, since a branch like `feat` alone says little.
 * @param {any} task
 */
export function taskTitle(task) {
  const root = task.input?.repo?.root;
  const branch = task.input?.branch;
  const where = root ? (branch ? `${repoName(root)} · ${branch}` : `${repoName(root)} 인계 검토`) : null;
  return task.draft?.summary ?? where ?? branch ?? '인계 검토';
}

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
export function changedFiles(files) {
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
export function boundaryCard(task) {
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
export function attentionCount(task) {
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
export function noticesBlock(task, { notes }) {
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
export const returnLines = (returns) => returns.map((r, i) => [h('br'), `${i + 1}차: ${r.reason}`]);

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

/** @param {any} task */
export function prLink(task) {
  const event = [...(task.events ?? [])].reverse().find((/** @type {any} */ e) => e.type === 'pr_created');
  if (!event?.url) return null;
  return h('p', {}, 'PR: ', h('a', { href: webHref(event.url), rel: 'noreferrer noopener', target: '_blank' }, event.url));
}

// ------------------------------------------------------------------ head of a task screen

/** ← 전체 목록, the repository and `branch → base`, and the state. @param {any} task @returns {Child[]} */
export function headRow(task) {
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
export const navTitle = (title) => h('h1', { class: 'hl-x-h1', title }, title);
