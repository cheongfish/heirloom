// Anchor check of a decision record at recall. Only presence is checked, never
// meaning: a function that keeps its name but changes its behavior is caught only by a test
// anchor that fails. That is why every record has at least one test anchor.

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { hasSymbol } from './draft-check.mjs';
import { readJson } from './fsx.mjs';
import { readIds } from './ids.mjs';
import { taskPaths } from './paths.mjs';
import { headTestsSchema, validate } from './schema.mjs';
import { readIndex } from './store.mjs';
import { HEAD_TESTS_FILE, headTestsOf } from './test-results.mjs';

/** @typedef {{ status: 'pass' | 'fail' | 'skip', ranAt: string, taskId: string }} TestRun */

/**
 * The head test results of a task's last probe run, or null when it has none. Runs from before
 * head-tests.json, and a damaged one, are read from the whole result.json, keeping only `names`.
 * @param {string} dir the task's probes directory
 * @param {Set<string>} names
 * @returns {Promise<import('./test-results.mjs').HeadTests | null>}
 */
async function readHeadTests(dir, names) {
  /** @param {unknown} value */
  const valid = (value) => (value !== undefined && !validate(headTestsSchema, value).length ? /** @type {import('./test-results.mjs').HeadTests} */ (value) : null);
  // Checked first without a failed open: tasks from before the file are many, and an awaited open
  // that fails costs as much as reading the file.
  const file = path.join(dir, HEAD_TESTS_FILE);
  const own = existsSync(file) ? valid(await readJson(file).catch(() => undefined)) : null;
  if (own) return own;
  try {
    const result = await readJson(path.join(dir, 'result.json'));
    return result === undefined ? null : valid(headTestsOf(result, names));
  } catch {
    return null;
  }
}

/**
 * The newest head result of each of `names` across the probe runs of this repository's tasks.
 * Heirloom runs tests only in probe runs, so this is the "last run" a test anchor is held to.
 * @param {string} home
 * @param {import('./git.mjs').RepoInfo} info
 * @param {Set<string>} names the tests of the anchors to check
 * @returns {Promise<Map<string, TestRun>>}
 */
export async function lastTestRuns(home, info, names) {
  /** @type {Map<string, TestRun>} */
  const runs = new Map();
  const ids = names.size ? await readIds(info, home) : null;
  if (!ids) return runs;
  const index = await readIndex(home);
  for (const [key, taskId] of Object.entries(index.tasks)) {
    const worktreeId = key.split('|')[0];
    if (worktreeId !== ids.worktreeId && index.worktrees[worktreeId]?.repoId !== ids.repoId) continue;
    const head = await readHeadTests(taskPaths(home, taskId).probes, names);
    if (!head) continue;
    for (const name of names) {
      const status = Object.hasOwn(head.results, name) ? head.results[name] : undefined;
      const before = runs.get(name);
      if (status && (!before || before.ranAt < head.ranAt)) runs.set(name, { status, ranAt: head.ranAt, taskId });
    }
  }
  return runs;
}

/**
 * The part of a test name the test file spells out: without the " #N" of a repeated name, the
 * last segment of "suite > test" or of a pytest node id, without pytest parameters.
 * @param {string} name
 */
const ownName = (name) => name.replace(/ #\d+$/, '').replace(/^.*(?: > |::)/, '').replace(/\[.*\]$/, '');

/**
 * Check a record's anchors in the working tree.
 * - symbol anchor: the file exists and has the name.
 * - test anchor: the file exists and spells the test name; its last run, when known, passed.
 * Any missing anchor or failing test makes the record `possibly-stale`: the agent neither
 * follows nor ignores it, and asks the person.
 * @param {{ root: string, anchors: { file: string, symbol?: string, test?: string }[], runs: Map<string, TestRun> }} options
 */
export async function checkAnchors({ root, anchors, runs }) {
  /** @type {{ file: string, symbol?: string, test?: string, found: boolean, lastRun?: { status: string, at: string } | null }[]} */
  const checked = [];
  for (const a of anchors) {
    let text = null;
    try {
      text = await readFile(path.join(root, a.file), 'utf8');
    } catch {
      // missing file
    }
    if (a.symbol !== undefined) {
      checked.push({ ...a, found: text !== null && hasSymbol(text, a.symbol) });
      continue;
    }
    const name = String(a.test);
    const run = runs.get(name);
    checked.push({ ...a, found: text !== null && text.includes(ownName(name)), lastRun: run ? { status: run.status, at: run.ranAt } : null });
  }
  const stale = checked.some((a) => !a.found || ('lastRun' in a && a.lastRun?.status === 'fail'));
  return { result: stale ? 'possibly-stale' : 'active', anchors: checked };
}
