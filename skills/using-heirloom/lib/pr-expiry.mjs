// The end of tasks whose PR or MR was closed (expired) or merged (merged).
// Only gh (GitHub PRs) or glab (GitLab MRs) tells which. When the tool is missing,
// unauthenticated or offline the task keeps waiting: nothing is guessed.

import { access } from 'node:fs/promises';

import { appendEvent, deriveState, readEvents } from './events.mjs';
import { readJson } from './fsx.mjs';
import { prState } from './github.mjs';
import { mrState, parseMrUrl } from './gitlab.mjs';
import { taskPaths } from './paths.mjs';
import { withTaskLock } from './task-lock.mjs';

/** @param {string} p */
async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * State of a GitHub PR or a GitLab MR, chosen by the shape of its URL.
 * @param {{ cwd: string, url: string, timeoutMs?: number }} options
 * @returns {Promise<'OPEN' | 'CLOSED' | 'MERGED'>}
 */
export function reviewState(options) {
  return parseMrUrl(options.url) ? mrState(options) : prState(options);
}

/**
 * @typedef {object} ExpiryCheck
 * @property {string | null} state task state after the check
 * @property {'OPEN' | 'CLOSED' | 'MERGED' | null} pr null when it could not be checked
 * @property {string | null} reason why it could not be checked
 */

/**
 * Record that a task's change reached its target branch, unless another run already ended it.
 * @param {{ home: string, taskId: string, reason: 'pr_merged' | 'branch_merged', url?: string }} options
 * @returns {Promise<import('./events.mjs').TaskState | null>} the state after
 */
export function recordMerged({ home, taskId, reason, url }) {
  const file = taskPaths(home, taskId).events;
  return withTaskLock(home, taskId, async () => {
    const now = deriveState(await readEvents(file));
    if (now !== 'applied' && now !== 'pr_created') return now;
    return appendEvent(file, { type: 'merged', reason, ...(url ? { url } : {}) });
  });
}

/**
 * Check the PR or MR of a `pr_created` task: record `expired` when it was closed without merge,
 * `merged` when it was merged.
 * @param {{ home: string, taskId: string, lookup?: typeof reviewState }} options
 * @returns {Promise<ExpiryCheck>}
 */
export async function checkPrExpiry({ home, taskId, lookup = reviewState }) {
  const paths = taskPaths(home, taskId);
  const events = await readEvents(paths.events);
  const state = deriveState(events);
  const url = events.filter((e) => e.type === 'pr_created').at(-1)?.url;
  if (state !== 'pr_created' || typeof url !== 'string') return { state, pr: null, reason: 'not_pr_created' };
  const input = /** @type {any} */ (await readJson(paths.input));
  const root = typeof input?.repo?.root === 'string' && (await exists(input.repo.root)) ? input.repo.root : home;
  let pr;
  try {
    pr = await lookup({ cwd: root, url });
  } catch (err) {
    return { state, pr: null, reason: err instanceof Error ? err.message : String(err) };
  }
  if (pr === 'MERGED') return { state: await recordMerged({ home, taskId, reason: 'pr_merged', url }), pr, reason: null };
  if (pr !== 'CLOSED') return { state, pr, reason: null };
  const next = await withTaskLock(home, taskId, async () => {
    const now = deriveState(await readEvents(paths.events));
    if (now !== 'pr_created') return now;
    return appendEvent(paths.events, { type: 'expired', reason: 'pr_closed', url });
  });
  return { state: next, pr, reason: null };
}

/**
 * Check every `pr_created` task, remembering answers: an open or unknown PR is asked again
 * after `ttlMs`. A merged or closed one ends its task, so it is not listed again. Used by the dashboard list.
 * @param {{ home: string, taskIds: string[], cache: Map<string, { pr: string | null, at: number }>, now?: number, ttlMs?: number, lookup?: typeof reviewState }} options
 * @returns {Promise<string[]>} task ids that expired in this call
 */
export async function refreshPrExpiry({ home, taskIds, cache, now = Date.now(), ttlMs = 5 * 60_000, lookup = reviewState }) {
  const due = taskIds.filter((id) => {
    const hit = cache.get(id);
    return !hit || now - hit.at >= ttlMs;
  });
  const results = await Promise.all(
    due.map(async (taskId) => {
      try {
        const check = await checkPrExpiry({ home, taskId, lookup });
        cache.set(taskId, { pr: check.pr, at: now });
        return check.state === 'expired' ? taskId : null;
      } catch {
        cache.set(taskId, { pr: null, at: now });
        return null;
      }
    }),
  );
  return results.filter((id) => id !== null);
}
