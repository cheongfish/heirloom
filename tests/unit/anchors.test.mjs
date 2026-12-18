// A test anchor is found when its test file spells the test, whatever runner named it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { tempDir } from '../helpers/git-fixture.mjs';
import { checkAnchors } from '../../skills/using-heirloom/lib/anchors.mjs';
import { parseJestJson, parseNodeTap, parsePytest } from '../../skills/using-heirloom/lib/test-results.mjs';

/** @param {Record<string, string>} files */
async function worktree(files) {
  const root = await tempDir('anchors');
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await writeFile(path.join(root, file), text);
  }
  return root;
}

/**
 * Check every test the parser read as an anchor on its own file.
 * @param {string} root @param {Record<string, { location: string | null }>} results @param {string} file
 */
const checkAll = (root, results, file) => checkAnchors({ root, anchors: Object.keys(results).map((t) => ({ file, test: t })), runs: new Map() });

test('test anchor: a pytest test in a class and a parametrized one are found in their file', async () => {
  const file = 'tests/test_cart.py';
  const root = await worktree({ [file]: 'class TestCart:\n    def test_total(self):\n        pass\n\n@pytest.mark.parametrize("n", [1, 2])\ndef test_param(n):\n    pass\n' });
  const results = /** @type {any} */ (parsePytest(`${file}::TestCart::test_total PASSED\n${file}::test_param[1] PASSED\n${file}::test_param[2] PASSED\n`));
  const check = await checkAll(root, results, file);
  assert.deepEqual(check.anchors.map((a) => [a.test, a.found]), Object.keys(results).map((t) => [t, true]));
  assert.equal(check.result, 'active');
});

test('test anchor: a jest test inside describe blocks is found in its file', async () => {
  const file = 'src/cart.test.js';
  const root = await worktree({ [file]: "describe('cart', () => {\n  describe('total', () => {\n    it('for 12', () => {});\n  });\n});\n" });
  const report = { testResults: [{ name: `<repo>/${file}`, assertionResults: [{ ancestorTitles: ['cart', 'total'], title: 'for 12', fullName: 'cart total for 12', status: 'passed' }] }] };
  const results = /** @type {any} */ (parseJestJson(JSON.stringify(report), ['<repo>']));
  const check = await checkAll(root, results, file);
  assert.deepEqual(check.anchors.map((a) => a.found), [true]);
  assert.equal(check.result, 'active');
});

test('test anchor: node tap tests with the same name are each found in their file', async () => {
  const file = 'test/a.test.mjs';
  const root = await worktree({ [file]: "test('same', () => {});\ntest('same', () => {});\n" });
  const results = /** @type {any} */ (parseNodeTap(['# Subtest: same', 'ok 1 - same', '# Subtest: same', 'ok 2 - same', '1..2'].join('\n'), [root]));
  const check = await checkAll(root, results, file);
  assert.deepEqual(check.anchors.map((a) => [a.test, a.found]), [['same', true], ['same #2', true]]);
  assert.equal(check.result, 'active');
});

test('test anchor: a test its file does not spell is not found', async () => {
  const file = 'tests/test_cart.py';
  const root = await worktree({ [file]: 'def test_total():\n    pass\n' });
  const check = await checkAnchors({ root, anchors: [{ file, test: `${file}::test_bulk[1]` }, { file, test: 'cart > bulk #2' }], runs: new Map() });
  assert.deepEqual(check.anchors.map((a) => a.found), [false, false]);
  assert.equal(check.result, 'possibly-stale');
});
