// Runs the real hook entry points (run-hook.cmd → bash script → Node) as Claude Code would.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { makeRepo, cloneRepo, tempDir } from '../helpers/git-fixture.mjs';
import { approvedTask } from '../helpers/handoff-fixture.mjs';
import { applyApproval } from '../../skills/using-heirloom/lib/apply.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const RUN_HOOK = path.join(ROOT, 'hooks', 'run-hook.cmd');
const skip = process.platform === 'win32';
const BASH = skip ? '' : execFileSync('bash', ['-c', 'command -v bash'], { encoding: 'utf8' }).trim();

/**
 * @param {'session-start' | 'stop' | 'pre-tool-use'} hook
 * @param {{ input?: unknown, env?: Record<string, string | undefined>, cwd?: string, host?: string }} [options]
 *   `host`: the host argument a host's hooks file passes after the hook name
 */
function runHook(hook, { input = {}, env = {}, cwd = ROOT, host } = {}) {
  const started = Date.now();
  const result = spawnSync(BASH, [RUN_HOOK, hook, ...(host ? [host] : [])], {
    cwd,
    input: typeof input === 'string' ? input : JSON.stringify(input),
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 20_000,
  });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, ms: Date.now() - started };
}

/** @param {string} version */
async function fakeNode(version) {
  const dir = await tempDir('fakenode');
  const file = path.join(dir, 'node');
  await writeFile(file, `#!/bin/sh\necho ${version}\n`);
  await chmod(file, 0o755);
  return file;
}

/** No usable Node: an explicit path that does not exist, so no fallback install is tried. */
const NO_NODE = { HEIRLOOM_NODE: '/nonexistent/node' };

