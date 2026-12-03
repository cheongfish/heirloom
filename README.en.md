# Heirloom

[한국어](README.md)

A plugin that checks, before you merge a change an AI agent made, that you understand the code path it changed. The agent shows the before and after and the code flow as diagrams and step-by-step explanations, and you judge each step.

## An example

An agent changed the "free shipping on orders of 50,000 won or more" rule. Review passed and every test is green, but you do not yet know exactly where and how it changed the code.

1. The `수정 전·후` (before and after) tab of the Heirloom dashboard shows the shipping fee for orders of 49,999, 50,000 and 50,001 won, one side at a time: `수정 전` (before) or `수정 후` (after). On `수정 후` the one cell that changed is highlighted: only an order of exactly 50,000 won goes from a 3,000 won fee to free shipping.
2. Select a row and the code of the function behind it, one of `place order → shipping fee → free-shipping check → checkout total`, shows next to it: the code before the change on `수정 전`, the changed code on `수정 후`, with the changed characters highlighted. Heirloom cuts this code straight from the repository, so the agent cannot get it wrong by copying.
3. The `이해 점검` (understanding check) tab walks through each feature before and after the change. You read them one at a time and mark each `understood`, `question` or `revert`. A question goes back to the agent, which rewrites the explanation and hands it in again; steps you already understood are not asked again.
4. Changed lines no step explains (say, a quietly deleted log line) are listed as "unexplained changes" after the steps, for you to check one by one.
5. If you keep "exactly 50,000 also ships free" as a rule, it stays in the repository as a decision record. In later work the agent reads it before changing that code, and asks you whether to keep it when the test that locks it disappears or fails.

![Heirloom demo. In the terminal, reading a "free shipping from 50,000 won" spec and asking pstack in Claude Code to implement it. After the agent changes the tests and code and hands off with prepare-handoff, the dashboard shows the shipping fee before and after and the code behind it; both understanding steps are marked understood, signed, and the dashboard is closed. Back in the terminal, the agent that was waiting for approval starts apply-approval.](docs/assets/heirloom-demo.gif)

## Scope

### Recommended for

Logic whose rules or flow change. Use it when you are responsible for the merge but have no time to read every line.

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

Heirloom was built to take the handoff after an SDLC tool such as [Superpowers](https://github.com/obra/superpowers) has finished implementation and review. It also works if you only work in the chat.

## Install

You need Node 20 or later and git. To open PRs you also need `gh` (GitHub) or `glab` (GitLab).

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

Checking the install, changing settings and troubleshooting are written for agents in [`docs/agent/`](docs/agent/README.md). You can hand it to your agent like this:

> Read https://github.com/cheongfish/heirloom/blob/main/docs/agent/README.md, then install Heirloom on this machine and check it.

## Storage

- Task state, explanations and judgments stay in `~/.heirloom/` on your computer only. Nothing is sent anywhere.
- Only the decision records you chose to "keep in the repository" are committed to the repository, in `.heirloom/decisions/`.
- The dashboard server starts on `127.0.0.1:17380` only when there is a handoff. Change the port with `dashboard.port` in `~/.heirloom/config.json` ([Configuration](docs/agent/configuration.md)).

## License

Heirloom is distributed under the [Apache License 2.0](LICENSE).

The dashboard includes a pinned version of the [SEED Design](https://github.com/daangn/seed-design) CSS (Apache-2.0); its `LICENSE` and `NOTICE` are in `skills/using-heirloom/dashboard/vendor/seed-design/`.
