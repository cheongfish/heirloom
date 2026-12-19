// Runs hooks/run-hook.cmd under cmd.exe, as a host on Windows does: its batch block finds Git
// Bash and hands the hook name and host on to the bash script. Windows only; CI runs this file
// on windows-latest (.github/workflows/ci.yml).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RUN_HOOK = path.join(ROOT, 'hooks', 'run-hook.cmd');
const skip = process.platform === 'win32' ? false : 'cmd.exe는 Windows에만 있음';

/**
 * @param {string[]} args
 * @param {{ input?: unknown, env?: Record<string, string> }} [options]
 */
async function runHook(args, { input = {}, env = {} } = {}) {
  const home = await mkdtemp(path.join(tmpdir(), 'heirloom-home-'));
  const r = spawnSync('cmd.exe', ['/d', '/c', RUN_HOOK, ...args], {
    cwd: home,
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, HEIRLOOM_HOME: home, ...env },
    timeout: 30_000,
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

test('windows: without a hook name run-hook.cmd exits 0 and prints nothing', { skip }, async () => {
  const r = await runHook([]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, '');
});

test('windows: session-start runs through Git Bash and Node and injects the convention', { skip }, async () => {
  const r = await runHook(['session-start']);
  assert.equal(r.status, 0, r.stderr);
  assert.match(JSON.parse(r.stdout).hookSpecificOutput.additionalContext, /<heirloom-convention>/);
});

test('windows: the host name reaches the hook as its first argument', { skip }, async () => {
  const cursor = await runHook(['session-start', 'cursor']);
  assert.equal(cursor.status, 0, cursor.stderr);
  assert.match(JSON.parse(cursor.stdout).additional_context, /<heirloom-convention>/);

  const stop = await runHook(['stop', 'antigravity'], { input: { stop_hook_active: false }, env: { HEIRLOOM_NODE: '/nonexistent/node' } });
  assert.equal(stop.status, 0, stop.stderr);
  assert.equal(stop.stdout.trim(), '{}');
});