test('hooks.json wires SessionStart (startup|resume|clear|compact), Stop and PreToolUse (Bash) through run-hook.cmd', { skip }, async () => {
  const config = JSON.parse(await readFile(path.join(ROOT, 'hooks', 'hooks.json'), 'utf8'));
  assert.equal(config.hooks.SessionStart[0].matcher, 'startup|resume|clear|compact');
  assert.match(config.hooks.SessionStart[0].hooks[0].command, /run-hook\.cmd" session-start$/);
  assert.match(config.hooks.Stop[0].hooks[0].command, /run-hook\.cmd" stop$/);
  assert.equal(config.hooks.PreToolUse[0].matcher, 'Bash');
  assert.match(config.hooks.PreToolUse[0].hooks[0].command, /run-hook\.cmd" pre-tool-use$/);
});

test('run-hook.cmd on Windows looks for Git Bash under %ProgramFiles% and next to git on PATH, and prints {} for Antigravity and Cursor without it', async () => {
  const text = await readFile(RUN_HOOK, 'utf8');
  const windows = text.slice(0, text.indexOf('\nCMDBLOCK\n')).split(/\r?\n/);
  assert.ok(windows.some((l) => l.includes('if exist "%ProgramFiles%\\Git\\bin\\bash.exe"')), 'checks %ProgramFiles%');
  assert.ok(windows.some((l) => /where git\.exe/.test(l) && l.includes('..\\bin\\bash.exe')), 'derives Git Bash from git.exe on PATH');
  for (const host of ['antigravity', 'cursor']) {
    assert.ok(windows.includes(`if not defined BASH_EXE if /i "%~2"=="${host}" echo {}`), host);
  }
  const quit = windows.indexOf('if not defined BASH_EXE exit /b 0');
  assert.ok(windows.findIndex((l) => l.endsWith('echo {}')) < quit, 'prints {} before giving up');
});

test('session-start without Node injects a one-line notice and exits 0', { skip }, () => {
  const r = runHook('session-start', { env: NO_NODE });
  assert.equal(r.status, 0);
  const out = JSON.parse(r.stdout);
  assert.equal(out.hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(out.hookSpecificOutput.additionalContext, /Node 20 이상이 필요합니다/);
});

test('without node on PATH the hooks use Node from a version manager or Homebrew', { skip: skip || existsSync('/usr/bin/node') || existsSync('/bin/node') }, async () => {
  const home = await tempDir('user-home');
  const bin = path.join(home, '.volta', 'bin');
  await mkdir(bin, { recursive: true });
  const used = path.join(home, 'used');
  await writeFile(path.join(bin, 'node'), `#!/bin/sh\necho used >> '${used}'\nexec '${process.execPath}' "$@"\n`);
  await chmod(path.join(bin, 'node'), 0o755);
  const r = runHook('session-start', { env: { PATH: '/usr/bin:/bin', HOME: home, VOLTA_HOME: undefined, HEIRLOOM_NODE: undefined, HEIRLOOM_HOME: await tempDir('home') } });
  assert.equal(r.status, 0);
  assert.match(JSON.parse(r.stdout).hookSpecificOutput.additionalContext, /<heirloom-convention>/);
  assert.ok(existsSync(used), 'the Volta node ran');
});

test('session-start with Node older than 20 injects the same notice, naming the version it found', { skip }, async () => {
  const r = runHook('session-start', { env: { HEIRLOOM_NODE: await fakeNode('v18.19.0') } });
  assert.equal(r.status, 0);
  const notice = JSON.parse(r.stdout).hookSpecificOutput.additionalContext;
  assert.match(notice, /Node 20 이상/);
  assert.match(notice, /Node 18 발견/);
});

test('stop without Node, or with old Node, prints nothing and exits 0', { skip }, async () => {
  for (const env of [NO_NODE, { HEIRLOOM_NODE: await fakeNode('v16.0.0') }]) {
    const r = runHook('stop', { env, input: { stop_hook_active: false } });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
  }
});

test('session-start with Node injects the convention and project index', { skip }, async () => {
  const upstream = await makeRepo();
  const repo = await cloneRepo(upstream);
  const home = await tempDir('home');
  const r = runHook('session-start', {
    input: { hook_event_name: 'SessionStart', source: 'compact', cwd: repo.dir },
    env: { HEIRLOOM_HOME: home },
  });
  assert.equal(r.status, 0, r.stderr);
  const context = JSON.parse(r.stdout).hookSpecificOutput.additionalContext;
  assert.match(context, /<heirloom-convention>[\s\S]*prepare-handoff[\s\S]*<\/heirloom-convention>/);
  assert.match(context, /<heirloom-project>[\s\S]*## 규칙/);
});

test('session-start tolerates invalid stdin', { skip }, async () => {
  const home = await tempDir('home');
  const r = runHook('session-start', { input: 'not json', env: { HEIRLOOM_HOME: home }, cwd: await tempDir('plain') });
  assert.equal(r.status, 0);
  assert.match(JSON.parse(r.stdout).hookSpecificOutput.additionalContext, /<heirloom-convention>/);
});

test('stop blocks once per state with a reminder, and never when stop_hook_active', { skip }, async () => {
  const upstream = await makeRepo({ 'README.txt': 'hello\n' });
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  await repo.write('docs/superpowers/specs/x.md', 'spec\n');
  await repo.write('src/a.mjs', 'export {};\n');
  const home = await tempDir('home');
  const env = { HEIRLOOM_HOME: home };

  const active = runHook('stop', { input: { stop_hook_active: true, cwd: repo.dir }, env });
  assert.equal(active.status, 0);
  assert.equal(active.stdout, '');

  const first = runHook('stop', { input: { stop_hook_active: false, cwd: repo.dir }, env });
  assert.equal(first.status, 0, first.stderr);
  const out = JSON.parse(first.stdout);
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /prepare-handoff/);

  const second = runHook('stop', { input: { stop_hook_active: false, cwd: repo.dir }, env });
  assert.equal(second.status, 0);
  assert.equal(second.stdout, '');
});

test('stop passes the transcript on: a spec already on main counts once the session read it', { skip }, async () => {
  const upstream = await makeRepo({ 'README.txt': 'hello\n', 'docs/superpowers/specs/units.md': '# 단위\n' });
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  await repo.write('src/a.mjs', 'export const a = 1;\n');
  const env = { HEIRLOOM_HOME: await tempDir('home') };

  assert.equal(runHook('stop', { input: { stop_hook_active: false, cwd: repo.dir }, env }).stdout, '', 'without a transcript the unchanged spec is not seen');

  const transcriptPath = path.join(await tempDir('transcript'), 'session.jsonl');
  const read = { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't1', name: 'Read', input: { file_path: path.join(repo.dir, 'docs/superpowers/specs/units.md') } }] } };
  await writeFile(transcriptPath, `${JSON.stringify(read)}\n`);
  const r = runHook('stop', { input: { stop_hook_active: false, cwd: repo.dir, transcript_path: transcriptPath }, env });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout);
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /docs\/superpowers\/specs\/units\.md \(이번 세션에서 읽음\)/);
});

