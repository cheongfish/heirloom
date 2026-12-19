#!/usr/bin/env node
// Development tool: build what users install (the `release` branch) from a source commit
// (default `main`). The release tree holds only the plugin paths below; tests, evals,
// tools, CHANGELOG.md and development files stay on main.
//
//   node tools/build-release.mjs --branch release-build/<YYYYMMDD> [--from main] [--base origin/release] [--first-release]
//
// The release branch is changed only through a pull request: this tool puts one build commit,
// on top of the current release tip (`--base`), on a new temporary branch (`--branch`), which
// the agent pushes and opens as a PR into `release`. After the merge the temporary branch is
// deleted locally and on the remote (see AGENTS.md). A `--base` that does not resolve (no
// `git fetch`) stops the build; only `--first-release` starts a release without a parent.
//
// Uses git plumbing only: the working tree, the index and HEAD are never touched. When the
// released files did not change, it creates nothing. Before it creates the build commit, it runs
// the layout and version tests (tests/layout/) of the source commit in a temporary worktree.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/** Top-level paths copied into the release tree. */
export const RELEASE_PATHS = Object.freeze(['.claude-plugin', '.codex-plugin', '.antigravity-plugin', '.cursor-plugin', '.gitattributes', 'LICENSE', 'plugin.json', 'hooks', 'hooks.json', 'rules', 'skills', 'examples']);

/**
 * @param {string} cwd
 * @param {string[]} args
 * @param {string} [input]
 */
function git(cwd, args, input) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }).trim();
}

/** @param {string} cwd @param {string} ref */
function tryRev(cwd, ref) {
  try {
    return git(cwd, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
  } catch {
    return null;
  }
}

/**
 * Run tests/layout/*.test.mjs of `source` in a temporary worktree; throw with their output on failure.
 * @param {string} cwd
 * @param {string} source
 */
function checkLayout(cwd, source) {
  const tmp = mkdtempSync(path.join(tmpdir(), 'heirloom-release-'));
  const dir = path.join(tmp, 'tree');
  try {
    git(cwd, ['worktree', 'add', '--detach', dir, source]);
    const files = readdirSync(path.join(dir, 'tests', 'layout')).filter((f) => f.endsWith('.test.mjs')).map((f) => path.join('tests', 'layout', f));
    // Without NODE_TEST_CONTEXT the child reports and exits on its own even when this runs under node --test.
    const { NODE_TEST_CONTEXT: _, ...env } = process.env;
    const run = spawnSync(process.execPath, ['--test', '--test-reporter=spec', ...files], { cwd: dir, env, encoding: 'utf8' });
    if (run.status !== 0) throw new Error(`${source.slice(0, 7)}의 레이아웃·버전 테스트가 실패함\n${run.stdout}${run.stderr}`);
  } finally {
    try {
      git(cwd, ['worktree', 'remove', '--force', dir]);
    } catch {
      // the worktree was never added
    }
    rmSync(tmp, { recursive: true, force: true });
  }
}

/**
 * @param {{ cwd: string, branch: string, from?: string, base?: string, firstRelease?: boolean }} options
 *   `branch`: the temporary branch to create; `base`: the current release tip;
 *   `firstRelease`: allow a missing `base` and make a commit without a parent
 * @returns {Promise<{ branch: string, base: string | null, source: string, commit: string | null, tree: string, updated: boolean }>}
 */
export async function buildRelease({ cwd, branch, from = 'main', base = 'origin/release', firstRelease = false }) {
  if (!branch) throw new Error('임시 브랜치 이름이 필요함 (--branch release-build/<YYYYMMDD>)');
  if (tryRev(cwd, `refs/heads/${branch}`)) throw new Error(`브랜치가 이미 있음: ${branch}`);
  const source = tryRev(cwd, from);
  if (!source) throw new Error(`소스 커밋을 찾지 못함: ${from}`);
  const parent = tryRev(cwd, base);
  if (!parent && !firstRelease) throw new Error(`release 기준 커밋을 찾지 못함: ${base} (git fetch를 먼저 하거나, 첫 릴리스면 --first-release)`);

  const entries = [];
  for (const p of RELEASE_PATHS) {
    const line = git(cwd, ['ls-tree', source, '--', p]);
    if (!line) throw new Error(`${from}에 ${p}가 없음`);
    entries.push(line);
  }
  const tree = git(cwd, ['mktree'], `${entries.join('\n')}\n`);

  if (parent && git(cwd, ['rev-parse', `${parent}^{tree}`]) === tree) {
    return { branch, base: parent, source, commit: null, tree, updated: false };
  }
  checkLayout(cwd, source);
  const subject = `release: ${from} ${source.slice(0, 7)}`;
  const commit = git(cwd, ['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', subject, '-m', `Source: ${source}`]);
  // Create only: fail if the branch appeared meanwhile.
  git(cwd, ['update-ref', `refs/heads/${branch}`, commit, '']);
  return { branch, base: parent, source, commit, tree, updated: true };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { values } = parseArgs({ options: { from: { type: 'string' }, base: { type: 'string' }, branch: { type: 'string' }, 'first-release': { type: 'boolean' } } });
  try {
    const out = await buildRelease({ cwd: process.cwd(), branch: values.branch ?? '', from: values.from, base: values.base, firstRelease: values['first-release'] });
    console.log(JSON.stringify(out));
    if (out.updated) console.error(`${out.branch}에 빌드 커밋 ${String(out.commit).slice(0, 7)}을 만듦. 올리고 PR을 연다: git push -u origin ${out.branch}`);
    else console.error('release에 바뀐 내용이 없음. 브랜치를 만들지 않음');
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  }
}
