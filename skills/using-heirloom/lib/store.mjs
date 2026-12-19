// ~/.heirloom/index.json: worktree registry, task-key mapping, reminders, and the repositories
// told once how to require the judgment status for merge. `lastFetch` is never filled. It is
// optional on read but still written, because 0.5.7 and earlier require it and one ~/.heirloom
// can be shared by host plugins of different versions. A later release removes it.

import { readJson, withLock, writeJsonAtomic } from './fsx.mjs';
import { homePaths } from './paths.mjs';
import { assertValid, indexSchema } from './schema.mjs';

/**
 * @typedef {object} Index
 * @property {1} schemaVersion
 * @property {Record<string, { repoId: string, path: string, lastSeen: string }>} worktrees
 * @property {Record<string, string>} tasks
 * @property {Record<string, { sourceHash: string, at: string }>} reminders
 * @property {Record<string, string>} lastFetch
 * @property {Record<string, string>} [mergeGateNoticed] repoId → when the merge gate notice was given
 */

/** @returns {Index} */
export function emptyIndex() {
  return { schemaVersion: 1, worktrees: {}, tasks: {}, reminders: {}, lastFetch: {} };
}

/**
 * @param {string} home
 * @returns {Promise<Index>}
 */
export async function readIndex(home) {
  const file = homePaths(home).index;
  const value = await readJson(file);
  if (value === undefined) return emptyIndex();
  assertValid(indexSchema, value, file);
  return /** @type {Index} */ ({ lastFetch: {}, ...value });
}

/**
 * Read-modify-write the index under its lock.
 * @template T
 * @param {string} home
 * @param {(index: Index) => Promise<T> | T} fn mutate `index` in place
 * @returns {Promise<T>}
 */
export async function updateIndex(home, fn) {
  const file = homePaths(home).index;
  return withLock(file, async () => {
    const index = await readIndex(home);
    const result = await fn(index);
    assertValid(indexSchema, index, file);
    await writeJsonAtomic(file, index);
    return result;
  });
}

/** @typedef {{ worktreeId: string, branch: string | null, specRef: string | null }} TaskKey */

/** @param {TaskKey} key */
export function taskKey({ worktreeId, branch, specRef }) {
  return `${worktreeId}|${branch ?? ''}|${specRef ?? ''}`;
}

/**
 * Task ids registered for a worktree.
 * @param {Index} index
 * @param {string} worktreeId
 * @returns {{ key: string, taskId: string }[]}
 */
export function tasksForWorktree(index, worktreeId) {
  return Object.entries(index.tasks)
    .filter(([key]) => key.startsWith(`${worktreeId}|`))
    .map(([key, taskId]) => ({ key, taskId }));
}

/**
 * Mark that this repository got the merge gate notice. True only for the call that marked it,
 * so the notice comes once per repository.
 * @param {string} home
 * @param {string} repoId
 * @returns {Promise<boolean>}
 */
export async function claimMergeGateNotice(home, repoId) {
  return updateIndex(home, (index) => {
    index.mergeGateNoticed ??= {};
    if (index.mergeGateNoticed[repoId]) return false;
    index.mergeGateNoticed[repoId] = new Date().toISOString();
    return true;
  });
}