test('codex: the shared hooks.json gives the same SessionStart and Stop output, and a Codex transcript counts', { skip }, async () => {
  const upstream = await makeRepo({ 'README.txt': 'hello\n', 'docs/superpowers/specs/units.md': '# 단위\n' });
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  await repo.write('src/a.mjs', 'export const a = 1;\n');
  const env = { HEIRLOOM_HOME: await tempDir('home') };

  // Codex hook input: same field names as Claude Code, plus a few of its own.
  const start = runHook('session-start', { input: { session_id: 's', hook_event_name: 'SessionStart', source: 'compact', cwd: repo.dir, model: 'm', transcript_path: null }, env });
  assert.equal(start.status, 0, start.stderr);
  assert.match(JSON.parse(start.stdout).hookSpecificOutput.additionalContext, /prepare-handoff/);

  const transcriptPath = path.join(await tempDir('transcript'), 'rollout.jsonl');
  const exec = { type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', input: `await tools.exec_command({cmd:"cat docs/superpowers/specs/units.md",workdir:${JSON.stringify(repo.dir)}})` } };
  await writeFile(transcriptPath, `${JSON.stringify(exec)}\n`);
  const stop = runHook('stop', { input: { session_id: 's', turn_id: 'u', hook_event_name: 'Stop', stop_hook_active: false, last_assistant_message: '끝', cwd: repo.dir, transcript_path: transcriptPath }, env });
  assert.equal(stop.status, 0, stop.stderr);
  const out = JSON.parse(stop.stdout);
  assert.equal(out.decision, 'block');
  assert.match(out.reason, /units\.md \(이번 세션에서 읽음\)/);
});

test('host argument: codex is accepted; an unknown host falls back to Claude Code output with a note on stderr', { skip }, async () => {
  const upstream = await makeRepo();
  const repo = await cloneRepo(upstream);
  const env = { HEIRLOOM_HOME: await tempDir('home') };
  const codex = runHook('session-start', { host: 'codex', input: { cwd: repo.dir }, env });
  assert.equal(codex.status, 0, codex.stderr);
  assert.equal(JSON.parse(codex.stdout).hookSpecificOutput.hookEventName, 'SessionStart');

  const unknown = runHook('session-start', { host: 'vim', input: { cwd: repo.dir }, env });
  assert.equal(unknown.status, 0);
  assert.equal(JSON.parse(unknown.stdout).hookSpecificOutput.hookEventName, 'SessionStart');
  assert.match(unknown.stderr, /vim/);
});

test('antigravity: SessionStart injects a system message; Stop continues once, and only after a normal stop', { skip }, async () => {
  const upstream = await makeRepo({ 'README.txt': 'hello\n' });
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  await repo.write('docs/superpowers/specs/units.md', '# 단위\n');
  await repo.write('src/a.mjs', 'export const a = 1;\n');
  const env = { HEIRLOOM_HOME: await tempDir('home') };
  // Antigravity hook input: camelCase, the workspace in workspacePaths and cwd.
  const common = { conversationId: 'c', workspacePaths: [repo.dir], cwd: repo.dir, transcriptPath: '/nowhere/transcript.jsonl', modelName: 'auto' };

  const start = runHook('session-start', { host: 'antigravity', input: { ...common, hookEventName: 'SessionStart' }, env });
  assert.equal(start.status, 0, start.stderr);
  const steps = JSON.parse(start.stdout).injectSteps;
  assert.equal(steps.length, 1);
  assert.match(steps[0].systemMessage.systemMessage, /prepare-handoff/);

  const stop = (/** @type {object} */ extra) => runHook('stop', { host: 'antigravity', input: { ...common, hookEventName: 'Stop', executionNum: 0, fullyIdle: true, continuationActive: false, ...extra }, env });
  for (const reason of ['USER_CANCELED', 'ERROR']) {
    const r = stop({ terminationReason: reason });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), {}, `${reason}: no reminder, and an empty object rather than nothing`);
  }
  assert.deepEqual(JSON.parse(stop({ terminationReason: 'NO_TOOL_CALL', continuationActive: true }).stdout), {});

  const first = stop({ terminationReason: 'NO_TOOL_CALL' });
  const out = JSON.parse(first.stdout);
  assert.equal(out.decision, 'continue');
  assert.match(out.reason, /prepare-handoff/);
  assert.deepEqual(JSON.parse(stop({ terminationReason: 'NO_TOOL_CALL' }).stdout), {}, 'once per state');
});

