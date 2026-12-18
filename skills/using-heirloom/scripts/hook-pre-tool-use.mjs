// PreToolUse hook: stop a shell command that sends unjudged code out (a push, or the creation of
// a pull request or merge request). Fails open: an error or the time budget lets it run.
// Usage: hook-pre-tool-use.mjs [<host>]   (the host's hooks file names it; Claude Code by default)

import path from 'node:path';

import { classifyCommand, evaluatePush } from '../lib/push-guard.mjs';
import { emit, hookCwd, hookHost, logHook, readStdinJson } from '../lib/hook-io.mjs';
import { heirloomHome } from '../lib/paths.mjs';

const budgetMs = Number(process.env.HEIRLOOM_HOOK_TIMEOUT_MS) || 3000;
const timer = setTimeout(() => process.exit(0), budgetMs);

const host = hookHost(process.argv[2]);
const raw = await readStdinJson();
const home = heirloomHome();
/** @type {unknown} */
let output = host.emptyOutput;
try {
  const { command, cwd } = host.readToolCommand(raw);
  // Most commands send nothing out; they pass without touching git.
  if (command && classifyCommand(command).length) {
    // The call's own folder when the host names one; evaluatePush follows the command's cd and -C from there.
    const hookDir = await hookCwd(host.readHookInput(raw));
    const decision = await evaluatePush({ cwd: cwd ? path.resolve(hookDir, cwd) : hookDir, home, command });
    if (decision.reason === 'error') process.stderr.write(`heirloom pre-tool-use hook: ${decision.error}\n`);
    if (!decision.allow) output = host.denyOutput(decision.message);
  }
} catch (err) {
  process.stderr.write(`heirloom pre-tool-use hook: ${err instanceof Error ? err.message : String(err)}\n`);
} finally {
  if (output !== null) emit(output);
  await logHook({ home, hook: 'pre-tool-use', host: host.name, input: raw, output });
  clearTimeout(timer);
}
