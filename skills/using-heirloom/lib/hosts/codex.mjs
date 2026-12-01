// Codex: hook input/output and transcript (rollout) lines.
//
// Codex hooks take the same input fields and the same output format as Claude Code
// (`hookSpecificOutput.additionalContext`, `decision: "block"`, `stop_hook_active`), so the
// plugin shares hooks/hooks.json with Claude Code. Its PreToolUse hook gets shell calls as
// `tool_name: "Bash"` and takes the same deny output (the reason must not be empty). Its
// `tool_input` documents only `command`, and `cwd` is the session's folder, so a `workdir` the
// shell call names is not seen. The transcript differs: Codex has no file reading tool. Files
// are read with shell commands, recorded as text, often inside the
// JavaScript `exec` tool (`tools.exec_command({cmd:"cat …",workdir:"…"})`).

import * as claude from './claude-code.mjs';

/** @typedef {import('./index.mjs').TranscriptCall} TranscriptCall */

export const name = 'codex';
export const readHookInput = claude.readHookInput;
export const sessionStartOutput = claude.sessionStartOutput;
export const stopOutput = claude.stopOutput;
export const emptyOutput = claude.emptyOutput;
export const readToolCommand = claude.readToolCommand;
export const denyOutput = claude.denyOutput;

/** Tools that run shell commands. Messages, subagent and wait tools are not reads. */
const SHELL_TOOLS = new Set(['exec', 'exec_command', 'shell', 'shell_command', 'container.exec']);

/**
 * A rollout line (`{ type: 'response_item', payload: {...} }`): the text of shell calls.
 * @param {any} entry
 * @returns {TranscriptCall[]}
 */
export function transcriptCalls(entry) {
  if (entry?.type !== 'response_item') return [];
  const item = entry.payload;
  if (item?.type === 'custom_tool_call' && SHELL_TOOLS.has(item.name) && typeof item.input === 'string') return [{ text: item.input }];
  if (item?.type === 'function_call' && SHELL_TOOLS.has(item.name) && typeof item.arguments === 'string') return [{ text: item.arguments }];
  if (item?.type === 'local_shell_call' && Array.isArray(item.action?.command)) {
    const command = item.action.command.filter((/** @type {unknown} */ part) => typeof part === 'string').join(' ');
    const workdir = typeof item.action.working_directory === 'string' ? ` workdir:${JSON.stringify(item.action.working_directory)}` : '';
    return [{ text: `${command}${workdir}` }];
  }
  return [];
}

/**
 * A rollout line that records what the person typed: the `UserMessage` item of an
 * `item_completed` event. The `response_item` user messages are not used: they also carry the
 * environment context and hook prompts the harness adds as the user (`provenance.type` is
 * `harness` there); the item event has those as separate item types.
 * @param {any} entry
 * @returns {string[]}
 */
export function transcriptUtterances(entry) {
  if (entry?.type !== 'event_msg' || entry.payload?.type !== 'item_completed') return [];
  const item = entry.payload.item;
  if (item?.type !== 'UserMessage' || !Array.isArray(item.content)) return [];
  return item.content.filter((/** @type {any} */ p) => p?.type === 'text' && typeof p.text === 'string' && p.text.trim()).map((/** @type {any} */ p) => p.text);
}