test('antigravity without Node: SessionStart injects the notice as a system message, Stop prints {}', { skip }, () => {
  const env = NO_NODE;
  const start = runHook('session-start', { host: 'antigravity', env });
  assert.equal(start.status, 0);
  assert.match(JSON.parse(start.stdout).injectSteps[0].systemMessage.systemMessage, /Node 20 이상이 필요합니다/);
  const stop = runHook('stop', { host: 'antigravity', env });
  assert.equal(stop.status, 0);
  assert.deepEqual(JSON.parse(stop.stdout), {});
});

test('antigravity: when cwd is not the repository (a folder added with --add-dir comes first), the hooks use the workspace that is', { skip }, async () => {
  const upstream = await makeRepo({ 'README.txt': 'hello\n' });
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  await repo.write('docs/superpowers/specs/units.md', '# 단위\n');
  await repo.write('src/a.mjs', 'export const a = 1;\n');
  const home = await tempDir('home');
  const env = { HEIRLOOM_HOME: home };
  // Seen with agy 1.5.7 and `--add-dir <HEIRLOOM_HOME>`: cwd and the first workspace are the added folder.
  const common = { conversationId: 'c', workspacePaths: [home, repo.dir], cwd: home, transcriptPath: '/b/c/transcript_full.jsonl', modelName: 'auto' };

  const start = runHook('session-start', { host: 'antigravity', input: { ...common, hookEventName: 'SessionStart' }, env });
  assert.equal(start.status, 0, start.stderr);
  assert.match(JSON.parse(start.stdout).injectSteps[0].systemMessage.systemMessage, /<heirloom-project/, 'the project block of the repository');

  const stop = runHook('stop', { host: 'antigravity', input: { ...common, hookEventName: 'Stop', terminationReason: 'NO_TOOL_CALL', fullyIdle: true, continuationActive: false }, env });
  assert.equal(JSON.parse(stop.stdout).decision, 'continue', 'reminded for the spec in the repository');

  const { currentSession } = await import('../../skills/using-heirloom/lib/conversation.mjs');
  const { repoInfo } = await import('../../skills/using-heirloom/lib/git.mjs');
  assert.equal((await currentSession({ home, root: (await repoInfo(repo.dir)).root })).transcriptPath, '/b/c/transcript_full.jsonl');
});

