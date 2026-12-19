// examples/*.example.json: valid against the schemas and showing the real defaults, so a
// user can copy one and change only what they need.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { tempDir } from '../helpers/git-fixture.mjs';
import { loadProjectConfig, loadUserConfig } from '../../skills/using-heirloom/lib/config.mjs';

const EXAMPLES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'examples');

/**
 * Every key path of the object tree, such as `judge.pathCheck`; arrays are values.
 * @param {unknown} value
 * @param {string} [prefix]
 * @returns {string[]}
 */
function keyPaths(value, prefix = '') {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return [];
  return Object.entries(value).flatMap(([key, child]) => [`${prefix}${key}`, ...keyPaths(child, `${prefix}${key}.`)]).sort();
}

/** @param {string} name */
const rawExample = async (name) => JSON.parse(await readFile(path.join(EXAMPLES, name), 'utf8'));

test('each example names every setting the loader fills in, and nothing else', async () => {
  assert.deepEqual(keyPaths(await rawExample('user-config.example.json')), keyPaths(await loadUserConfig(await tempDir('home'))));
  assert.deepEqual(keyPaths(await rawExample('project-config.example.json')), keyPaths(await loadProjectConfig(await tempDir('repo'))));
});

test('user config example: every setting, each at its default', async () => {
  const home = await tempDir('home');
  await copyFile(path.join(EXAMPLES, 'user-config.example.json'), path.join(home, 'config.json'));
  const empty = await tempDir('home');
  assert.deepEqual(await loadUserConfig(home), await loadUserConfig(empty));
});

test('project config example: every setting; all but baseBranch at their defaults', async () => {
  const root = await tempDir('repo');
  await mkdir(path.join(root, '.heirloom'));
  await copyFile(path.join(EXAMPLES, 'project-config.example.json'), path.join(root, '.heirloom', 'config.json'));
  const loaded = await loadProjectConfig(root);
  const defaults = await loadProjectConfig(await tempDir('repo'));
  assert.equal(loaded.baseBranch, 'main');
  assert.deepEqual({ ...loaded, baseBranch: null }, defaults);
});
