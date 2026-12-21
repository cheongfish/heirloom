// PreToolUse guard: the agent must not send unjudged code out of the machine. A command that
// pushes or opens a pull request (merge request) passes only when the person judged the code
// it sends, or when it sends Markdown alone.
//
// It reads a shell string, so a deliberate workaround gets through; the failure it catches is
// the agent forgetting the handoff. The person can always push by hand, and the merge gate
// (`heirloom/understood` status check) covers that.

import path from 'node:path';

import { loadProjectConfig } from './config.mjs';
import { deriveState, readEvents } from './events.mjs';
import { readJson } from './fsx.mjs';
import { git, listRemotes, repoInfo, resolveBase, tryGit } from './git.mjs';
import { readIds } from './ids.mjs';
import { codeHash } from './judgment-pr.mjs';
import { REPO_DIR, taskPaths } from './paths.mjs';
import { isMarkdownCodePath } from './schema.mjs';
import { computeCommitState } from './state.mjs';
import { readIndex, tasksForWorktree } from './store.mjs';

/**
 * A command that sends code out: a push, or the creation of a pull request or merge request.
 * @typedef {{ kind: 'push', dir: string | null, revs: string[] } | { kind: 'pr', dir: string | null }} ExportCommand
 *   `dir`: the directory the command runs in, relative to where the shell starts (or absolute),
 *   from the `cd`/`pushd` before it and its `git -C`. Null: where the shell starts, also when a
 *   `cd` goes somewhere only the shell knows (no argument, `-`, `~`, a variable).
 *   `revs`: what the push sends, as `git rev-list` arguments (`HEAD`, a source ref, `--branches`).
 */

/**
 * @typedef {{ allow: true, reason: 'not_export' | 'not_git' | 'nothing_to_send' | 'markdown_only' | 'judged' }
 *   | { allow: true, reason: 'error', error: string }
 *   | { allow: false, reason: 'unjudged', message: string }} GuardDecision
 */

// ---------------------------------------------------------------- shell words

const SEPARATORS = ['&&', '||', ';', '|', '&'];

/**
 * Split a shell string into simple commands of words, with `(` and `)` around the commands of a
 * subshell or command substitution. Quotes group words and are removed; text inside single quotes
 * is never a separator. Redirections and here-document bodies are dropped. No expansion, no
 * `bash -c` unwrapping.
 * @param {string} command
 * @returns {(string[] | '(' | ')')[]}
 */
function simpleCommands(command) {
  /** @type {(string[] | '(' | ')')[]} */
  const commands = [];
  /**
   * @param {number} start
   * @param {')' | '`' | null} close
   * @returns {number} the index of `close`, or the end
   */
  const scan = (start, close) => {
    /** @type {string[]} */
    let words = [];
    /** @type {string | null} */
    let word = null;
    /** @type {'redirect' | 'heredoc' | 'heredoc-strip' | null} the word just read is a redirection target */
    let target = null;
    /** @type {{ end: string, strip: boolean }[]} */
    let heredocs = [];
    const endWord = () => {
      if (word === null) return;
      if (target === null) words.push(word);
      else if (target !== 'redirect') heredocs.push({ end: word, strip: target === 'heredoc-strip' });
      target = null;
      word = null;
    };
    const endCommand = () => {
      endWord();
      target = null;
      if (words.length) commands.push(words);
      words = [];
    };
    /** @param {number} from @param {')' | '`'} end */
    const substitution = (from, end) => {
      commands.push('(');
      const stop = scan(from, end);
      commands.push(')');
      return stop;
    };
    let i = start;
    for (; i < command.length; i++) {
      const c = command[i];
      if (c === close) {
        break;
      } else if (c === "'") {
        const end = command.indexOf("'", i + 1);
        const stop = end === -1 ? command.length : end;
        word = (word ?? '') + command.slice(i + 1, stop);
        i = stop;
      } else if (c === '"') {
        let text = '';
        for (i++; i < command.length && command[i] !== '"'; i++) {
          if (command.startsWith('$(', i)) {
            i = substitution(i + 2, ')');
            text += '$()';
          } else if (command[i] === '`') {
            i = substitution(i + 1, '`');
            text += '`';
          } else {
            if (command[i] === '\\' && i + 1 < command.length && '"\\$`\n'.includes(command[i + 1])) i++;
            text += command[i];
          }
        }
        word = (word ?? '') + text;
      } else if (c === '\\' && i + 1 < command.length) {
        if (command[i + 1] !== '\n') word = (word ?? '') + command[i + 1];
        i++;
      } else if (c === '#' && word === null) {
        const end = command.indexOf('\n', i);
        i = (end === -1 ? command.length : end) - 1;
      } else if (c === ' ' || c === '\t') {
        endWord();
      } else if (command.startsWith('$(', i)) {
        i = substitution(i + 2, ')');
        word = (word ?? '') + '$()';
      } else if (c === '`') {
        i = substitution(i + 1, '`');
        word = (word ?? '') + '`';
      } else if (c === '(') {
        endCommand();
        i = substitution(i + 1, ')');
      } else if (c === ')') {
        endCommand();
      } else if (c === '<' || c === '>' || command.startsWith('&>', i)) {
        if (word !== null && /^\d+$/.test(word)) word = null;
        endWord();
        const op = /** @type {RegExpExecArray} */ (/^(?:<<<|<<-|<<|<>|<&|>>|>&|>\||&>>|&>|<|>)/.exec(command.slice(i)))[0];
        target = op === '<<' ? 'heredoc' : op === '<<-' ? 'heredoc-strip' : 'redirect';
        i += op.length - 1;
      } else if (c === '\n') {
        endCommand();
        let next = i + 1;
        for (const { end, strip } of heredocs) {
          while (next < command.length) {
            const nl = command.indexOf('\n', next);
            const lineEnd = nl === -1 ? command.length : nl;
            const line = command.slice(next, lineEnd);
            next = lineEnd + 1;
            if ((strip ? line.replace(/^\t+/, '') : line) === end) break;
          }
        }
        heredocs = [];
        i = next - 1;
      } else {
        const sep = SEPARATORS.find((s) => command.startsWith(s, i));
        if (sep) {
          endCommand();
          i += sep.length - 1;
        } else {
          word = (word ?? '') + c;
        }
      }
    }
    endCommand();
    return i;
  };
  scan(0, null);
  return commands;
}

