// Usage numbers over the local task store: how far handoffs got, how the person judged each
// question, how often a prediction was wrong, and how long handoffs and judging took.
// Read-only. Judgment files are counted, not verified: the numbers approve nothing.

import { readdir } from 'node:fs/promises';
import path from 'node:path';

import { deriveState, readEvents } from './events.mjs';
import { readJson } from './fsx.mjs';
import { homePaths, taskPaths } from './paths.mjs';
import { VERDICTS } from './schema.mjs';

/** @typedef {import('./events.mjs').TaskEvent} TaskEvent */
/** @typedef {{ outcome: string, items: { kind: string, verdict: string, correct: boolean | null }[] }} JudgmentFacts */
/** @typedef {{ taskId: string, events: TaskEvent[], judgments: JudgmentFacts[] }} TaskFacts */

/** Steps of a handoff in order, each with the events that show a task reached it. */
const FUNNEL = /** @type {const} */ ([
  ['prepared', ['prepared']],
  ['probesAllowed', ['probe_permit_decided']],
  ['awaitingJudgment', ['awaiting_approval']],
  ['judged', ['approved', 'returned']],
  ['prCreated', ['pr_created']],
]);

const JUDGED = new Set(['approved', 'returned']);

/** @param {string} a @param {string} b */
const minutesBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 6000) / 10;

/** @param {number[]} values */
function spread(values) {
  if (values.length === 0) return { count: 0, median: null, max: null };
  const sorted = [...values].sort((x, y) => x - y);
  const mid = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[mid] : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 10) / 10;
  return { count: sorted.length, median, max: sorted[sorted.length - 1] };
}

/** @param {number} part @param {number} whole */
const rate = (part, whole) => (whole === 0 ? null : Math.round((part / whole) * 1000) / 1000);

/**
 * Minutes from each `awaiting_approval` to the judgment that ended it. Includes time the
 * screen sat unopened, so it is an upper bound on the person's time.
 * @param {TaskEvent[]} events
 */
function judgingMinutes(events) {
  /** @type {number[]} */
  const out = [];
  /** @type {string | null} */
  let since = null;
  for (const e of events) {
    if (e.type === 'awaiting_approval') since = e.at;
    else if (JUDGED.has(e.type) && since !== null) {
      out.push(minutesBetween(since, e.at));
      since = null;
    }
  }
  return out;
}

/**
 * Minutes from the first `prepared` to the first PR. Tasks without a PR are left out.
 * @param {TaskEvent[]} events
 */
function handoffMinutes(events) {
  const start = events.find((e) => e.type === 'prepared');
  const pr = events.find((e) => e.type === 'pr_created');
  return start && pr ? minutesBetween(start.at, pr.at) : null;
}

/** @param {TaskEvent[]} events */
function stateOf(events) {
  try {
    return deriveState(events) ?? 'none';
  } catch {
    return 'unreadable';
  }
}

/**
 * @param {TaskFacts[]} tasks
 */
export function summarizeStats(tasks) {
  const funnel = Object.fromEntries(FUNNEL.map(([step]) => [step, 0]));
  /** @type {Record<string, number>} */
  const states = {};
  const byVerdict = Object.fromEntries(VERDICTS.map((v) => [v, 0]));
  /** @type {Record<string, Record<string, number>>} */
  const byKind = {};
  const judgments = { total: 0, accepted: 0, returned: 0 };
  const predictions = { total: 0, correct: 0, wrong: 0 };
  /** @type {number[]} */
  const handoff = [];
  /** @type {number[]} */
  const judging = [];

  for (const task of tasks) {
    const types = new Set(task.events.map((e) => e.type));
    for (const [step, marks] of FUNNEL) if (marks.some((t) => types.has(t))) funnel[step] += 1;
    const state = stateOf(task.events);
    states[state] = (states[state] ?? 0) + 1;
    const minutes = handoffMinutes(task.events);
    if (minutes !== null) handoff.push(minutes);
    judging.push(...judgingMinutes(task.events));

    for (const j of task.judgments) {
      judgments.total += 1;
      if (j.outcome === 'accepted') judgments.accepted += 1;
      else if (j.outcome === 'returned') judgments.returned += 1;
      for (const item of j.items) {
        byVerdict[item.verdict] = (byVerdict[item.verdict] ?? 0) + 1;
        const kind = (byKind[item.kind] ??= {});
        kind[item.verdict] = (kind[item.verdict] ?? 0) + 1;
        if (item.kind === 'predict' && typeof item.correct === 'boolean') {
          predictions.total += 1;
          predictions[item.correct ? 'correct' : 'wrong'] += 1;
        }
      }
    }
  }

  const questions = Object.values(byVerdict).reduce((a, b) => a + b, 0);
  return {
    tasks: tasks.length,
    funnel,
    states,
    judgments,
    questions: { total: questions, byVerdict, byKind },
    rates: {
      wrongPrediction: rate(predictions.wrong, predictions.total),
      myMisunderstanding: rate(byVerdict['my-misunderstanding'], questions),
      sentBack: rate(byVerdict.revert + byVerdict.split, questions),
    },
    predictions,
    minutes: { handoffToPr: spread(handoff), judging: spread(judging) },
  };
}

/**
 * Judgment files of one task (schema 2 only), reduced to what the stats count.
 * @param {string} dir approvals directory
 * @returns {Promise<JudgmentFacts[]>}
 */
async function readJudgments(dir) {
  let names;
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  /** @type {JudgmentFacts[]} */
  const out = [];
  for (const name of names.filter((n) => /^ap-[0-9a-z]+\.json$/.test(n)).sort()) {
    /** @type {any} */
    const a = await readJson(path.join(dir, name)).catch(() => undefined);
    if (a?.kind !== 'judgment' || a.schemaVersion !== 2 || !Array.isArray(a.items)) continue;
    out.push({
      outcome: String(a.outcome),
      items: a.items.map((/** @type {any} */ i) => ({
        kind: String(i.kind),
        verdict: String(i.verdict),
        correct: typeof i.correct === 'boolean' ? i.correct : null,
      })),
    });
  }
  return out;
}

/**
 * @param {string} home
 * @returns {Promise<TaskFacts[]>}
 */
export async function readTaskFacts(home) {
  let ids;
  try {
    ids = await readdir(homePaths(home).tasks);
  } catch {
    return [];
  }
  /** @type {TaskFacts[]} */
  const out = [];
  for (const taskId of ids.filter((n) => /^t-\d{8}-/.test(n)).sort()) {
    let p;
    try {
      p = taskPaths(home, taskId);
    } catch {
      continue;
    }
    const events = await readEvents(p.events).catch(() => []);
    out.push({ taskId, events, judgments: await readJudgments(p.approvals) });
  }
  return out;
}
