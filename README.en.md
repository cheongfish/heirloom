# Heirloom

[한국어](README.md)

A plugin that checks, before you merge a change an AI agent made, that you understand the code path it changed. The agent shows the before and after and the code flow as diagrams and step-by-step explanations, and you judge each step.

## An example

`An agent changed the "free shipping on orders of 50,000 won or more" rule. Review passed and every test is green, but you do not yet know exactly where and how it changed the code.`


![](docs/assets/heirloom-demo.gif)

## Scope

### Recommended for

Logic whose rules or flow change.

- Prices and discounts
- Boundary values and validation rules
- Permissions, state transitions
- Data conversion

### Not recommended for

- UI and styling
- Infrastructure and deploy settings
- Large changes across dozens of files
- One-line fixes that are quicker to read

### Where it fits in your workflow

Heirloom was built to take the handoff after an SDLC tool such as [Superpowers](https://github.com/obra/superpowers) has finished implementation and review. Work asked for in the chat, without a spec, is handed off by the agent before it pushes or opens a PR.

```mermaid
flowchart LR
  subgraph SDLC["SDLC tool (e.g. Superpowers)"]
    A[spec] --> B[plan] --> C[implementation] --> R[final review]
  end
  F[work asked for in the chat] -->|handoff before push/PR| H
  R -->|handoff| H[dashboard<br/>before/after and code-path explanation]
  H --> J{judge each step<br/>human}
  J -->|question| Q[agent revises the explanation]
  Q -->|hand off again| H
  J -->|revert| X[agent fixes the code]
  X -->|hand off again| H
  J -->|all understood| P[signed PR<br/>+ decision records]
  P -->|after merge| D[later work reads decision records first]
  D --> SDLC
```

## Install

Paste this prompt into the agent you use (Claude Code, Codex, Antigravity CLI or Cursor CLI).

```text
Read https://raw.githubusercontent.com/cheongfish/heirloom/main/docs/agent/install.md, then install Heirloom in this agent and check it.
At the end, tell me what I have to do myself.
```

You need Node 20 or later and git. To open PRs you also need `gh` (GitHub) or `glab` (GitLab).

<details>
<summary>Install by hand</summary>

```text
# Claude Code
/plugin marketplace add cheongfish/heirloom#release
/plugin install heirloom@heirloom
```

```sh
# Codex (then trust the Heirloom hooks in /hooks in a Codex session)
codex plugin marketplace add cheongfish/heirloom@release
codex plugin add heirloom@heirloom
```

```sh
# Antigravity CLI
git clone -b release https://github.com/cheongfish/heirloom ~/tools/heirloom
agy plugin install ~/tools/heirloom
```

```sh
# Cursor CLI (CLI only, no handoff reminder at session end; name the plugin folder for each session)
git clone -b release https://github.com/cheongfish/heirloom ~/tools/heirloom
agent --plugin-dir ~/tools/heirloom
```

</details>

Changing settings and troubleshooting are written for agents in [`docs/agent/`](docs/agent/README.md).

## Storage

- Task state, explanations and judgments stay in `~/.heirloom/` on your computer only. Nothing is sent anywhere.
- Only the decision records you chose to "keep in the repository" are committed to the repository, in `.heirloom/decisions/`.
- The dashboard server starts on `127.0.0.1:17380` only when there is a handoff; change the port with `dashboard.port` in `~/.heirloom/config.json` ([settings](docs/agent/configuration.md)).

## License
[Apache License 2.0](LICENSE)

[SEED Design](https://github.com/daangn/seed-design)