test('antigravity: hooks.json at the plugin root runs run-hook.cmd from the plugin folder with the host name', { skip }, async () => {
  const config = JSON.parse(await readFile(path.join(ROOT, 'hooks.json'), 'utf8'));
  assert.deepEqual(Object.keys(config), ['heirloom']);
  const { SessionStart, Stop, PreToolUse, ...rest } = config.heirloom;
  assert.deepEqual(rest, {}, 'only the three events');
  assert.deepEqual(SessionStart.map((/** @type {any} */ h) => h.command), ['./hooks/run-hook.cmd session-start antigravity']);
  assert.deepEqual(Stop.map((/** @type {any} */ h) => h.command), ['./hooks/run-hook.cmd stop antigravity']);
  // PreToolUse takes the grouped form: a matcher on the tool name, then the hooks.
  assert.deepEqual(PreToolUse.map((/** @type {any} */ g) => g.matcher), ['run_command']);
  const guard = PreToolUse[0].hooks;
  assert.deepEqual(guard.map((/** @type {any} */ h) => h.command), ['./hooks/run-hook.cmd pre-tool-use antigravity']);
  for (const h of [...SessionStart, ...Stop, ...guard]) assert.equal(h.timeout, 10);

  // As Antigravity runs it: sh -c in the folder that holds hooks.json.
  const upstream = await makeRepo();
  const repo = await cloneRepo(upstream);
  const r = spawnSync('sh', ['-c', SessionStart[0].command], { cwd: ROOT, input: JSON.stringify({ cwd: repo.dir, workspacePaths: [repo.dir] }), encoding: 'utf8', env: { ...process.env, HEIRLOOM_HOME: await tempDir('home') } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(JSON.parse(r.stdout).injectSteps[0].systemMessage.systemMessage);
});

test('HEIRLOOM_DISABLE_CONVENTION=1 (evaluation only) injects nothing at session start; Stop still reminds', { skip }, async () => {
  const upstream = await makeRepo({ 'README.txt': 'hello\n' });
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  await repo.write('docs/superpowers/specs/units.md', '# 단위\n');
  await repo.write('src/a.mjs', 'export const a = 1;\n');
  const env = { HEIRLOOM_HOME: await tempDir('home'), HEIRLOOM_DISABLE_CONVENTION: '1' };
  const claude = runHook('session-start', { input: { cwd: repo.dir }, env });
  assert.equal(claude.status, 0, claude.stderr);
  assert.equal(claude.stdout, '');
  const antigravity = runHook('session-start', { host: 'antigravity', input: { cwd: repo.dir }, env });
  assert.deepEqual(JSON.parse(antigravity.stdout), {});
  const stop = runHook('stop', { input: { cwd: repo.dir, stop_hook_active: false }, env });
  assert.equal(JSON.parse(stop.stdout).decision, 'block');
});

test('session-start and stop record the session transcript per worktree, for the conversation of a handoff', { skip }, async () => {
  const upstream = await makeRepo({ 'src/a.mjs': 'export const a = 1;\n' });
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  const home = await tempDir('home');
  const { currentSession } = await import('../../skills/using-heirloom/lib/conversation.mjs');
  const { repoInfo } = await import('../../skills/using-heirloom/lib/git.mjs');
  const { root } = await repoInfo(repo.dir);

  runHook('session-start', { input: { cwd: repo.dir, source: 'startup' }, env: { HEIRLOOM_HOME: home } });
  assert.equal((await currentSession({ home, root })).reason, 'no_session', 'no transcript, nothing recorded');
  runHook('session-start', { input: { cwd: repo.dir, source: 'startup', transcript_path: '/t/a.jsonl' }, env: { HEIRLOOM_HOME: home } });
  assert.equal((await currentSession({ home, root })).transcriptPath, '/t/a.jsonl');

  // Codex may start without a transcript path; the Stop hook records it.
  await repo.write('src/a.mjs', 'export const a = 2;\n');
  const stop = runHook('stop', { host: 'antigravity', input: { cwd: repo.dir, transcriptPath: '/t/b.jsonl', terminationReason: 'NO_TOOL_CALL', fullyIdle: true }, env: { HEIRLOOM_HOME: home } });
  assert.equal(stop.status, 0);
  assert.equal((await currentSession({ home, root })).transcriptPath, '/t/b.jsonl');
  assert.deepEqual(JSON.parse(stop.stdout), {}, 'no stop notice for work without a spec');
});

test('HEIRLOOM_HOOK_LOG=1 records each hook input and output in HEIRLOOM_HOME/hook-log.jsonl', { skip }, async () => {
  const upstream = await makeRepo();
  const repo = await cloneRepo(upstream);
  const home = await tempDir('home');
  runHook('session-start', { host: 'codex', input: { cwd: repo.dir, source: 'startup' }, env: { HEIRLOOM_HOME: home, HEIRLOOM_HOOK_LOG: '1' } });
  runHook('stop', { input: { cwd: repo.dir, stop_hook_active: true }, env: { HEIRLOOM_HOME: home, HEIRLOOM_HOOK_LOG: '1' } });
  const lines = (await readFile(path.join(home, 'hook-log.jsonl'), 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(lines.map((l) => [l.hook, l.host]), [['session-start', 'codex'], ['stop', 'claude-code']]);
  assert.equal(lines[0].input.source, 'startup');
  assert.equal(typeof lines[0].output.hookSpecificOutput.additionalContext, 'string');
  assert.equal(lines[1].output, null, 'nothing was printed');
  assert.match(lines[0].at, /^\d{4}-/);

  const quiet = await tempDir('home');
  runHook('session-start', { input: { cwd: repo.dir }, env: { HEIRLOOM_HOME: quiet } });
  await assert.rejects(readFile(path.join(quiet, 'hook-log.jsonl'), 'utf8'), 'no log without the variable');
});

test('stop gives up silently when the time budget is exceeded', { skip }, async () => {
  const upstream = await makeRepo();
  const repo = await cloneRepo(upstream);
  await repo.write('docs/superpowers/specs/x.md', 'spec\n');
  const r = runHook('stop', {
    input: { stop_hook_active: false, cwd: repo.dir },
    env: { HEIRLOOM_HOME: await tempDir('home'), HEIRLOOM_HOOK_TIMEOUT_MS: '1' },
  });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});

test('stop and pre-tool-use still print {} for Antigravity and Cursor when the time budget is exceeded', { skip }, async () => {
  const upstream = await makeRepo();
  const repo = await cloneRepo(upstream);
  const env = { HEIRLOOM_HOME: await tempDir('home'), HEIRLOOM_HOOK_TIMEOUT_MS: '1' };
  const stop = runHook('stop', { host: 'antigravity', input: { cwd: repo.dir, terminationReason: 'NO_TOOL_CALL' }, env });
  assert.equal(stop.status, 0);
  assert.deepEqual(JSON.parse(stop.stdout), {});
  for (const [host, input] of /** @type {const} */ ([['antigravity', { cwd: repo.dir, toolCall: { name: 'run_command', args: { CommandLine: 'git push' } } }], ['cursor', { command: 'git push', cwd: repo.dir }]])) {
    const r = runHook('pre-tool-use', { host, input, env });
    assert.equal(r.status, 0);
    assert.deepEqual(JSON.parse(r.stdout), {}, host);
  }
});

test('session-start gives up within its time budget when git hangs, still printing {} for Antigravity', { skip }, async () => {
  const bin = await tempDir('hanging-git');
  await writeFile(path.join(bin, 'git'), '#!/bin/sh\nsleep 10\n');
  await chmod(path.join(bin, 'git'), 0o755);
  const dir = await tempDir('repo');
  const r = runHook('session-start', {
    host: 'antigravity',
    input: { cwd: dir },
    env: { PATH: `${bin}${path.delimiter}${process.env.PATH}`, HEIRLOOM_HOME: await tempDir('home'), HEIRLOOM_HOOK_TIMEOUT_MS: '500' },
  });
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout), {});
  assert.ok(r.ms < 5000, `took ${r.ms}ms`);
});

test('session-start looks up the repository once for its context and once for the session record', { skip }, async () => {
  const upstream = await makeRepo();
  const repo = await cloneRepo(upstream);
  const bin = await tempDir('counting-git');
  const log = path.join(bin, 'calls.log');
  const realGit = execFileSync('bash', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
  await writeFile(path.join(bin, 'git'), `#!/bin/sh\necho "$*" >> '${log}'\nexec '${realGit}' "$@"\n`);
  await chmod(path.join(bin, 'git'), 0o755);
  const r = runHook('session-start', {
    input: { cwd: repo.dir, source: 'startup', transcript_path: '/t/a.jsonl' },
    env: { PATH: `${bin}${path.delimiter}${process.env.PATH}`, HEIRLOOM_HOME: await tempDir('home') },
  });
  assert.equal(r.status, 0, r.stderr);
  const lookups = (await readFile(log, 'utf8')).split('\n').filter((l) => l === 'rev-parse --show-toplevel --absolute-git-dir --git-common-dir');
  assert.equal(lookups.length, 2);
});

test('stop finishes within the 2 second budget on a small repository', { skip }, async () => {
  const upstream = await makeRepo();
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  await repo.write('docs/superpowers/specs/x.md', 'spec\n');
  const r = runHook('stop', { input: { stop_hook_active: false, cwd: repo.dir }, env: { HEIRLOOM_HOME: await tempDir('home') } });
  assert.equal(r.status, 0);
  assert.ok(r.ms < 2000, `took ${r.ms}ms`);
});

test('cursor: sessionStart runs from the plugin folder and uses workspace_roots; without Node it still injects the notice', { skip }, async () => {
  const upstream = await makeRepo({ 'README.txt': 'hello\n' });
  const repo = await cloneRepo(upstream);
  const home = await tempDir('home');
  // Cursor runs hooks with the plugin root as working directory and gives no cwd.
  const input = { conversation_id: 'c', session_id: 'c', hook_event_name: 'sessionStart', workspace_roots: [repo.dir], transcript_path: null };
  const start = runHook('session-start', { host: 'cursor', cwd: ROOT, input, env: { HEIRLOOM_HOME: home } });
  assert.equal(start.status, 0, start.stderr);
  const context = JSON.parse(start.stdout).additional_context;
  assert.match(context, /prepare-handoff/);
  assert.match(context, /<heirloom-project>/, 'the project block of the workspace, not of the plugin folder');

  const missing = runHook('session-start', { host: 'cursor', env: NO_NODE });
  assert.match(JSON.parse(missing.stdout).additional_context, /Node 20 이상이 필요합니다/);

  const cfg = JSON.parse(await readFile(path.join(ROOT, 'hooks', 'hooks-cursor.json'), 'utf8'));
  assert.equal(cfg.version, 1);
  assert.deepEqual(Object.keys(cfg.hooks), ['sessionStart', 'beforeShellExecution'], 'Cursor CLI runs no stop hook');
  assert.match(cfg.hooks.sessionStart[0].command, /^"\$\{CURSOR_PLUGIN_ROOT\}\/hooks\/run-hook\.cmd" session-start cursor$/);
  assert.match(cfg.hooks.beforeShellExecution[0].command, /^"\$\{CURSOR_PLUGIN_ROOT\}\/hooks\/run-hook\.cmd" pre-tool-use cursor$/);
});

/** A clone on branch feat with one unpushed code commit, and a Heirloom home. */
async function unjudgedCommit() {
  const upstream = await makeRepo({ 'README.txt': 'hello\n' });
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  await repo.write('src/a.mjs', 'export const a = 1;\n');
  repo.commitAll('code');
  return { repo, env: { HEIRLOOM_HOME: await tempDir('home') } };
}

test('pre-tool-use: an unjudged push is denied; other commands and tools pass silently', { skip }, async () => {
  const { repo, env } = await unjudgedCommit();
  const bash = (/** @type {string} */ command) => runHook('pre-tool-use', { input: { hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, cwd: repo.dir }, env });

  const denied = bash('git add . && git push -u origin feat');
  assert.equal(denied.status, 0, denied.stderr);
  const out = JSON.parse(denied.stdout).hookSpecificOutput;
  assert.equal(out.hookEventName, 'PreToolUse');
  assert.equal(out.permissionDecision, 'deny');
  assert.match(out.permissionDecisionReason, /prepare-handoff/);

  for (const command of ['ls', 'git status', 'git commit -m "then git push"']) {
    const r = bash(command);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '', command);
  }
  const read = runHook('pre-tool-use', { input: { tool_name: 'Read', tool_input: { file_path: 'git push' }, cwd: repo.dir }, env });
  assert.equal(read.stdout, '');

  const codex = runHook('pre-tool-use', { host: 'codex', input: { tool_name: 'Bash', tool_input: { command: 'gh pr create --fill' }, cwd: repo.dir }, env });
  assert.equal(JSON.parse(codex.stdout).hookSpecificOutput.permissionDecision, 'deny', 'codex shares the Claude Code format');
});

test('pre-tool-use: the push and PR of a judged, applied task pass', { skip }, async () => {
  const t = await approvedTask();
  await applyApproval({ home: t.home, taskId: t.taskId });
  t.repo.commitAll('records');
  for (const command of ['git push -u origin feat', 'gh pr create --base main --head feat --title t --body-file /tmp/b']) {
    const r = runHook('pre-tool-use', { input: { tool_name: 'Bash', tool_input: { command }, cwd: t.repo.dir }, env: { HEIRLOOM_HOME: t.home } });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, '', command);
  }
});

test('pre-tool-use checks the worktree the command runs in, not the clean checkout the hook starts in', { skip }, async () => {
  const upstream = await makeRepo({ 'README.txt': 'hello\n' });
  const repo = await cloneRepo(upstream);
  const worktree = path.join(repo.dir, '.worktrees', 'feat');
  repo.git('worktree', 'add', '-q', '-b', 'feat', worktree);
  await writeFile(path.join(worktree, 'a.mjs'), 'export const a = 1;\n');
  execFileSync('git', ['-C', worktree, 'add', '-A']);
  execFileSync('git', ['-C', worktree, 'commit', '-q', '-m', 'code']);
  const env = { HEIRLOOM_HOME: await tempDir('home') };
  const bash = (/** @type {string} */ command) => runHook('pre-tool-use', { input: { tool_name: 'Bash', tool_input: { command }, cwd: repo.dir }, env });

  for (const command of ['cd .worktrees/feat && git push -u origin feat', `cd ${worktree} && git push`, `git -C ${worktree} push`]) {
    const r = bash(command);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).hookSpecificOutput.permissionDecision, 'deny', command);
  }
  const agy = runHook('pre-tool-use', { host: 'antigravity', input: { toolCall: { name: 'run_command', args: { CommandLine: 'git push', Cwd: worktree } }, cwd: repo.dir, workspacePaths: [repo.dir] }, env });
  assert.equal(JSON.parse(agy.stdout).decision, 'deny', 'the tool call names its own folder');

  const main = bash('git push');
  assert.equal(main.status, 0, main.stderr);
  assert.equal(main.stdout, '', 'the clean main checkout has nothing to send');
});

