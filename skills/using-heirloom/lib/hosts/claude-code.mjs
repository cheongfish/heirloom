// Claude Code: hook input/output and transcript lines.

/** @typedef {import('./index.mjs').HookInput} HookInput */
/** @typedef {import('./index.mjs').TranscriptCall} TranscriptCall */

export const name = 'claude-code';

/**
 * @param {Record<string, unknown>} raw
 * @returns {HookInput}
 */
export function readHookInput(raw) {
  return {
    cwd: typeof raw.cwd === 'string' ? raw.cwd : undefined,
    workspaces: [],
    transcriptPath: typeof raw.transcript_path === 'string' ? raw.transcript_path : undefined,
    continuation: raw.stop_hook_active === true,
    // Claude Code runs Stop only when the agent finishes a turn, not after an interrupt.
    normalStop: true,
  };
}

/** Nothing to say: print nothing. */
export const emptyOutput = null;

/** @param {string} text */
export function sessionStartOutput(text) {
  return { hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } };
}

/** @param {string} message */
export function stopOutput(message) {
  return { decision: 'block', reason: message };
}

/**
 * PreToolUse input: the shell tool is `Bash` with `tool_input.command`. No folder per call: `cwd`
 * already follows the shell's folder between calls.
 * @param {Record<string, unknown>} raw
 * @returns {import('./index.mjs').ToolCommand}
 */
export function readToolCommand(raw) {
  const input = /** @type {{ command?: unknown } | undefined} */ (raw.tool_input);
  return { command: raw.tool_name === 'Bash' && typeof input?.command === 'string' ? input.command : null, cwd: null };
}

/** @param {string} message */
export function denyOutput(message) {
  return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: message } };
}

/**
 * A transcript line (`{ type: 'assistant', message: { content: [...] } }`): the files opened
 * with the Read tool. Other tools are not counted as reading.
 * @param {any} entry
 * @returns {TranscriptCall[]}
 */
export function transcriptCalls(entry) {
  const content = entry?.message?.content;
  if (entry?.type !== 'assistant' || !Array.isArray(content)) return [];
  /** @type {TranscriptCall[]} */
  const calls = [];
  for (const part of content) {
    if (part?.type === 'tool_use' && part.name === 'Read' && typeof part.input?.file_path === 'string') calls.push({ read: part.input.file_path });
  }
  return calls;
}

/**
 * Text the harness puts into user lines: `!` shell input and output, reminders, background task
 * notifications and interrupt markers. None of it is typed by a person as a message.
 */
const HARNESS_TEXT = /^(?:<(?:local-command-[a-z-]+|bash-[a-z-]+|system-reminder|task-notification)>|\[Request interrupted)/;

/** A slash command echo: `<command-message>`, `<command-name>`, then `<command-args>` with what was typed after the command. */
const COMMAND = /^<command-(?:name|message|args)>/;
const COMMAND_ARGS = /<command-args>([\s\S]*?)<\/command-args>/;

/**
 * The person's own text in one user line: the request after a slash command, or the whole text
 * unless the harness wrote it.
 * @param {string} text
 * @returns {string}
 */
function typedText(text) {
  const start = text.trimStart();
  if (COMMAND.test(start)) return start.match(COMMAND_ARGS)?.[1] ?? '';
  return HARNESS_TEXT.test(start) ? '' : text;
}

/**
 * A transcript line the person typed (`{ type: 'user', message: { content } }`): the text of
 * the message. Lines the harness writes as the user are skipped: `isMeta` (skill bodies),
 * `isCompactSummary`, subagent lines (`isSidechain`), lines with an `origin` (task
 * notifications), tool results and harness text. Of a slash command, only the request typed
 * after it counts.
 * @param {any} entry
 * @returns {string[]}
 */
export function transcriptUtterances(entry) {
  if (entry?.type !== 'user' || entry.isMeta || entry.isCompactSummary || entry.isSidechain) return [];
  // Newer versions mark typed messages `origin: { kind: 'human' }`; older ones have no origin.
  if (entry.origin !== undefined && entry.origin?.kind !== 'human') return [];
  const content = entry.message?.content;
  const parts = typeof content === 'string' ? [content] : Array.isArray(content) ? content.filter((p) => p?.type === 'text' && typeof p.text === 'string').map((p) => p.text) : [];
  return parts.map(typedText).filter((text) => text.trim());
}
