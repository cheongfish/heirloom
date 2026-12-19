// The task's changes line by line, for the explanation screen: code excerpts are cut from the
// handed-off files and the diff against the merge-base, never copied from what the agent wrote,
// and changed lines no explanation step points at are listed as unexplained.

import { constants } from 'node:buffer';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { sha256Hex } from './canonical.mjs';
import { git } from './git.mjs';
import { isMarkdownCodePath } from './schema.mjs';

/** @typedef {{ kind: 'del' | 'add', text: string, n?: number }} DiffLine */
/** @typedef {{ oldStart?: number, newStart: number, newCount: number, lines: DiffLine[] }} Hunk */
/** @typedef {{ path: string, status: 'A' | 'M' | 'D', binary: boolean, hunks: Hunk[], head: string[] | null }} FileDiff */
/** @typedef {{ kind: 'ctx' | 'del' | 'add', text: string, n?: number, o?: number }} CodeLine `n` head line number, `o` merge-base line number */
/** @typedef {{ file: string, lines?: [number, number], symbol?: string }} Loc */

/** Lines of an excerpt the screen shows at most. */
export const EXCERPT_MAX = 200;

/** @param {string} text */
const splitLines = (text) => {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  if (lines.at(-1) === '') lines.pop();
  return lines;
};

/**
 * Parse `git diff -U0` output of one file.
 * @param {string} out
 * @returns {{ binary: boolean, hunks: Hunk[] }}
 */
export function parseUnifiedDiff(out) {
  /** @type {Hunk[]} */
  const hunks = [];
  /** @type {Hunk | null} */
  let hunk = null;
  let next = 0;
  let binary = false;
  for (const line of out.split('\n')) {
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (m) {
      // `-N,0` names the line before an insertion, so the first deleted line is N only when count > 0.
      hunk = { oldStart: Number(m[1]), newStart: Number(m[3]), newCount: m[4] === undefined ? 1 : Number(m[4]), lines: [] };
      next = hunk.newStart;
      hunks.push(hunk);
      continue;
    }
    if (!hunk) {
      if (/^Binary files .* differ$/.test(line)) binary = true;
      continue;
    }
    if (line.startsWith('-')) hunk.lines.push({ kind: 'del', text: line.slice(1).replace(/\r$/, '') });
    else if (line.startsWith('+')) hunk.lines.push({ kind: 'add', text: line.slice(1).replace(/\r$/, ''), n: next++ });
  }
  return { binary, hunks };
}