test('pre-tool-use (Antigravity, Cursor): each host gets its own deny and allow output', { skip }, async () => {
  const { repo, env } = await unjudgedCommit();
  const agy = (/** @type {string} */ command) => runHook('pre-tool-use', { host: 'antigravity', input: { hookEventName: 'PreToolUse', toolCall: { name: 'run_command', args: { CommandLine: command } }, cwd: repo.dir, workspacePaths: [repo.dir] }, env });
  const denied = JSON.parse(agy('git push').stdout);
  assert.equal(denied.decision, 'deny');
  assert.match(denied.reason, /prepare-handoff/);
  assert.deepEqual(JSON.parse(agy('ls').stdout), {});

  // Cursor runs hooks from the plugin folder; the shell's cwd comes in the input.
  const cursor = (/** @type {string} */ command) => runHook('pre-tool-use', { host: 'cursor', cwd: ROOT, input: { hook_event_name: 'beforeShellExecution', command, cwd: repo.dir, workspace_roots: [repo.dir] }, env });
  const blocked = JSON.parse(cursor('git push origin feat').stdout);
  assert.equal(blocked.permission, 'deny');
  assert.match(blocked.agent_message, /prepare-handoff/);
  assert.equal(blocked.user_message, blocked.agent_message);
  assert.deepEqual(JSON.parse(cursor('ls').stdout), {});
});

test('pre-tool-use without Node lets every command run', { skip }, () => {
  const env = NO_NODE;
  const input = { tool_name: 'Bash', tool_input: { command: 'git push' } };
  const claude = runHook('pre-tool-use', { env, input });
  assert.equal(claude.status, 0);
  assert.equal(claude.stdout, '');
  for (const host of ['antigravity', 'cursor']) {
    const r = runHook('pre-tool-use', { host, env, input });
    assert.equal(r.status, 0);
    assert.deepEqual(JSON.parse(r.stdout), {}, host);
  }
});

test('pre-tool-use gives up and lets the command run when the time budget is exceeded', { skip }, async () => {
  const { repo, env } = await unjudgedCommit();
  const r = runHook('pre-tool-use', { input: { tool_name: 'Bash', tool_input: { command: 'git push' }, cwd: repo.dir }, env: { ...env, HEIRLOOM_HOOK_TIMEOUT_MS: '1' } });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
});
