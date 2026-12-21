// What the explanation screen shows next to the agent's words, computed by Heirloom: the code at
// every location the draft names (head text with the diff marked), which flow nodes and modules
// the change touches, and the changed lines no explanation step points at. Built once when the
// draft is submitted and kept in the task as `explain.json`.

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { canonicalJson, draftDigest, sha256Hex } from './canonical.mjs';
import { EXCERPT_MAX, excerpt, touchesChange, unexplainedChanges } from './diff.mjs';
import { globToRegExp } from './glob.mjs';
import { changePool, stepAnchors } from './path-check.mjs';

/** @typedef {import('./diff.mjs').FileDiff} FileDiff */
/** @typedef {import('./diff.mjs').CodeLine} CodeLine */

/**
 * Head text lines of repository files, read once each.
 * @param {string} root
 * @param {Map<string, FileDiff>} diffs
 */
export function headReader(root, diffs) {
  /** @type {Map<string, Promise<string[] | null>>} */
  const cache = new Map();
  /** @param {string} file @returns {Promise<string[] | null>} null when the file is not there */
  return (file) => {
    const known = diffs.get(file);
    if (known) return Promise.resolve(known.head);
    let p = cache.get(file);
    if (!p) {
      p = readFile(path.join(root, file), 'utf8').then(
        (t) => {
          const lines = t.replace(/\r\n/g, '\n').split('\n');
          if (lines.at(-1) === '') lines.pop();
          return lines;
        },
        () => null,
      );
      cache.set(file, p);
    }
    return p;
  };
}

/**
 * @param {string} pattern
 * @param {readonly string[]} files
 */
const matchesSome = (pattern, files) => {
  const re = globToRegExp(pattern);
  return files.some((f) => f === pattern || re.test(f));
};

/**
 * The fingerprint of an explanation step: the step as written and the code at its locations.
 * Both unchanged means the person would see the same thing again.
 * @param {any} step
 * @param {{ code: CodeLine[] }[]} code
 */
export const stepFingerprint = (step, code) => sha256Hex(canonicalJson({ step, code: code.map((c) => c.code) }));

/**
 * @typedef {object} Explanation
 * @property {number} schemaVersion
 * @property {string} draftSha256
 * @property {string} sourceHash
 * @property {{ id: string, changed: boolean, code: CodeLine[] }[]} flow
 * @property {{ changed: boolean }[]} lanes
 * @property {{ id: string, fingerprint: string, code: { file: string, lines: [number, number] | null, code: CodeLine[] }[], anchors?: import('./path-check.mjs').StepAnchor[] }[]} steps
 *   anchors: the changed lines each location covers (absent before 줄 짚기)
 * @property {(import('./diff.mjs').Unexplained & { fingerprint: string, omitted?: number })[]} unexplained
 *   code: the first EXCERPT_MAX lines of the group; omitted: how many lines follow them. The id
 *   and fingerprint are of the whole group.
 * @property {import('./path-check.mjs').PoolHunk[]} [pool] the changed hunks 줄 짚기 offers (absent before it)
 */

/**
 * @param {{ root: string, draft: any, input: any, diffs: Map<string, FileDiff> }} options
 * @returns {Promise<Explanation>}
 */
export async function buildExplanation({ root, draft, input, diffs }) {
  const head = headReader(root, diffs);
  /** @param {{ file: string, lines?: [number, number] }} loc @param {{ base?: boolean }} [options] */
  const codeAt = async (loc, options) => {
    const lines = (await head(loc.file)) ?? [];
    return { file: loc.file, lines: loc.lines ?? null, code: excerpt(diffs.get(loc.file), lines, loc.lines, options) };
  };
  // Flow nodes are shown before and after the change, so their lines carry merge-base numbers too.
  const flow = [];
  for (const n of draft.flow) {
    const { code } = await codeAt(n, { base: true });
    flow.push({ id: n.id, changed: touchesChange(code), code });
  }
  const steps = [];
  for (const s of draft.steps) {
    const code = [];
    for (const loc of s.locs) code.push(await codeAt(loc));
    steps.push({ id: s.id, fingerprint: stepFingerprint(s, code), code, anchors: stepAnchors(diffs, s.locs) });
  }
  const changed = input.source.files.map((/** @type {any} */ f) => f.path);
  const lanes = draft.lanes.modules.map((/** @type {any} */ m) => ({ changed: m.files.some((/** @type {string} */ g) => matchesSome(g, changed)) }));
  const unexplained = unexplainedChanges(diffs, draft.steps.flatMap((/** @type {any} */ s) => s.locs)).map((u) => ({
    ...u,
    code: u.code.slice(0, EXCERPT_MAX),
    ...(u.code.length > EXCERPT_MAX ? { omitted: u.code.length - EXCERPT_MAX } : {}),
    fingerprint: sha256Hex(canonicalJson({ file: u.file, code: u.code })),
  }));
  return { schemaVersion: 1, draftSha256: draftDigest(draft), sourceHash: input.source.hash, flow, lanes, steps, unexplained, pool: changePool(diffs) };
}