/** @param {string} mergeBase @param {string[]} paths @returns {string[]} */
const diffArgs = (mergeBase, paths) => ['-c', 'core.quotepath=off', 'diff', '-U0', '--no-color', '--no-ext-diff', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', mergeBase, '--', ...paths];

/**
 * `git diff` output of many files split per file. A file whose header names it in quotes (a path
 * git escapes) is left out.
 * @param {string} out
 * @returns {Map<string, string>}
 */
function splitByFile(out) {
  /** @type {Map<string, string>} */
  const files = new Map();
  for (const section of out.split(/^(?=diff --git )/m)) {
    const header = section.slice('diff --git '.length, section.indexOf('\n') >>> 0);
    const file = header.slice(2, 2 + (header.length - 5) / 2);
    if (header === `a/${file} b/${file}`) files.set(file, section);
  }
  return files;
}

/**
 * The diff of every changed file against the merge-base, with the head text of the files that
 * still exist. Untracked files count as wholly added. A file too long to hold as a string is
 * binary, as git takes a file past its big-file threshold.
 * @param {{ root: string, mergeBase: string, files: { path: string, status: 'A' | 'M' | 'D' }[] }} options
 * @returns {Promise<Map<string, FileDiff>>}
 */
export async function readFileDiffs({ root, mergeBase, files }) {
  const untracked = new Set((await git(['ls-files', '--others', '--exclude-standard', '-z'], { cwd: root })).split('\0').filter(Boolean));
  // One git run for the whole tree, as one per file costs a process each. A file missing from it
  // (no change left, or a path git quotes) gets its own run.
  const whole = splitByFile(await git(diffArgs(mergeBase, []), { cwd: root }));
  /** @type {Map<string, FileDiff>} */
  const out = new Map();
  for (const f of files) {
    /** @type {string[] | null} */
    let head = null;
    let headBinary = false;
    if (f.status !== 'D') {
      const abs = path.join(root, f.path);
      if (((await stat(abs).catch(() => null))?.size ?? 0) > constants.MAX_STRING_LENGTH) headBinary = true;
      else {
        const bytes = await readFile(abs).catch(() => null);
        if (bytes) {
          headBinary = bytes.subarray(0, 8000).includes(0);
          head = headBinary ? null : splitLines(bytes.toString('utf8'));
        }
      }
    }
    if (untracked.has(f.path)) {
      out.set(f.path, {
        path: f.path,
        status: f.status,
        binary: headBinary,
        hunks: head && head.length ? [{ newStart: 1, newCount: head.length, lines: head.map((text, i) => ({ kind: 'add', text, n: i + 1 })) }] : [],
        head,
      });
      continue;
    }
    const diff = whole.get(f.path) ?? (await git(diffArgs(mergeBase, [f.path]), { cwd: root }));
    const parsed = parseUnifiedDiff(diff);
    out.set(f.path, { path: f.path, status: f.status, binary: parsed.binary || headBinary, hunks: parsed.binary ? [] : parsed.hunks, head });
  }
  return out;
}

/**
 * Where the deleted lines of a hunk sit in the head file: before head line `at`.
 * @param {Hunk} h
 */
export const deletionAt = (h) => (h.newCount > 0 ? h.newStart : h.newStart + 1);

/**
 * The head lines `from`..`to` of a file with the deleted lines put back where they were, each
 * marked as context, added or deleted. A deleted file without a range shows all its lines.
 * @param {FileDiff | undefined} diff
 * @param {string[]} head head text lines of the file
 * @param {[number, number] | undefined} range
 * @param {{ base?: boolean }} [options] `base`: give context and deleted lines their merge-base
 *   line number `o`, so the code before the change can be shown with its own numbers
 * @returns {CodeLine[]}
 */
export function excerpt(diff, head, range, { base = false } = {}) {
  const hunks = diff?.hunks ?? [];
  if (!range) return hunks.flatMap((h) => h.lines.filter((l) => l.kind === 'del').map((l) => ({ kind: /** @type {const} */ ('del'), text: l.text })));
  const [from, to] = range;
  const added = new Set(hunks.flatMap((h) => h.lines.filter((l) => l.kind === 'add').map((l) => l.n)));
  // Deleted lines go before the first head line of their hunk inside the range; a pure deletion
  // right before `from` or right after `to` belongs to the range, as `covers` counts it.
  /** @type {Map<number, { line: DiffLine, o: number }[]>} */
  const deletedBefore = new Map();
  for (const h of hunks) {
    const dels = h.lines.filter((l) => l.kind === 'del');
    if (!dels.length || !covers(range, h, dels[0])) continue;
    const at = h.newCount > 0 ? Math.max(h.newStart, from) : deletionAt(h);
    deletedBefore.set(at, [...(deletedBefore.get(at) ?? []), ...dels.map((line, i) => ({ line, o: (h.oldStart ?? 0) + i }))]);
  }
  /** How many lines head line `n` moved by: added minus deleted lines of the hunks before it. @param {number} n */
  const shift = (n) =>
    hunks
      .filter((h) => (h.newCount > 0 ? h.newStart + h.newCount - 1 < n : h.newStart < n))
      .reduce((s, h) => s + h.lines.filter((l) => l.kind === 'add').length - h.lines.filter((l) => l.kind === 'del').length, 0);
  /** @type {CodeLine[]} */
  const out = [];
  for (let n = from; n <= to + 1; n += 1) {
    for (const d of deletedBefore.get(n) ?? []) out.push(base && d.o > 0 ? { kind: 'del', text: d.line.text, o: d.o } : { kind: 'del', text: d.line.text });
    if (n > to || n > head.length) continue;
    if (added.has(n)) out.push({ kind: 'add', text: head[n - 1], n });
    else out.push(base ? { kind: 'ctx', text: head[n - 1], n, o: n - shift(n) } : { kind: 'ctx', text: head[n - 1], n });
  }
  return out;
}

/**
 * Whether a range covers a changed line: an added line inside it, or deleted lines that sat
 * inside it or right at its edges.
 * @param {[number, number]} range
 * @param {Hunk} hunk
 * @param {DiffLine} line
 */
function covers(range, hunk, line) {
  const [from, to] = range;
  if (line.kind === 'add') return /** @type {number} */ (line.n) >= from && /** @type {number} */ (line.n) <= to;
  if (hunk.newCount > 0) return hunk.newStart <= to && hunk.newStart + hunk.newCount - 1 >= from;
  const at = deletionAt(hunk);
  return at >= from && at <= to + 1;
}

/**
 * @typedef {object} Unexplained
 * @property {string} id stable across rounds while the same lines change the same way
 * @property {string} file
 * @property {[number, number] | null} lines head line range (null for a deleted or binary file)
 * @property {CodeLine[]} code
 */

/**
 * Changed lines no location of `locs` covers, grouped into runs within each hunk. Markdown files
 * are documents, not code, and are left out, and so is a run whose lines are all blank. A binary
 * file is one item. Runs with the same lines in one file are told apart by their order.
 * @param {Map<string, FileDiff>} diffs
 * @param {Loc[]} locs
 * @returns {Unexplained[]}
 */
export function unexplainedChanges(diffs, locs) {
  /** @type {Unexplained[]} */
  const out = [];
  /** @type {Map<string, number>} */
  const seen = new Map();
  /** @param {string} file @param {[number, number] | null} lines @param {CodeLine[]} code @param {string} [marker] */
  const add = (file, lines, code, marker = '') => {
    const key = `${file}\n${marker}\n${code.map((l) => `${l.kind} ${l.text}`).join('\n')}`;
    const nth = (seen.get(key) ?? 0) + 1;
    seen.set(key, nth);
    // The first keeps the id it had before repeats were told apart, so earlier verdicts still match.
    out.push({ id: `u-${sha256Hex(nth === 1 ? key : `${key}\n#${nth}`).slice(0, 10)}`, file, lines, code });
  };
  for (const diff of diffs.values()) {
    if (isMarkdownCodePath(diff.path)) continue;
    const mine = locs.filter((l) => l.file === diff.path);
    if (mine.some((l) => !l.lines)) continue;
    const ranges = /** @type {[number, number][]} */ (mine.map((l) => l.lines));
    if (diff.binary) {
      if (!mine.length) add(diff.path, null, [], 'binary');
      continue;
    }
    for (const h of diff.hunks) {
      /** @type {DiffLine[]} */
      let run = [];
      const flush = () => {
        // A run of blank lines only (the spacing between or beside step ranges) explains nothing.
        if (run.every((l) => l.text.trim() === '')) {
          run = [];
          return;
        }
        const ns = run.filter((l) => l.kind === 'add').map((l) => /** @type {number} */ (l.n));
        const at = deletionAt(h);
        const lines = diff.status === 'D' ? null : /** @type {[number, number]} */ (ns.length ? [ns.reduce((a, b) => Math.min(a, b)), ns.reduce((a, b) => Math.max(a, b))] : [Math.max(1, at - 1), Math.max(1, at - 1)]);
        add(diff.path, lines, run.map((l) => ({ kind: l.kind, text: l.text, ...(l.n ? { n: l.n } : {}) })));
        run = [];
      };
      for (const line of h.lines) {
        if (ranges.some((r) => covers(r, h, line))) flush();
        else run.push(line);
      }
      flush();
    }
  }
  return out;
}

/**
 * Whether an excerpt holds a changed line.
 * @param {CodeLine[]} code
 */
export const touchesChange = (code) => code.some((l) => l.kind !== 'ctx');