const ASSIGNMENT = /^[A-Za-z_][A-Za-z0-9_]*=/;

/** A word the shell expands at run time: `~`, a variable, a command substitution, a glob. */
const EXPANDED = /^~|[$`*?[]/;

/**
 * `dir` entered from `from`; null when either is unknown. Relative joins, absolute replaces.
 * @param {string | null} from
 * @param {string | null} dir
 */
const enter = (from, dir) => (dir === null || EXPANDED.test(dir) ? null : path.isAbsolute(dir) ? dir : from === null ? null : path.join(from, dir));

/**
 * Where `cd` or `pushd` goes, or null when the shell decides: no argument (home), `-`, a stack
 * entry (`+1`), `pushd -n`, an expanded word.
 * @param {string[]} args
 */
function cdTarget(args) {
  let i = 0;
  while (/^-[LP]+$/.test(args[i] ?? '')) i++;
  if (args[i] === '--') i++;
  const to = args[i];
  return to === undefined || /^[-+]/.test(to) ? null : to;
}

/** Commands that change the shell's directory, by name: where they go. @type {Record<string, (args: string[]) => string | null>} */
const DIRECTORY_CHANGES = { cd: cdTarget, pushd: cdTarget, popd: () => null };

/** Shell keywords and wrappers that run the words after them as a command, by name: their options that take a value. @type {Record<string, string[]>} */
const RUNS_NEXT = { '!': [], '{': [], if: [], then: [], elif: [], else: [], while: [], until: [], do: [], time: [], command: [], exec: ['-a'], nohup: [], env: ['-u', '--unset', '-C', '--chdir'] };

/**
 * The index of the word that names the program, past assignments, keywords and wrappers.
 * @param {string[]} words
 */
function programStart(words) {
  let i = 0;
  for (;;) {
    while (ASSIGNMENT.test(words[i] ?? '')) i++;
    if (!Object.hasOwn(RUNS_NEXT, words[i])) return i;
    const valueOptions = RUNS_NEXT[words[i]];
    for (i++; words[i]?.startsWith('-'); i++) if (valueOptions.includes(words[i])) i++;
  }
}

// ---------------------------------------------------------------- recognizers

/** git options before the subcommand that take the next word as their value. */
const GIT_VALUE_OPTIONS = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace']);
/** `git push` options that take the next word as their value. */
const PUSH_VALUE_OPTIONS = new Set(['--repo', '--receive-pack', '--exec', '--push-option', '-o']);
/** `git push` short options that take a value (the rest of the bundle, or the next word). */
const PUSH_SHORT_VALUE = new Set(['o']);
/** `git push` options that send refs besides the refspecs: what they send. @type {Record<string, string[]>} */
const PUSH_REF_OPTIONS = { '--all': ['--branches'], '--branches': ['--branches'], '--mirror': ['--branches', '--tags'], '--tags': ['--tags'] };

/**
 * What a refspec sends: nothing for a deletion (`:dst`), every branch for `:` (matching), every
 * branch and tag for a source the shell expands.
 * @param {string} refspec
 */
function refspecRevs(refspec) {
  const spec = refspec.replace(/^\+/, '');
  if (spec === ':') return ['--branches'];
  const src = spec.split(':')[0];
  if (!src) return [];
  return EXPANDED.test(src) ? ['--branches', '--tags'] : [src];
}

/**
 * `git [global options] push …`. Deleting remote branches, dry runs and help send no code.
 * @param {string[]} args
 * @returns {ExportCommand | null}
 */
function gitCommand(args) {
  /** @type {string | null} */
  let dir = '.';
  /** @type {string | null} */
  let workTree = null;
  let i = 0;
  for (; i < args.length && args[i].startsWith('-'); i++) {
    const eq = args[i].startsWith('--') ? args[i].indexOf('=') : -1;
    const name = eq === -1 ? args[i] : args[i].slice(0, eq);
    if (!GIT_VALUE_OPTIONS.has(name)) continue;
    const value = eq === -1 ? args[++i] : args[i].slice(eq + 1);
    if (value === undefined) break;
    if (name === '-C') dir = enter(dir, value);
    if (name === '--git-dir' && workTree === null) workTree = path.basename(value) === '.git' ? path.dirname(value) : value;
    if (name === '--work-tree') workTree = value;
  }
  if (args[i] !== 'push') return null;
  if (workTree !== null) dir = enter(dir, workTree);

  /** @type {string[]} */
  const positional = [];
  /** @type {string[]} */
  const revs = [];
  let dryRun = false;
  let deletes = false;
  let options = true;
  for (let j = i + 1; j < args.length; j++) {
    const a = args[j];
    if (!options || !a.startsWith('-') || a === '-') {
      positional.push(a);
    } else if (a === '--') {
      options = false;
    } else if (a === '--help' || a === '-h') {
      return null;
    } else if (a.startsWith('--')) {
      if (a === '--delete' || a === '--no-delete') deletes = a === '--delete';
      if (a === '--dry-run' || a === '--no-dry-run') dryRun = a === '--dry-run';
      if (Object.hasOwn(PUSH_REF_OPTIONS, a)) revs.push(...PUSH_REF_OPTIONS[a]);
      if (PUSH_VALUE_OPTIONS.has(a)) j++;
    } else {
      for (let k = 1; k < a.length; k++) {
        if (a[k] === 'd') deletes = true;
        if (a[k] === 'n') dryRun = true;
        if (PUSH_SHORT_VALUE.has(a[k])) {
          if (k === a.length - 1) j++;
          break;
        }
      }
    }
  }
  if (dryRun || deletes) return null;
  const refspecs = positional.slice(1);
  for (let k = 0; k < refspecs.length; k++) {
    revs.push(...refspecRevs(refspecs[k] === 'tag' && k + 1 < refspecs.length ? `refs/tags/${refspecs[++k]}` : refspecs[k]));
  }
  if (!refspecs.length && !revs.length) revs.push('HEAD');
  return revs.length ? { kind: 'push', dir, revs } : null;
}

/** `gh api` / `glab api` options that take the next word as their value. */
const API_VALUE_OPTIONS = new Set(['-X', '--method', '-f', '--raw-field', '-F', '--field', '-H', '--header', '--input', '-q', '--jq', '-t', '--template', '--cache', '--hostname', '-p', '--preview']);
/** Options that send a request body: without a method the CLI then sends POST. */
const API_FIELD_OPTIONS = new Set(['-f', '--raw-field', '-F', '--field', '--input']);

/**
 * `<cli> api <path>` sent with POST to a path that creates a pull request or merge request.
 * @param {string[]} args the words after `api`
 * @param {RegExp} createPath
 */
function apiCreates(args, createPath) {
  /** @type {string | null} */
  let method = null;
  let fields = false;
  /** @type {string | null} */
  let target = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith('-') || a === '-') {
      target ??= a;
      continue;
    }
    const eq = a.indexOf('=');
    const long = a.startsWith('--');
    const name = long ? (eq === -1 ? a : a.slice(0, eq)) : a.slice(0, 2);
    const attached = long ? (eq === -1 ? null : a.slice(eq + 1)) : a.length > 2 ? a.slice(2).replace(/^=/, '') : null;
    const value = attached ?? (API_VALUE_OPTIONS.has(name) ? args[++i] : null);
    if (name === '-X' || name === '--method') method = value ?? null;
    if (API_FIELD_OPTIONS.has(name)) fields = true;
  }
  const post = method === null ? fields : method.toUpperCase() === 'POST';
  return post && target !== null && createPath.test(target.replace(/[?#].*/, ''));
}

/** `gh` / `glab` options, before or between the subcommand words, that take the next word as their value. */
const FORGE_VALUE_OPTIONS = new Set(['-R', '--repo']);

/**
 * The words of a forge CLI (`gh`, `glab`): its create subcommand, or its API with POST. Help sends nothing.
 * @param {string[]} create the subcommand words, such as `pr create`
 * @param {RegExp} createPath the API path that creates one
 * @returns {(args: string[]) => ExportCommand | null}
 */
const forgeCommand = (create, createPath) => (args) => {
  if (args.includes('--help') || args.includes('-h')) return null;
  /** @type {number[]} */
  const at = [];
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith('-')) at.push(i);
    else if (FORGE_VALUE_OPTIONS.has(args[i])) i++;
  }
  if (create.every((w, k) => args[at[k]] === w)) return { kind: 'pr', dir: '.' };
  if (args[at[0]] === 'api' && apiCreates(args.slice(at[0] + 1), createPath)) return { kind: 'pr', dir: '.' };
  return null;
};

/**
 * Programs whose commands can send code out, by executable name. Each gives the directory the
 * command works in relative to where it runs (`.`, or its `-C`), null when unknown.
 * @type {Record<string, (args: string[]) => ExportCommand | null>}
 */
const RECOGNIZERS = {
  git: gitCommand,
  gh: forgeCommand(['pr', 'create'], /(?:^|\/)repos\/[^/]+\/[^/]+\/pulls\/?$/),
  glab: forgeCommand(['mr', 'create'], /(?:^|\/)projects\/[^/]+\/merge_requests\/?$/),
};

/**
 * Every command in a shell string that sends code out, in order. Pure: no I/O.
 *
 * Every `cd` before a command counts as having run and succeeded, also one before a `||`; a `cd`
 * inside a `( … )` subshell or command substitution ends with it.
 * @param {string} command
 * @returns {ExportCommand[]}
 */
export function classifyCommand(command) {
  /** @type {ExportCommand[]} */
  const found = [];
  /** @type {string | null} where the commands so far moved the shell; null once unknown */
  let here = '.';
  /** @type {(string | null)[]} where the shell was when each enclosing subshell started */
  const outer = [];
  for (const words of simpleCommands(command)) {
    if (words === '(') {
      outer.push(here);
      continue;
    }
    if (words === ')') {
      if (outer.length) here = /** @type {string | null} */ (outer.pop());
      continue;
    }
    const start = programStart(words);
    if (start >= words.length) continue;
    const program = path.posix.basename(words[start]);
    const args = words.slice(start + 1);
    if (Object.hasOwn(DIRECTORY_CHANGES, words[start])) {
      here = enter(here, DIRECTORY_CHANGES[words[start]](args));
      continue;
    }
    const cmd = Object.hasOwn(RECOGNIZERS, program) ? RECOGNIZERS[program](args) : null;
    if (cmd) {
      const dir = enter(here, cmd.dir);
      found.push({ ...cmd, dir: dir === '.' ? null : dir });
    }
  }
  return found;
}

// ---------------------------------------------------------------- decision

const JUDGED_STATES = new Set(['applied', 'pr_created', 'merged']);

/**
 * Whether HEAD holds exactly the code of a task of this worktree that the person judged and
 * apply-approval applied. Only committed code leaves with a push, so the working tree does not count.
 * @param {{ home: string, info: import('./git.mjs').RepoInfo }} options
 */
async function headJudged({ home, info }) {
  if (!info.head) return false;
  const known = await readIds(info, home);
  if (!known) return false;
  const index = await readIndex(home);
  for (const { taskId } of tasksForWorktree(index, known.worktreeId)) {
    const paths = taskPaths(home, taskId);
    if (!JUDGED_STATES.has(/** @type {string} */ (deriveState(await readEvents(paths.events))))) continue;
    const input = /** @type {any} */ (await readJson(paths.input));
    if (!input || input.branch !== info.branch) continue;
    const mergeBase = (await tryGit(['merge-base', input.base.ref, 'HEAD'], { cwd: info.root })) ?? input.base.mergeBase;
    const committed = await computeCommitState({ root: info.root, mergeBase, commit: info.head });
    if (codeHash(committed.files) === codeHash(input.source.files)) return true;
  }
  return false;
}

/** @param {string} p */
const sendsMarkdownOnly = (p) => p.startsWith(`${REPO_DIR}/`) || isMarkdownCodePath(p);

/**
 * Files changed by the commits no remote has yet, merge commits included.
 * @param {string} root
 * @param {string[]} unpushed `git log` arguments that select those commits
 */
async function unpushedFiles(root, unpushed) {
  const out = await git(['log', '--format=', '--name-only', '--cc', '--no-renames', '-z', ...unpushed], { cwd: root });
  return out.split('\0').filter(Boolean);
}

/**
 * The message that stops the command.
 * @param {{ kind: 'push' | 'pr', base: { ok: true } | { ok: false, why: string } }} options
 */
export function guardMessage({ kind, base }) {
  const what = kind === 'push' ? 'push' : 'PR 생성';
  const lines = [`Heirloom push 가드: 사람이 판정하지 않은 코드를 내보내는 명령(${what})이라 막았다.`];
  if (base.ok) {
    lines.push('spec이 없는 작업도 push나 PR 전에 인계해야 한다. prepare-handoff 스킬을 먼저 실행한다.');
  } else {
    lines.push(
      `spec이 없는 작업도 push나 PR 전에 인계해야 하는데, 대상 브랜치를 정할 수 없다: ${base.why}`,
      '대상 브랜치를 추측하지 않는다. 사용자에게 대상 브랜치를 물어 prepare-handoff 스킬에 --base <브랜치>로 넘긴다.',
      '다음부터 자동으로 정해지게 하려면 `git remote set-head origin --auto`를 실행하거나 .heirloom/config.json에 baseBranch를 둔다.',
    );
  }
  lines.push(
    'push와 PR 생성은 사람이 대시보드에서 판정한 뒤 apply-approval 스킬로 한다. 판정 뒤에 코드를 바꿨다면 다시 인계한다.',
    '꼭 지금 내보내야 한다면 사용자가 직접 push할 수 있다고 알린다.',
  );
  return lines.join('\n');
}

/**
 * @param {{ cwd: string, home: string, command: string }} options
 * @returns {Promise<GuardDecision>}
 */
async function decide({ cwd, home, command }) {
  /** @type {GuardDecision} */
  let decision = { allow: true, reason: 'not_export' };
  for (const cmd of classifyCommand(command)) {
    decision = await decideOne({ cwd, home, cmd });
    if (!decision.allow) return decision;
  }
  return decision;
}

/**
 * @param {{ cwd: string, home: string, cmd: ExportCommand }} options
 * @returns {Promise<GuardDecision>}
 */
async function decideOne({ cwd, home, cmd }) {
  let info;
  try {
    info = await repoInfo(cmd.dir ? path.resolve(cwd, cmd.dir) : cwd);
  } catch {
    return { allow: true, reason: 'not_git' };
  }

  let beyondHead = false;
  if (cmd.kind === 'push') {
    const unpushed = [...cmd.revs, '--not', '--remotes'];
    if (!(await tryGit(['rev-list', '-n', '1', ...unpushed], { cwd: info.root }))) return { allow: true, reason: 'nothing_to_send' };
    if ((await listRemotes(info.root)).length && (await unpushedFiles(info.root, unpushed)).every(sendsMarkdownOnly)) return { allow: true, reason: 'markdown_only' };
    beyondHead = Boolean(await tryGit(['rev-list', '-n', '1', ...unpushed, 'HEAD'], { cwd: info.root }));
  }
  if (!beyondHead && (await headJudged({ home, info }))) return { allow: true, reason: 'judged' };

  const config = await loadProjectConfig(info.root);
  /** @type {{ ok: true, mergeBase: string } | { ok: false, why: string }} */
  let base;
  try {
    base = { ok: true, mergeBase: (await resolveBase({ cwd: info.root, configBase: config.baseBranch })).mergeBase };
  } catch (err) {
    base = { ok: false, why: err instanceof Error ? err.message : String(err) };
  }
  if (cmd.kind === 'pr' && base.ok && info.head) {
    const changed = (await git(['diff', '--name-only', '-z', '--no-renames', base.mergeBase, info.head, '--'], { cwd: info.root })).split('\0').filter(Boolean);
    if (changed.every(sendsMarkdownOnly)) return { allow: true, reason: 'markdown_only' };
  }
  return { allow: false, reason: 'unjudged', message: guardMessage({ kind: cmd.kind, base }) };
}

/**
 * Whether a shell command the agent is about to run may go ahead. Fails open: any error allows
 * the command and carries the error for the hook to report.
 * @param {{ cwd: string, home: string, command: string }} options
 * @returns {Promise<GuardDecision>}
 */
export async function evaluatePush(options) {
  try {
    return await decide(options);
  } catch (err) {
    return { allow: true, reason: 'error', error: err instanceof Error ? err.message : String(err) };
  }
}
