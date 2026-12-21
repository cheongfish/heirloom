// 줄 짚기: before a step of the explanation opens, the person clicks the line where its behavior
// is decided. The lines offered are this handoff's changed hunks at head, without diff marks; the
// answer is the step's own `locs`, which the draft check already held against the diff, so no
// LLM writes it. Which steps are asked is fixed by the draft, so a reload cannot pick others.

import { sha256Hex } from './canonical.mjs';
import { EXCERPT_MAX, deletionAt } from './diff.mjs';
import { isMarkdownCodePath } from './schema.mjs';

/** @typedef {import('./diff.mjs').FileDiff} FileDiff */
/** @typedef {import('./diff.mjs').Hunk} Hunk */

/** Steps asked in one judgment at most. */
export const PATH_CHECK_MAX = 2;
/** Head lines shown before and after each change. */
const CONTEXT = 2;
/** How far from a changed line a pick still counts. */
const SLACK = 2;

/** @typedef {{ file: string, lines: { n: number, text: string }[] }} PoolHunk lines offered to click, numbered at head */
/** @typedef {{ file: string, lines: [number, number], changed: number[] }} StepAnchor a step location and the changed head lines it covers */
/** @typedef {{ file: string, line: number | null, hit: boolean }} PathCheck what the person clicked; `line: null` is 모르겠음 */

/**
 * The head lines that stand for a hunk's change: its added lines that are not blank (all of them
 * when every one is blank), or for a deletion the lines on either side of where it was. A hunk
 * whose lines are all blank stands for nothing, and so does one adding more lines than a code box
 * shows, as too long to offer.
 * @param {Hunk} h
 * @param {number} length head lines of the file
 * @returns {number[]}
 */
function changedLines(h, length) {
  const added = h.lines.filter((l) => l.kind === 'add');
  if (added.length > EXCERPT_MAX || h.lines.every((l) => !l.text.trim())) return [];
  const solid = added.filter((l) => l.text.trim());
  if (added.length) return (solid.length ? solid : added).map((l) => /** @type {number} */ (l.n));
  const at = deletionAt(h);
  return [at - 1, at].filter((n) => n >= 1 && n <= length);
}

/**
 * Whether a file's changed lines can be offered: code, not binary, still there.
 * @param {FileDiff} d
 */
const offered = (d) => !isMarkdownCodePath(d.path) && !d.binary && Boolean(d.head);

/**
 * The changed hunks of every code file at head, each with a few lines around it and without the
 * deleted lines. Hunks whose lines meet are one.
 * @param {Map<string, FileDiff>} diffs
 * @returns {PoolHunk[]}
 */
export function changePool(diffs) {
  /** @type {PoolHunk[]} */
  const out = [];
  for (const d of [...diffs.values()].filter(offered)) {
    const head = /** @type {string[]} */ (d.head);
    /** @type {[number, number][]} */
    const windows = [];
    for (const h of d.hunks) {
      const changed = changedLines(h, head.length);
      if (!changed.length) continue;
      const spread = [...changed, ...h.lines.filter((l) => l.kind === 'add').map((l) => /** @type {number} */ (l.n))];
      const from = Math.max(1, spread.reduce((a, b) => Math.min(a, b)) - CONTEXT);
      const to = Math.min(head.length, spread.reduce((a, b) => Math.max(a, b)) + CONTEXT);
      const last = windows.at(-1);
      if (last && from <= last[1] + 1) last[1] = Math.max(last[1], to);
      else windows.push([from, to]);
    }
    for (const [from, to] of windows) {
      out.push({ file: d.path, lines: Array.from({ length: to - from + 1 }, (_, i) => ({ n: from + i, text: head[from + i - 1] })) });
    }
  }
  return out;
}

/**
 * Where a step's change is: each of its locations that covers a changed line, with those lines.
 * @param {Map<string, FileDiff>} diffs
 * @param {{ file: string, lines?: [number, number] }[]} locs
 * @returns {StepAnchor[]}
 */
export function stepAnchors(diffs, locs) {
  /** @type {StepAnchor[]} */
  const out = [];
  for (const loc of locs) {
    const d = diffs.get(loc.file);
    if (!loc.lines || !d || !offered(d)) continue;
    const [from, to] = loc.lines;
    const length = /** @type {string[]} */ (d.head).length;
    const changed = [...new Set(d.hunks.flatMap((h) => changedLines(h, length)))].filter((n) => n >= from && n <= to).sort((a, b) => a - b);
    if (changed.length) out.push({ file: loc.file, lines: loc.lines, changed });
  }
  return out;
}

/**
 * Whether a pick lands where the step's behavior is decided: inside one of its locations, and
 * no more than two lines from a changed line there. 모르겠음 (`line: null`) misses.
 * @param {StepAnchor[]} anchors
 * @param {string | null} file
 * @param {number | null} line
 */
export const isHit = (anchors, file, line) =>
  line !== null &&
  anchors.some((a) => a.file === file && line >= a.lines[0] && line <= a.lines[1] && a.changed.some((n) => Math.abs(n - line) <= SLACK));

/**
 * The steps asked this round: those with a changed line, a probe-backed one first, then the
 * one with the fewest changed lines, ties settled by a hash of the draft and the step id. With
 * fewer than two hunks to choose from there is nothing to find, so nothing is asked.
 * @param {{ pool: PoolHunk[], steps: { id: string, evidence: boolean, anchors: StepAnchor[] }[], draftSha256: string }} options
 *   steps: the ones judged this round (not carried from the last judgment)
 * @returns {string[]}
 */
export function pickTargets({ pool, steps, draftSha256 }) {
  if (pool.length < 2) return [];
  /** @param {{ id: string, evidence: boolean, anchors: StepAnchor[] }} s @returns {[number, number, string]} */
  const key = (s) => [s.evidence ? 0 : 1, new Set(s.anchors.flatMap((a) => a.changed.map((n) => `${a.file}:${n}`))).size, sha256Hex(`${draftSha256}${s.id}`)];
  return steps
    .filter((s) => s.anchors.length)
    .map((s) => ({ id: s.id, key: key(s) }))
    .sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1] || (a.key[2] < b.key[2] ? -1 : 1))
    .slice(0, PATH_CHECK_MAX)
    .map((s) => s.id);
}
