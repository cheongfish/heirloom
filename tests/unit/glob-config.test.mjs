import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

import { tempDir } from '../helpers/git-fixture.mjs';
import { globToRegExp, matchesAny } from '../../skills/using-heirloom/lib/glob.mjs';
import { loadProjectConfig, loadUserConfig, DEFAULT_SPEC_GLOBS } from '../../skills/using-heirloom/lib/config.mjs';

test('globToRegExp: *, **, ? and braces', () => {
  /** @type {[string, string, boolean][]} */
  const cases = [
    ['docs/superpowers/specs/**', 'docs/superpowers/specs/a.md', true],
    ['docs/superpowers/specs/**', 'docs/superpowers/specs/x/y.md', true],
    ['docs/superpowers/specs/**', 'docs/superpowers/plans/a.md', false],
    ['**/specs/**/*.md', 'specs/a.md', true],
    ['**/specs/**/*.md', 'a/b/specs/c/d.md', true],
    ['**/specs/**/*.md', 'a/specs.md', false],
    ['src/**/*.mjs', 'src/a.mjs', true],
    ['src/**/*.mjs', 'src/x/y/a.mjs', true],
    ['*.md', 'a/b.md', false],
    ['*.md', 'b.md', true],
    ['src/?.mjs', 'src/a.mjs', true],
    ['src/?.mjs', 'src/ab.mjs', false],
    ['src/*.{mjs,cjs}', 'src/a.cjs', true],
    ['src/*.{mjs,cjs}', 'src/a.js', false],
    ['a.b+c(d)', 'a.b+c(d)', true],
    ['a.b', 'axb', false],
  ];
  for (const [glob, file, expected] of cases) {
    assert.equal(globToRegExp(glob).test(file), expected, `${glob} vs ${file}`);
  }
});

test('matchesAny', () => {
  assert.equal(matchesAny('src/a.mjs', ['docs/**', 'src/*.mjs']), true);
  assert.equal(matchesAny('src/a.mjs', []), false);
});

test('loadProjectConfig: defaults without a file, merges and validates a file', async () => {
  const root = await tempDir('cfg');
  const defaults = await loadProjectConfig(root);
  assert.equal(defaults.baseBranch, null);
  assert.deepEqual(defaults.specGlobs, DEFAULT_SPEC_GLOBS);
  assert.equal(defaults.recall.maxRecords, 8);
  assert.deepEqual(defaults.probe, { setup: [], maxProbes: 10, setupTimeoutSeconds: 600, testTimeoutSeconds: 600 });

  await mkdir(path.join(root, '.heirloom'));
  await writeFile(
    path.join(root, '.heirloom', 'config.json'),
    JSON.stringify({ schemaVersion: 1, baseBranch: 'develop', specGlobs: ['spec/**'], sessionIndex: { maxDecisions: 5 } }),
  );
  const merged = await loadProjectConfig(root);
  assert.equal(merged.baseBranch, 'develop');
  assert.deepEqual(merged.specGlobs, ['spec/**']);
  assert.equal('sessionIndex' in merged, false, 'accepted for old configs, ignored');
  assert.equal(merged.recall.maxTokens, 6000);

  await writeFile(path.join(root, '.heirloom', 'config.json'), JSON.stringify({ schemaVersion: 1, baseBranch: 3 }));
  await assert.rejects(loadProjectConfig(root), (err) => /** @type {any} */ (err).code === 'E_INPUT');
});

test('loadProjectConfig: 줄 짚기 records by default and takes only off, record or require', async () => {
  const root = await tempDir('cfg');
  assert.deepEqual((await loadProjectConfig(root)).judge, { pathCheck: 'record' });
  await mkdir(path.join(root, '.heirloom'));
  await writeFile(path.join(root, '.heirloom', 'config.json'), JSON.stringify({ schemaVersion: 1, judge: { pathCheck: 'require' } }));
  assert.deepEqual((await loadProjectConfig(root)).judge, { pathCheck: 'require' });
  await writeFile(path.join(root, '.heirloom', 'config.json'), JSON.stringify({ schemaVersion: 1, judge: { pathCheck: 'always' } }));
  await assert.rejects(loadProjectConfig(root), (err) => /** @type {any} */ (err).code === 'E_INPUT');
});

test('loadUserConfig: dashboard defaults; a curation setting from before 0.4 is accepted and ignored', async () => {
  const home = await tempDir('home');
  assert.deepEqual(await loadUserConfig(home), {
    schemaVersion: 1,
    dashboard: { idleMinutes: 30, openBrowser: true, staleDays: 7, port: 17380 },
  });
  await writeFile(path.join(home, 'config.json'), JSON.stringify({ schemaVersion: 1, dashboard: { idleMinutes: 5, staleDays: 3 } }));
  assert.deepEqual((await loadUserConfig(home)).dashboard, { idleMinutes: 5, openBrowser: true, staleDays: 3, port: 17380 });
  await writeFile(path.join(home, 'config.json'), JSON.stringify({ schemaVersion: 1, curation: { agent: { command: '/opt/claude', model: 'sonnet' } } }));
  assert.equal('curation' in (await loadUserConfig(home)), false);
});

test('loadProjectConfig: a curation setting from before 0.4 is accepted and ignored', async () => {
  const root = await tempDir('repo');
  await mkdir(path.join(root, '.heirloom'), { recursive: true });
  await writeFile(path.join(root, '.heirloom', 'config.json'), JSON.stringify({ schemaVersion: 1, curation: { batchSize: 5 } }));
  assert.equal('curation' in (await loadProjectConfig(root)), false);
});
