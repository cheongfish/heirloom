// The task list (전체 목록).

import { latestOnly } from './api.js';
import { h, replace } from './dom.js';
import { APPLYING, APPLY_HINT, FINISHED, main, repoName, showError, stateBadge, taskHref, timeAgo } from './page.js';
import { BADGE_LARGE, badge } from './seed.js';

/** @typedef {import('./dom.js').Child} Child */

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

export async function renderOverview() {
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
