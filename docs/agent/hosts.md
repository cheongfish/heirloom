# Hosts

Heirloom runs in Claude Code, Codex, Antigravity and, in part, Cursor CLI. The handoff, the probe runs, the dashboard, the judgment and the records work the same in all of them. What differs is how each host loads the plugin, injects the convention at session start, reminds the agent at stop and stops the agent from pushing unjudged code.

## Support level

The levels say which parts of the connection work: **A** the convention is injected (at start and after compaction), the agent is reminded at stop and the push guard runs; **B** the injection and the push guard work, but there is no reminder at stop; **C** only a manual handoff works.

The push guard is a hook that runs before each shell command. It stops a `git push`, `gh pr create`, `glab mr create` or a `gh api`/`glab api` POST that creates a pull request or merge request, unless the person judged the code it sends (the task is applied and HEAD holds the judged code) or it sends Markdown alone. It checks every such command in a chain, and for a push the commits it sends: HEAD, the refspec sources, or every branch and tag for `--all`, `--mirror`, `--tags` and `:`. In a repository with no remote-tracking branches it cannot tell what the remote already has, so a push there needs the judgment even for Markdown. It checks the repository the command runs in: the folder the host gives for that shell call, moved by any `cd` or `pushd` earlier in the same command (a `cd` inside `( … )` or `$( … )` stays inside it), by `git -C` and by `--work-tree` or `--git-dir`. A `cd` whose target only the shell knows (no argument, `-`, `~`, a variable) leaves the guard on the host's folder. It reads the command text, so it catches a forgotten handoff, not a deliberate workaround. A push the person runs is not stopped; the merge gate covers that ([workflow](workflow.md)).

| Host | Level | Checked with | Conditions and limits |
| --- | --- | --- | --- |
| Claude Code | A | Claude Code 2.1 | — |
| Codex | A (provisional) | Codex CLI 0.167.0; push guard from the 0.172 hook contract | The hooks run only after you trust them in `/hooks`, again after an update that changes them. In Codex's default sandbox the dashboard may not start from the agent's command; open it yourself (below). |
| Cursor CLI | B (provisional) | Cursor CLI (`agent`) 2026.11.11 | Cursor CLI runs no stop hook, so there is no reminder at stop: spec-based work the agent forgets to hand off is caught only when it pushes. The push guard runs on `beforeShellExecution` from Cursor's documented hook format; it was not checked against a live CLI. The convention comes from the session-start context and an always-applied rule (`.cursor-plugin/rules/heirloom.mdc`); a resumed session (`--resume`) gets only the rule. A context curation never runs with Cursor. The Cursor IDE was not checked. |
| Antigravity | A (provisional) | Antigravity CLI (`agy`) 1.5.7; push guard from the 1.5.20 hook contract | Antigravity has no compaction hook. After compaction the convention stays through an always-on rule (`rules/heirloom.md`) and the compaction summary, not through a new injection. |

"Provisional": the levels come from a short set of headless runs (normal completion, progress report, question, interruption, resume). Error-exit and long runs with another SDLC tool were not repeated enough to give miss or false-call rates. Please report what you see with the [feedback form](https://github.com/cheongfish/heirloom/issues/new?template=feedback.yml).

Install, update and removal per host: [Install](install.md).

## Using the skills

Agents call the skills on their own. To call one yourself:

| Host | Example |
| --- | --- |
| Claude Code | `/prepare-handoff` |
| Codex | `$prepare-handoff` |
| Antigravity | `/prepare-handoff` |
| Cursor CLI | Ask in plain words, for example "hand this off with Heirloom" |

## Differences

| Topic | Claude Code | Codex | Antigravity | Cursor CLI |
| --- | --- | --- | --- | --- |
| Hooks file | `hooks/hooks.json` | `hooks/hooks.json` (shared with Claude Code) | `hooks.json` at the plugin root | `hooks/hooks-cursor.json`, named by `.cursor-plugin/plugin.json`; `sessionStart` and `beforeShellExecution` |
| Push guard (event, matcher) | `PreToolUse`, matcher `Bash` | `PreToolUse`, matcher `Bash` (shell calls arrive as `Bash`) | `PreToolUse`, matcher `run_command` (grouped form) | `beforeShellExecution` (unverified) |
| After compaction | The convention is injected again | The convention is injected again | Always-on rule and compaction summary | Always-applied rule |
| A spec the session read counts as linked (stop reminder) | Read tool calls | Shell commands that name the spec file | `read_file` calls and shell commands | — (no stop reminder) |
| Messages the user typed (conversation source of a handoff) | `user` lines from a person (`origin.kind` `human`, or no origin); not tool results, meta lines or `!` shell lines; of a slash command, only the text typed after it (`<command-args>`) | `UserMessage` items of `item_completed` events; not the environment context or hook prompts | Text inside `<USER_REQUEST>` of `USER_INPUT` steps from `USER_EXPLICIT`; not slash commands | Text inside `<user_query>` of `user` lines. The session is the one the agent's shell names (`CURSOR_CONVERSATION_ID`, `AGENT_TRANSCRIPTS`), so sessions running side by side do not mix |
| Folder the hooks work in | `cwd` | `cwd` | `cwd`, or the first git repository among `workspacePaths` when `cwd` is not one (a folder added with `--add-dir` can come first) | The first of `workspace_roots` (hooks run in the plugin folder and get no `cwd`) |
| Folder the push guard starts from | `cwd`, which follows the shell's folder between calls | `cwd`, the session's folder. The hook input has no per-call folder, so a shell call's `workdir` is not seen | The call's `toolCall.args.Cwd`, else the hooks' folder | The shell's `cwd` |
| Stop after an interruption | No stop hook | No stop hook (checked on an early interruption) | Runs, but Heirloom reminds only after a normal end of the turn | No stop hook |
| Repository IDs | In `.git` | In `~/.heirloom/ids/` when the sandbox keeps `.git` read-only | In `.git` | In `.git` |

### Opening the dashboard from Codex

Codex's default sandbox blocks network access, so the agent's handoff cannot start or reach the dashboard. The handoff is still saved and the agent reports the dashboard error. Open the dashboard from a terminal outside Codex:

```sh
node ~/.codex/plugins/cache/heirloom/heirloom/<version>/skills/using-heirloom/scripts/open-dashboard.mjs
```
