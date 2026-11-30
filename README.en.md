# Heirloom

[한국어](README.md)

A plugin that checks, before you merge a change an AI agent made, that you really know what it does. You guess the result first, then compare it with what actually runs before and after the change.

## An example

An agent changed the "free shipping on orders of 50,000 won or more" rule. Review passed and every test is green. But **what is the shipping fee for an order of exactly 50,000 won?**

1. The Heirloom dashboard asks this question with four choices (0, 2,500, 3,000 or 5,000 won).
2. The result opens only after you pick one and save it. A saved answer cannot be changed.
3. The result is not the agent's account. It is the output Heirloom recorded by running the code before (base) and after (head) the change, for example `base 3,000 → head 0`.
4. If you guessed right you judge it `as expected`. If you guessed wrong but the new behavior is right, `my misunderstanding`. If it is not what you wanted, `revert`. Reverted work does not go to a PR; it goes back to the agent with your reason.
5. If you choose to keep "50,000 included" as a rule, it stays in the repository as a decision record. In later work the agent reads it before changing that code, and asks you whether to keep it when the test that locks it disappears or fails.

## Scope

Cost per handoff, from the author's own 3 handoffs: a median of 4 minutes from handoff to PR, 2 of them on the judging screen. The sample is small; take it as a hint.

### Good fit

- When you gave an agent logic with clear inputs and outputs: prices, discounts and fees, boundary values and validation rules, data conversion and migrations, compatibility changes.
- When you are responsible for the merge but have no time to read every line.
- When the reason behind a choice should reach later work and your team.

### Not a good fit

- UI and styling, refactors that keep behavior, infrastructure and deploy settings, performance work. Their difference before and after does not show in a command's output.
- Behavior that changes from run to run: async timing, external services.
- A typo or one-line fix that is quicker to read.

## What installing it changes

**Agent sessions**
- At every session start a hook adds the Heirloom convention (about 3.5 KB) and the list of this repository's decision records to the session.
- At session end a hook checks whether changes linked to a spec were left without a handoff and tells the agent once.

**Your computer**
- Task state, probe (a command that shows what the change does) output, predictions and judgments stay in `~/.heirloom/` only. Nothing is sent anywhere.
- Hooks note the path of the session transcript, and a handoff copies the messages you typed into `~/.heirloom/tasks/` to quote as sources for questions.
- The judgment signing key is kept in the keychain (macOS Keychain, Linux `secret-tool`), or without one in a mode 0600 file under `~/.heirloom/keys/`.
- When there is a handoff, the dashboard server starts on `127.0.0.1:17380`; it stops by itself after 30 minutes without use.
- Only probe and test commands you allowed in the dashboard run, with your user's permissions, on base and head checked out in a temporary folder.
- One ID file for the repository and one for the worktree are created inside the repository's `.git`.

**The repository**
- A decision record is committed to `.heirloom/decisions/` only when you choose "keep in the repository" in a judgment. Otherwise no file is added to the repository.
- When you accept everything, you choose whether this work's spec is deleted after merge (the default), moved to `docs/specs/archive/`, or kept. The PR carries out that choice.

**The PR**
- When the agent opens the PR (MR on GitLab), it adds the "사람이 확인한 동작" (behavior a human confirmed) paragraph built only from the signed judgment. Wrong predictions stay in it.
- A `heirloom/understood` commit status is posted on the judged commit. Commits pushed after the judgment lack it, which shows on the PR page. Whether to require it for merging is up to each repository.

## How it works

### Handoff and probes
- The agent hands off when spec-based work is finished. Work asked for in the chat without a spec is handed off only when you ask.
- The agent writes probes (commands) that show what the change does. Once you allow them in the dashboard, Heirloom runs them itself on base and head and records the output. It also runs the existing tests on both and collects the tests whose result changed.
- From the recorded output the agent writes 3 to 5 questions and a description of the behavior change. A machine check confirms that numbers and quoted values in the description appear in the actual output, and that quotes from the spec and the conversation match their source. Claims no run confirmed are marked "no run evidence".

### Predict and judge
- The server does not send the actual output before your prediction is saved.
- You judge each question as `as expected`, `my misunderstanding`, `answered`, `revert` or `split`. Judgments are signed with a per-user key.
- If you revert the same question a second time, the dashboard suggests agreeing on the design again rather than another round of fixes.
- If the code changes after the judgment, the same probes run again and only questions whose output changed are asked again.

### Decision records and recall
- Only `fork` answers you chose to keep in the repository, and decisions you confirmed as settled in a PR or issue discussion, become records. Each carries the code and tests (anchors) that implement or lock the decision.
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
- Still, a program running as the same OS user that sets out to bypass them can. So the goal is detection and audit, not prevention.

## Usage stats and feedback

Ask your agent to "show Heirloom usage numbers". It reads only the tasks on your computer and shows how many handoffs reached each step, how you judged, how often your prediction was wrong, and how long it took. Nothing is sent anywhere.

Sharing those numbers and where you got stuck through the [feedback form](https://github.com/cheongfish/heirloom/issues/new?template=feedback.yml) helps a lot.

## License

Heirloom is distributed under the [Apache License 2.0](LICENSE).

The dashboard includes a pinned version of the [SEED Design](https://github.com/daangn/seed-design) CSS (Apache-2.0); its `LICENSE` and `NOTICE` are in `skills/using-heirloom/dashboard/vendor/seed-design/`.
