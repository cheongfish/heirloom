# Data locations

Heirloom keeps data in two places. The repository holds only the decision records a team shares. Task state, probe runs, judgments and keys stay on your computer.

## In the project: `<repository>/.heirloom/`

Everything here is committed. Task state and judgments are never stored here, so no `.gitignore` entry is needed.

| Path | Content |
| --- | --- |
| `decisions/d-<id>.md` | A decision record (`"schemaVersion": 2`): JSON front matter (`choice`, `question`, `scope`, `anchors`, `source`, `replaces`, the task and the judgment), then the decision and the choice that was open, or the quoted discussion |
| `config.json` | Optional. [Project settings](configuration.md#project-settings) |

- **Sources.** A record from a kept proposal names the judgment and the proposal (records before 0.6 name a `fork` question); one from a discussion keeps the comment URL, the exact quote and the comment's author, so that text is committed with the record.
- **Replaced and retired records** are removed from the target branch in the PR that replaces or retires them; git history keeps them.
- **Do not edit records by hand.** To change one, a later handoff proposes a decision that replaces it, or proposes retiring it. Wording changed during PR review counts as it was merged.

### Records from before 0.4

`decisions/d-<id>.md` files with `"schemaVersion": 1` and everything under `axioms/` are records of the old format. Heirloom no longer writes them and does not use them as rules: recall names them under `legacy`, and the session start does not list their paths. They are not deleted. To carry a decision forward, have the next handoff on those paths propose it as a decision and keep it in the repository; afterwards the old file can be removed in an ordinary commit.

## On your computer: `~/.heirloom/`

The environment variable `HEIRLOOM_HOME` changes this location. Directories are created with mode 0700, files with 0600.

| Path | Content |
| --- | --- |
| `config.json` | Optional. [User settings](configuration.md#user-settings) |
| `index.json` | Worktree registry and the task key → task ID mapping |
| `ids/<hash>/heirloom-repo-id`, `heirloom-worktree-id` | Repository and worktree IDs, only when the repository's `.git` cannot be written (for example in Codex's default sandbox). Normally these IDs live in `.git`. |
| `tasks/<taskId>/input.json` | Input frozen at handoff (source state, materials) |
| `tasks/<taskId>/conversation.json` | The messages the user typed in the session, frozen at handoff for quoting. Messages of later rounds of the task are added; earlier ones stay. |
| `tasks/<taskId>/draft.json` | The agent's draft (schema 3: summary, before and after, code and responsibility flow, explanation steps, decision proposals, discussions) |
| `tasks/<taskId>/check.json` | Draft check result |
| `tasks/<taskId>/handoff.md` | Readable handoff file |
| `tasks/<taskId>/explain.json` | What Heirloom computed for the current draft: the code at every location with the diff marked, which flow nodes and modules changed, the unexplained changes (the first 200 lines of each, with the count of lines left out), a fingerprint per step, and for 줄 짚기 the changed hunks at head and the changed lines each step location covers |
| `tasks/<taskId>/path-checks.json` | The lines you picked in 줄 짚기 this round, per step: `{ file, line, hit }`, `line: null` for 모르겠음. Written once per step; a new draft starts a new round. The judgment signs them. |
| `tasks/<taskId>/approvals/ap-<id>.json` | Signed judgments, with the input, draft, explanation and probe run each was made on (`.input.json`, `.draft.json`, `.explain.json`, `.probes.json`). Approvals from before 0.4 and prediction judgments from before 0.6 may also be here; they are no longer applied. |
| `tasks/<taskId>/events.jsonl` | Task event log |
| `tasks/<taskId>/probes/` | The last probe run: the probes file it ran (`spec.json`), outputs and hashes on base and head (`result.json`, with the allowance it ran under in `permit`), the head test results alone for `recall-context` (`head-tests.json`, written after `result.json`), the test command's output (`tests-base.log`, `tests-head.log`) |
| `tasks/<taskId>/probe-permit-request.json` | The probe commands last shown for your allowance, each marked as allowed before or new |
| `tasks/<taskId>/probe-permits/` | Your signed answers to probe permit requests (allowed or denied, with the reason) |
| `sessions/<hash>.json` | Per worktree: the transcript path, first and last hook time of recent sessions (kept for 7 days) |
| `keys/current.json` | Fingerprint of the current signing key and where its private key is kept |
| `keys/private.key` | The private key, only when no keychain can be used (mode 0600) |
| `keys/public/<fingerprint>.pub` | Every public key used so far |
| `server/server.json`, `server/server.log` | Dashboard server information and log (including the judgment audit lines) |

## Usage numbers

`node <plugin folder>/skills/using-heirloom/scripts/report-stats.mjs` reads `tasks/*/events.jsonl` and the schema 3 judgments in `tasks/*/approvals/` and prints one JSON object. It writes nothing and sends nothing. Judgment files are counted, not verified. Prediction judgments from before 0.6 are left out.

| Field | Meaning |
| --- | --- |
| `funnel` | Tasks that reached each step: `prepared`, `probesAllowed`, `awaitingJudgment`, `judged`, `prCreated` |
| `states` | Current state of each task (`unreadable` when the log has an impossible transition) |
| `judgments` | Judgment rounds: `accepted`, `asked` (questions sent back) and `returned` (reverted) |
| `steps.byVerdict` | Explanation steps judged in each round, by verdict (`understood`, `question`, `revert`). A verdict kept from an earlier round is counted once, in `carried` |
| `unexplained.byVerdict`, `unexplained.perJudgment` | Unexplained changes by verdict (`checked`, `ask`), and how many a judgment had on average |
| `rates.question`, `rates.revert` | Share of judged steps with a question, and reverted. A high question rate means the explanations are hard to follow |
| `rates.askUnexplained` | Share of unexplained changes the person asked about |
| `minutes.handoffToPr` | First `prepared` to the PR, per task with a PR |
| `minutes.judging` | Each wait for judgment to the judgment. Includes time the screen sat unopened |

Deleting finished task folders also removes them from these numbers.

## What you may delete

| Target | Safe to delete? |
| --- | --- |
| `server/` | Yes, while the server is stopped. It is recreated. |
| `sessions/` | Yes. A handoff right after has no conversation to quote until the next session start or stop. |
| `tasks/<taskId>/` of finished tasks (PR created, merged, discarded, expired) | Yes. The record files in the repository are not affected. Recall then has fewer probe runs to tell a test anchor's last result. |
| `tasks/<taskId>/` of open tasks | No: the handoff, its explanation and its judgment are lost. |
| `tasks/<taskId>/draft.initial.json` | Yes. Left by versions before 0.4, no longer used. |
| `keys/public/` | No: past judgments can no longer be verified. |
| `ids/` | No: the repository gets new IDs and loses the link to its open tasks. |
| `keys/private.key` or the keychain entry | A new key is created at the next judgment, as it is when the private key no longer matches `keys/current.json`. Verifying past judgments needs only the public keys. |
