# Heirloom

[한국어](README.md)

A plugin that checks, before you merge a change an AI agent made, that you understand the code path it changed. The agent shows the before and after and the code flow as diagrams and step-by-step explanations, and you judge each step.

## An example

An agent changed the "free shipping on orders of 50,000 won or more" rule. Review passed and every test is green. But you do not yet know exactly where and how it changed the code.

1. The Heirloom dashboard shows the before and after for orders of 49,999, 50,000 and 50,001 won in a table: only an order of exactly 50,000 won changes, from a 3,000 won fee to free shipping.
2. The code flow tab marks which of `place order → shipping fee → free-shipping check → checkout total` changed; select one to see the actual diff. The agent does not copy this code; Heirloom cuts it straight from the repository.
3. You read the explanation one step at a time and mark each `understood`, `question` or `revert`. A question goes back to the agent, which rewrites the explanation and hands it in again; steps you already understood are not asked again.
4. Changed lines no step explains (say, a quietly deleted log line) are listed as "unexplained changes" for you to check one by one.
5. If you keep "exactly 50,000 also ships free" as a rule, it stays in the repository as a decision record. In later work the agent reads it before changing that code, and asks you whether to keep it when the test that locks it disappears or fails.

![Heirloom demo. Reading the before-and-after table and code flow of a shipping-fee change, marking three explanation steps understood, checking one unexplained deleted log line, keeping a decision record and signing.](docs/assets/heirloom-demo.gif)

## Scope

Cost per handoff, from the author's own 3 handoffs: a median of 4 minutes from handoff to PR, 2 of them on the judging screen. The sample is small, so please treat it only as a reference.

### Good fit

- When you gave an agent logic whose rules or flow change: prices and discounts, boundary values and validation rules, permissions, state transitions, data conversion and migrations.
- When you are responsible for the merge but have no time to read every line.
- When the reason behind a choice should reach later work and your team.

### Not a good fit

- UI and styling, infrastructure and deploy settings: you need to see the screen or the environment, not a code path.
- Large changes across dozens of files: hard to follow in one sitting; hand them off in parts.
- A typo or one-line fix that is quicker to read.

## What installing it changes

**Agent sessions**
- At every session start a hook adds the Heirloom convention (about 3.5 KB) and the list of this repository's decision records to the session.
- At session end a hook checks whether changes linked to a spec were left without a handoff and tells the agent once.

**Your computer**
- Task state, explanation drafts, probe (a command that shows what the change does) output and judgments stay in `~/.heirloom/` only. Nothing is sent anywhere.
- Hooks note the path of the session transcript, and a handoff copies the messages you typed into `~/.heirloom/tasks/` to quote as sources for the explanation.
- The judgment signing key is kept in the keychain (macOS Keychain, Linux `secret-tool`), or without one in a mode 0600 file under `~/.heirloom/keys/`.
- When there is a handoff, the dashboard server starts on `127.0.0.1:17380`; it stops by itself after 30 minutes without use.
- Probes run only when the agent uses them, and then only the probe and test commands you allowed in the dashboard, with your user's permissions, on base and head checked out in a temporary folder.
- One ID file for the repository and one for the worktree are created inside the repository's `.git`.

**The repository**
- A decision record is committed to `.heirloom/decisions/` only when you choose "keep in the repository" in a judgment. Otherwise no file is added to the repository.
- When you understand everything, you choose whether this work's spec is deleted after merge (the default), moved to `docs/specs/archive/`, or kept. The PR carries out that choice.

**The PR**
- When the agent opens the PR (MR on GitLab), it adds the "사람이 이해한 변경" (change a human understood) paragraph built only from the signed judgment: the steps you understood with their locations, and the unexplained changes you checked.
- A `heirloom/understood` commit status is posted on the judged commit. Commits pushed after the judgment lack it, which shows on the PR page. Whether to require it for merging is up to each repository.

## How it works

### Handoff and explanation
- The agent hands off when spec-based work is finished. Work asked for in the chat without a spec is handed off only when you ask.
- The agent writes a one-line summary, a before-and-after view (number line, roles × actions table, state diagram, cases, table and more), the code flow, the responsibility flow, and explanation steps. Each step points at real files and lines.
- Heirloom checks that every file, line and name it points at exists, and cuts the code it shows from the repository and the diff. Changed lines no step covers are collected as "unexplained changes".
- You do not have to use probes. When the agent writes them and you allow them in the dashboard, Heirloom runs them itself on base and head, and they back a step as "실행 확인" (run evidence). A machine check confirms that numbers and quoted values appear in the actual output.

### Judging
- For each explanation step, pick `understood`, `question` or `revert`, and for a question or a revert always write what you want to ask or why. Each unexplained change is `checked` or `ask`.
- The save button says what happens: sign and save, send questions, or save as revert. Judgments are signed with a per-user key.
- Questions send the explanation back: the agent rewrites it for the same code and steps you understood are not asked again. Reverted work does not go to a PR; it goes back to the agent with your reason.
- If you revert the same step a second time, the dashboard suggests agreeing on the design again rather than another round of fixes.
- If the code changes after the judgment, only steps whose words or code changed are asked again.

### Decision records and recall
- Only decisions the agent proposed and you chose to keep in the repository, and decisions you confirmed as settled in a PR or issue discussion, become records. Each carries the code and tests (anchors) that implement or lock the decision.
- Later sessions get only the list of paths with decisions, and recall a record's full text before changing those paths. If an anchor is gone or its test fails, the record is marked `possibly-stale` and the agent asks you.

## Using it with other tools

Heirloom was built to take the handoff after an SDLC tool such as [Superpowers](https://github.com/obra/superpowers) has finished spec, plan, implementation and final review. It also works if you only work in the chat.

### Optional feature: tests per phase

Origin: Superpowers plans run the whole test suite for every task and take long ([obra/superpowers#2437](https://github.com/obra/superpowers/issues/2437)).

- The implementation plan's tasks are grouped into phases by nature (same module and contract) and order.
- Each task runs only its own tests; the whole suite runs at the end of each phase.
- The whole suite also runs before the final review and the handoff.

Turn it on by putting this in `<repository>/.heirloom/config.json`. The default is `off`.

```json
{
  "schemaVersion": 1,
  "testCadence": {
    "mode": "phase"
  }
}
```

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

## Approval and security limits

- A handoff from the agent is not an approval. Only a human judges, and only in the dashboard.
- Signatures, the fixed port and the `Host` and `Origin` checks exist to stop the agent from calling the dashboard itself and approving its own work.
- Still, a program running as the same OS user that sets out to bypass them can. So it aims at detection and audit more than blocking.

## Usage stats and feedback

Ask your agent to "show Heirloom usage numbers". It reads only the tasks on your computer and shows how many handoffs reached each step, how you judged, how often you had questions, and how long it took. Nothing is sent anywhere.

Sharing those numbers and where you got stuck through the [feedback form](https://github.com/cheongfish/heirloom/issues/new?template=feedback.yml) helps a lot.

## License

Heirloom is distributed under the [Apache License 2.0](LICENSE).

The dashboard includes a pinned version of the [SEED Design](https://github.com/daangn/seed-design) CSS (Apache-2.0); its `LICENSE` and `NOTICE` are in `skills/using-heirloom/dashboard/vendor/seed-design/`.
