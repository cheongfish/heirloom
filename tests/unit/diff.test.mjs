// Code excerpts and unexplained changes of the explanation screen: excerpts are cut from the
// head text and the diff, and every changed line no step points at is listed.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { constants } from 'node:buffer';
import { truncate, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { makeRepo } from '../helpers/git-fixture.mjs';
import { excerpt, parseUnifiedDiff, readFileDiffs, unexplainedChanges } from '../../skills/using-heirloom/lib/diff.mjs';

const DIFF = `diff --git a/src/ship.mjs b/src/ship.mjs
index 1111111..2222222 100644
--- a/src/ship.mjs
+++ b/src/ship.mjs
@@ -3 +3 @@ const BASE_FEE = 3000;
-const FREE_LIMIT = 50000;
+const FREE_THRESHOLD = 50000;
@@ -12 +12 @@ export function isFreeShipping(total) {
-  return total > FREE_LIMIT;
+  return total >= FREE_THRESHOLD;
@@ -27 +26,0 @@ export function calcShipping(subtotal) {
-  logger.debug('shipping fee', { subtotal });
`;

/** Head text: 30 numbered lines with the changed ones in place. */
const HEAD = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
HEAD[2] = 'const FREE_THRESHOLD = 50000;';
HEAD[11] = '  return total >= FREE_THRESHOLD;';

/** @returns {Map<string, any>} */
const diffs = () => new Map([['src/ship.mjs', /** @type {any} */ ({ path: 'src/ship.mjs', status: 'M', head: HEAD, ...parseUnifiedDiff(DIFF) })]]);

test('parseUnifiedDiff: hunks with head line numbers; headers before the first hunk are skipped', () => {
  const { binary, hunks } = parseUnifiedDiff(DIFF);
  assert.equal(binary, false);
  assert.deepEqual(
    hunks.map((h) => [h.newStart, h.newCount, h.lines.map((l) => `${l.kind}${l.n ?? ''}`).join(' ')]),
    [
      [3, 1, 'del add3'],
      [12, 1, 'del add12'],
      [26, 0, 'del'],
    ],
  );
  assert.equal(parseUnifiedDiff('diff --git a/x b/x\nBinary files a/x and b/x differ\n').binary, true);
  // A deleted line that starts with "--" inside a hunk is still a deleted line.
  assert.deepEqual(parseUnifiedDiff('@@ -1 +0,0 @@\n--- not a header\n').hunks[0].lines, [{ kind: 'del', text: '-- not a header' }]);
});

test('excerpt: head lines of the range with the deleted lines put back where they were', () => {
  const d = diffs().get('src/ship.mjs');
  assert.deepEqual(excerpt(d, HEAD, [11, 13]), [
    { kind: 'ctx', text: 'line 11', n: 11 },
    { kind: 'del', text: '  return total > FREE_LIMIT;' },
    { kind: 'add', text: '  return total >= FREE_THRESHOLD;', n: 12 },
    { kind: 'ctx', text: 'line 13', n: 13 },
  ]);
  // A pure deletion after line 26 shows in a range that ends at 26 or starts at 27.
  assert.deepEqual(excerpt(d, HEAD, [26, 26]).map((l) => l.kind), ['ctx', 'del']);
  assert.deepEqual(excerpt(d, HEAD, [27, 27]).map((l) => l.kind), ['del', 'ctx']);
  assert.deepEqual(excerpt(d, HEAD, [20, 24]).map((l) => l.kind), ['ctx', 'ctx', 'ctx', 'ctx', 'ctx']);
});

test('excerpt with base numbers: context and deleted lines carry their merge-base line number', () => {
  const d = diffs().get('src/ship.mjs');
  assert.deepEqual(excerpt(d, HEAD, [11, 13], { base: true }), [
    { kind: 'ctx', text: 'line 11', n: 11, o: 11 },
    { kind: 'del', text: '  return total > FREE_LIMIT;', o: 12 },
    { kind: 'add', text: '  return total >= FREE_THRESHOLD;', n: 12 },
    { kind: 'ctx', text: 'line 13', n: 13, o: 13 },
  ]);
  // After the pure deletion of base line 27, head line 27 was base line 28.
  assert.deepEqual(
    excerpt(d, HEAD, [26, 27], { base: true }).map((l) => [l.kind, l.n, l.o]),
    [
      ['ctx', 26, 26],
      ['del', undefined, 27],
      ['ctx', 27, 28],
    ],
  );
  // Without the option nothing changes, so step fingerprints stay as they were.
  assert.equal(excerpt(d, HEAD, [11, 13]).some((l) => 'o' in l), false);
});

test('unexplainedChanges: changed lines no location covers, as stable items', () => {
  const all = unexplainedChanges(diffs(), []);
  assert.deepEqual(all.map((u) => [u.file, u.lines, u.code.length]), [
    ['src/ship.mjs', [3, 3], 2],
    ['src/ship.mjs', [12, 12], 2],
    ['src/ship.mjs', [26, 26], 1],
  ]);
  assert.match(all[0].id, /^u-[0-9a-f]{10}$/);

  const some = unexplainedChanges(diffs(), [{ file: 'src/ship.mjs', lines: [12, 12] }, { file: 'src/ship.mjs', lines: [3, 3] }]);
  assert.deepEqual(some.map((u) => u.lines), [[26, 26]]);
  assert.equal(some[0].id, all[2].id, 'the same lines keep the same id');
  assert.deepEqual(unexplainedChanges(diffs(), [{ file: 'src/ship.mjs', lines: [27, 30] }, { file: 'src/ship.mjs', lines: [1, 12] }]), []);
  assert.deepEqual(unexplainedChanges(diffs(), [{ file: 'src/other.mjs', lines: [1, 40] }]).length, 3, 'another file covers nothing here');
});

test('unexplainedChanges: Markdown is left out, a deleted file is covered by naming it, a binary file is one item', () => {
  /** @type {any} */
  const del = { path: 'src/old.mjs', status: 'D', head: null, ...parseUnifiedDiff('@@ -1,2 +0,0 @@\n-a\n-b\n') };
  /** @type {any} */
  const doc = { path: 'docs/x.md', status: 'M', head: ['x'], ...parseUnifiedDiff('@@ -1 +1 @@\n-y\n+x\n') };
  /** @type {any} */
  const bin = { path: 'img.png', status: 'M', binary: true, head: null, hunks: [] };
  const map = new Map([[del.path, del], [doc.path, doc], [bin.path, bin]]);
  assert.deepEqual(unexplainedChanges(map, []).map((u) => [u.file, u.lines, u.code.length]), [
    ['src/old.mjs', null, 2],
    ['img.png', null, 0],
  ]);
  assert.deepEqual(unexplainedChanges(map, [{ file: 'src/old.mjs' }, { file: 'img.png', lines: [1, 1] }]), []);
  assert.deepEqual(excerpt(del, [], undefined).map((l) => l.text), ['a', 'b']);
});

test('unexplainedChanges: blank lines between or beside step ranges are not unexplained', () => {
  const text = ['', 'export const a = 1;', '', '', 'export const b = 2;', '  ', ''];
  /** @type {any} */
  const added = { path: 'src/new.mjs', status: 'A', head: text, hunks: [{ newStart: 1, newCount: text.length, lines: text.map((t, i) => ({ kind: 'add', text: t, n: i + 1 })) }] };
  const map = new Map([[added.path, added]]);
  assert.deepEqual(unexplainedChanges(map, [{ file: 'src/new.mjs', lines: [2, 2] }, { file: 'src/new.mjs', lines: [5, 5] }]), []);
  // A run with any non-blank line stays, so an indentation-only change is still listed.
  /** @type {any} */
  const indent = { path: 'src/x.py', status: 'M', head: ['if a:', 'x = 1', ''], ...parseUnifiedDiff('@@ -2 +2 @@\n-    x = 1\n+x = 1\n@@ -2,0 +3 @@\n+\n') };
  assert.deepEqual(unexplainedChanges(new Map([[indent.path, indent]]), []).map((u) => u.lines), [[2, 2]]);
});

test('unexplainedChanges: a new file of 300,000 lines is one item spanning the whole file', () => {
  const text = Array.from({ length: 300_000 }, (_, i) => `export const v${i} = ${i};`);
  /** @type {any} */
  const added = { path: 'src/huge.mjs', status: 'A', head: text, hunks: [{ newStart: 1, newCount: text.length, lines: text.map((t, i) => ({ kind: 'add', text: t, n: i + 1 })) }] };
  assert.deepEqual(unexplainedChanges(new Map([[added.path, added]]), []).map((u) => u.lines), [[1, 300_000]]);
});

test('unexplainedChanges: two runs with the same lines in one file get different ids', () => {
  const head = ['a', 'log();', 'b', 'c', 'log();', 'd'];
  /** @type {any} */
  const twice = { path: 'src/x.mjs', status: 'M', head, ...parseUnifiedDiff('@@ -1,0 +2 @@\n+log();\n@@ -3,0 +5 @@\n+log();\n') };
  const items = unexplainedChanges(new Map([[twice.path, twice]]), []);
  assert.deepEqual(items.map((u) => u.lines), [[2, 2], [5, 5]]);
  assert.notEqual(items[0].id, items[1].id);
  assert.match(items[1].id, /^u-[0-9a-f]{10}$/);
});

test('readFileDiffs: a file longer than a string can hold is binary, not read', async (t) => {
  const repo = await makeRepo();
  t.after(() => repo.cleanup());
  const file = path.join(repo.dir, 'dump.log');
  // Text first, so a read would not stop at a NUL byte; the rest is a hole that takes no disk.
  await writeFile(file, 'x'.repeat(10_000));
  await truncate(file, constants.MAX_STRING_LENGTH + 1);
  const mergeBase = repo.git('rev-parse', 'HEAD').trim();
  const diffs = await readFileDiffs({ root: repo.dir, mergeBase, files: [{ path: 'dump.log', status: 'A' }] });
  assert.deepEqual(diffs.get('dump.log'), { path: 'dump.log', status: 'A', binary: true, hunks: [], head: null });
  assert.deepEqual(unexplainedChanges(diffs, []).map((u) => [u.file, u.lines, u.code.length]), [['dump.log', null, 0]]);
});
