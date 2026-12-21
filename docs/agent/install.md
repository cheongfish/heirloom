# Install

Install from the `release` branch. It contains `plugin.json`, the host manifests, `LICENSE`, `.gitattributes`, `hooks/`, `hooks.json`, `rules/`, `skills/`, and `examples/`. The `.cursor-plugin/` directory also contains Cursor's rule.

## Procedure

When the user asked you to install Heirloom, that request is the consent to run the install commands of their host. Trust prompts, hook trust and permission settings stay with the user. If the user only asked about Heirloom, ask before installing.

1. Find the host you are running in: Claude Code, Codex, Antigravity or Cursor CLI. Install for that one only. If you cannot tell, ask the user.
2. Run `node --version` (20 or later) and `git --version`. If one is missing or too old, stop and tell the user; do not install Node or git yourself. `gh` or `glab` is needed only to open PRs or merge requests: if it is missing, say so and go on.
3. Look for `<plugin folder>/.claude-plugin/plugin.json` ([Install locations](#install-locations)). If Heirloom is already there, tell the user the version, and whether it is disabled, and offer the host's update command instead of installing again. Otherwise go on.
4. Run the host's commands from its section below. For Cursor CLI run only the `git clone`: `agent --plugin-dir` starts the user's session. If one fails, show its output and look in [troubleshooting.md](troubleshooting.md); do not edit the host's config to get around it.
5. Read `version` in the installed `plugin.json` to confirm the install. In Claude Code, `claude plugin list` also shows whether it is enabled. Do not open the dashboard as a check: it starts a server and a browser window, and there is nothing to judge yet.
6. Tell the user what was installed and what is left for them:
   - all hosts: start a new session in a git repository, then ask "Do you see the Heirloom convention?" ([Check the installation](#check-the-installation)). The session that ran the install does not have the convention.
   - Codex: trust the Heirloom hooks in `/hooks`.
   - Cursor CLI: start every session with `--plugin-dir`, and answer the workspace trust prompt.

## Agent Plugins 1.0

Clone the `release` branch and point your client's plugin loader at the checkout root, where `plugin.json` lives. Follow the installation instructions for your [Agent Plugins client](https://agent-plugins.org/compatible-clients).

The standard discovers the bundled skills. Running them requires Node.js 20 or later and access to the local Git repository. Session-start instructions, stop reminders, the push guard, and conversation capture depend on [host integration](hosts.md#support-level).

## Claude Code

```sh
claude plugin marketplace add cheongfish/heirloom#release
claude plugin install heirloom@heirloom
```

- These run in a shell, so an agent can run them. The user can type the same in a session as `/plugin marketplace add …` and `/plugin install …`.
- Update: `claude plugin marketplace update heirloom`, then `claude plugin update heirloom@heirloom`.
- Remove: `claude plugin uninstall heirloom@heirloom`, then `claude plugin marketplace remove heirloom`.
- One session without installing (a clone of the repository): `claude --plugin-dir <clone>`.

## Codex

```sh
codex plugin marketplace add cheongfish/heirloom@release
codex plugin add heirloom@heirloom
```

- Then the user opens `/hooks` in a Codex session and trusts the three Heirloom hooks (SessionStart, Stop and PreToolUse). Until then only a manual handoff works, and the push guard does not stop an unjudged push.
- Update: `codex plugin marketplace upgrade heirloom`. An update that adds or changes a hook can need the hooks trusted again: if the injection, the reminder or the push guard stops after an update, have the user check `/hooks` again.
- Remove: `codex plugin remove heirloom@heirloom`, then `codex plugin marketplace remove heirloom`.

## Antigravity

```sh
git clone -b release https://github.com/cheongfish/heirloom ~/tools/heirloom
agy plugin install ~/tools/heirloom
```

- Check: `agy plugin list --json` lists `heirloom` with 4 skills, 1 rule and 1 hook.
- Update: `git -C ~/tools/heirloom pull`, then `agy plugin install ~/tools/heirloom` again.
- Remove: `agy plugin uninstall heirloom`.
- Do not also run `agy plugin import claude` for Heirloom: its converted hooks would run next to Heirloom's own.

## Cursor CLI

Only the Cursor CLI (`agent`) is supported, and only in part ([hosts.md](hosts.md#support-level)).

```sh
git clone -b release https://github.com/cheongfish/heirloom ~/tools/heirloom
agent --plugin-dir ~/tools/heirloom
```

- `--plugin-dir` loads the plugin for that session only; pass it every time (a shell alias helps). Other install methods (the plugin marketplace, `~/.cursor/plugins/local/`) and the Cursor IDE were not checked.
- A new folder asks for workspace trust once; the user answers it.
- Check: in a new session, ask "Do you see the Heirloom convention?". The answer should quote the convention.
- Update: `git -C ~/tools/heirloom pull`.
- Remove: stop passing `--plugin-dir`, then delete the clone.

## Install locations

| Host | Plugin folder |
| --- | --- |
| Claude Code | `~/.claude/plugins/cache/heirloom/heirloom/<version>/` |
| Codex | `~/.codex/plugins/cache/heirloom/heirloom/<version>/` |
| Antigravity | `~/.gemini/config/plugins/heirloom/` |
| Cursor CLI | The clone given to `--plugin-dir` (for example `~/tools/heirloom/`) |

The installed version is `version` in `<plugin folder>/.claude-plugin/plugin.json`.

## Check the installation

1. `node --version` prints 20 or later.
2. The user starts a new session in a git repository and asks "Do you see the Heirloom convention?". The answer should quote the `<heirloom-convention>` block (it says to run `prepare-handoff` before reporting a spec-based task as finished).
3. To see what the hooks received and printed, start the host with `HEIRLOOM_HOOK_LOG=1` set; each hook appends a line to `~/.heirloom/hook-log.jsonl`.
4. Dashboard: ask the agent in a session to "open the Heirloom dashboard", or run `node <plugin folder>/skills/using-heirloom/scripts/open-dashboard.mjs`. It prints one JSON object with the URL (default `http://127.0.0.1:17380/`).

## Remove local data

Removing the plugin keeps `~/.heirloom/` (judgments, keys, task state) and the repository's `.heirloom/` records. Delete `~/.heirloom/` only if the user wants to; see [data.md](data.md#what-you-may-delete) first.
