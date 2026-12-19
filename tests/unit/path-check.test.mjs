// 줄 짚기: before a step opens, the person clicks the line where its behavior is decided. The
// lines offered are the changed hunks at head; the answer is the step's checked `locs`. Which
// steps are asked is fixed by the draft, so a reload cannot pick others.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseUnifiedDiff } from '../../skills/using-heirloom/lib/diff.mjs';
import { changePool, isHit, pickTargets, stepAnchors } from '../../skills/using-heirloom/lib/path-check.mjs';

const SHIP_DIFF = `@@ -3 +3 @@
-const FREE_LIMIT = 50000;
+const FREE_THRESHOLD = 50000;
@@ -12 +12 @@
-  return total > FREE_LIMIT;
+  return total >= FREE_THRESHOLD;
@@ -27 +26,0 @@
-  logger.debug('shipping fee', { subtotal });
`;
const SHIP_HEAD = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`);
SHIP_HEAD[2] = 'const FREE_THRESHOLD = 50000;';
SHIP_HEAD[11] = '  return total >= FREE_THRESHOLD;';

/** @param {Record<string, { diff: string, head: string[] | null, status?: 'A' | 'M' | 'D' }>} files @returns {Map<string, any>} */
const diffsOf = (files) =>
  new Map(Object.entries(files).map(([p, f]) => [p, { path: p, status: f.status ?? 'M', head: f.head, ...parseUnifiedDiff(f.diff) }]));

const ship = () => diffsOf({ 'src/ship.mjs': { diff: SHIP_DIFF, head: SHIP_HEAD } });

test('changePool: changed hunks at head with two context lines, no deleted lines, near hunks merged', () => {
  const pool = changePool(ship());
  assert.deepEqual(
    pool.map((p) => [p.file, p.lines[0].n, p.lines.at(-1)?.n]),
    [
      ['src/ship.mjs', 1, 5],
      ['src/ship.mjs', 10, 14],
      // The deletion sat between head lines 26 and 27.
      ['src/ship.mjs', 24, 29],
    ],
  );
  assert.deepEqual(pool[1].lines[2], { n: 12, text: '  return total >= FREE_THRESHOLD;' });
  assert.ok(pool.every((p) => p.lines.every((l) => !l.text.includes('FREE_LIMIT'))), 'deleted lines are not offered');

  const near = diffsOf({ 'a.mjs': { diff: '@@ -2 +2 @@\n-x\n+y\n@@ -5 +5 @@\n-x\n+z\n', head: ['1', 'y', '3', '4', 'z', '6', '7', '8', '9'] } });
  assert.deepEqual(changePool(near).map((p) => p.lines.map((l) => l.n)), [[1, 2, 3, 4, 5, 6, 7]], 'hunks whose context meets are one');
});

test('changePool: Markdown, binary, deleted files and blank-only hunks are not offered', () => {
  const pool = changePool(
    diffsOf({
      'README.md': { diff: '@@ -1 +1 @@\n-a\n+b\n', head: ['b'] },
      'img.png': { diff: 'Binary files a/img.png and b/img.png differ\n', head: null },
      'gone.mjs': { diff: '@@ -1,2 +0,0 @@\n-a\n-b\n', head: null, status: 'D' },
      'space.mjs': { diff: '@@ -2,0 +3 @@\n+\n', head: ['a', 'b', '', 'c'] },
      'src/x.mjs': { diff: '@@ -1 +1 @@\n-a\n+b\n', head: ['b', 'c'] },
    }),
  );
  assert.deepEqual(pool.map((p) => p.file), ['src/x.mjs']);
});

test('stepAnchors: the changed head lines each location of a step covers', () => {
  const diffs = ship();
  assert.deepEqual(stepAnchors(diffs, [{ file: 'src/ship.mjs', lines: [10, 14] }]), [{ file: 'src/ship.mjs', lines: [10, 14], changed: [12] }]);
  // A deletion counts at the head lines on either side of where it was.
  assert.deepEqual(stepAnchors(diffs, [{ file: 'src/ship.mjs', lines: [20, 26] }]), [{ file: 'src/ship.mjs', lines: [20, 26], changed: [26] }]);
  assert.deepEqual(stepAnchors(diffs, [{ file: 'src/ship.mjs', lines: [5, 9] }, { file: 'other.mjs', lines: [1, 3] }]), [], 'no changed line, no anchor');
});

test('isHit: inside a location of the step and within two lines of a changed line there', () => {
  const anchors = [{ file: 'src/ship.mjs', lines: /** @type {[number, number]} */ ([8, 20]), changed: [12] }];
  assert.equal(isHit(anchors, 'src/ship.mjs', 12), true);
  assert.equal(isHit(anchors, 'src/ship.mjs', 10), true);
  assert.equal(isHit(anchors, 'src/ship.mjs', 14), true);
  assert.equal(isHit(anchors, 'src/ship.mjs', 15), false, 'three lines away');
  assert.equal(isHit(anchors, 'src/other.mjs', 12), false, 'another file');
  assert.equal(isHit([{ ...anchors[0], lines: [12, 13] }], 'src/ship.mjs', 11), false, 'near the change but outside the location');
  assert.equal(isHit(anchors, null, null), false, '모르겠음 is a miss');
});

/** @param {string} id @param {boolean} evidence @param {number} changed */
const step = (id, evidence, changed) => ({ id, evidence, anchors: changed ? [{ file: 'a.mjs', lines: /** @type {[number, number]} */ ([1, 50]), changed: Array.from({ length: changed }, (_, i) => i + 1) }] : [] });
const POOL = [{ file: 'a.mjs', lines: [] }, { file: 'b.mjs', lines: [] }];
const SHA = 'a'.repeat(64);

test('pickTargets: at most two steps with changed lines, evidence first, then the narrowest', () => {
  const steps = [step('s1', false, 1), step('s2', true, 5), step('s3', false, 0), step('s4', true, 2), step('s5', false, 3)];
  assert.deepEqual(pickTargets({ pool: POOL, steps, draftSha256: SHA }), ['s4', 's2']);
  assert.deepEqual(pickTargets({ pool: POOL, steps: steps.filter((s) => !s.evidence), draftSha256: SHA }), ['s1', 's5']);
  assert.deepEqual(pickTargets({ pool: POOL, steps: [step('s3', true, 0)], draftSha256: SHA }), [], 'a step with no changed line is not asked');
});

test('pickTargets: ties fall to the draft, the same every time', () => {
  const steps = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => step(id, false, 1));
  const once = pickTargets({ pool: POOL, steps, draftSha256: SHA });
  assert.equal(once.length, 2);
  assert.deepEqual(pickTargets({ pool: POOL, steps: [...steps].reverse(), draftSha256: SHA }), once, 'order of the steps does not matter');
  const others = new Set(Array.from({ length: 8 }, (_, i) => pickTargets({ pool: POOL, steps, draftSha256: String(i).repeat(64) }).join()));
  assert.ok(others.size > 1, 'another draft can pick other steps');
});

test('pickTargets: fewer than two hunks to choose from asks nothing', () => {
  assert.deepEqual(pickTargets({ pool: POOL.slice(0, 1), steps: [step('s1', true, 1)], draftSha256: SHA }), []);
});

/** A new file of `length` lines, as one added hunk. @param {string} file @param {number} length */
const newFile = (file, length) => {
  const head = Array.from({ length }, (_, i) => `export const v${i} = ${i};`);
  return { path: file, status: /** @type {const} */ ('A'), binary: false, head, hunks: [{ newStart: 1, newCount: length, lines: head.map((text, i) => ({ kind: /** @type {const} */ ('add'), text, n: i + 1 })) }] };
};

test('changePool: a hunk of more than 200 changed lines is not offered; one of 200 is', () => {
  const diffs = new Map([...ship(), ['src/fit.mjs', newFile('src/fit.mjs', 200)], ['src/long.mjs', newFile('src/long.mjs', 201)]]);
  assert.deepEqual(changePool(diffs).map((p) => [p.file, p.lines.length]), [['src/ship.mjs', 5], ['src/ship.mjs', 5], ['src/ship.mjs', 6], ['src/fit.mjs', 200]]);
  assert.deepEqual(changePool(new Map([['src/huge.mjs', newFile('src/huge.mjs', 300_000)]])), [], 'a new file of 300,000 lines offers nothing');
});

test('stepAnchors: changed lines of a hunk too long to offer are no answer, so a step only there is not asked', () => {
  const diffs = new Map([...ship(), ['src/long.mjs', newFile('src/long.mjs', 201)]]);
  assert.deepEqual(stepAnchors(diffs, [{ file: 'src/long.mjs', lines: [1, 201] }]), []);
  assert.deepEqual(stepAnchors(diffs, [{ file: 'src/long.mjs', lines: [1, 201] }, { file: 'src/ship.mjs', lines: [10, 14] }]), [{ file: 'src/ship.mjs', lines: [10, 14], changed: [12] }]);
  const steps = [
    { id: 'long', evidence: true, anchors: stepAnchors(diffs, [{ file: 'src/long.mjs', lines: [1, 201] }]) },
    { id: 'ship', evidence: false, anchors: stepAnchors(diffs, [{ file: 'src/ship.mjs', lines: [10, 14] }]) },
  ];
  assert.deepEqual(pickTargets({ pool: changePool(diffs), steps, draftSha256: SHA }), ['ship']);
});
