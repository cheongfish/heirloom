---
name: prepare-handoff
description: "Use before reporting spec-based implementation and final review complete, before pushing or opening a pull request for work without a spec, or when the user requests a handoff."
---

# Prepare Handoff

Freeze finished work, explain the code path it changed in steps that point at real lines, and submit the explanation for the human to understand and judge in the dashboard. Heirloom cuts the code excerpts from the real diff and lists every changed line no step explains. Probe runs are optional evidence. Mechanical checks establish neither approval nor correctness.

Run scripts from inside the repository; output follows the `using-heirloom` JSON convention.

## 1. Freeze the inputs

```sh
node <this skill>/scripts/prepare.mjs --spec <spec path> [--review <review path>] [--reviewed-commit <sha>] \
  [--material design:<path>] [--material plan:<path>] [--sdlc-ref <id>] [--base <branch>]
```

Pass the actual spec, final review file (`--review`) if available, and reviewed commit. Never guess the branch, task id or review commit; unknowns stay unknown. Work without a spec omits `--spec`; add `--manual` when the user asked for the handoff. When the target branch cannot be resolved (the push guard says so too), ask the user and pass it as `--base`.

Read the result:

- `alreadyPrepared: true`, `state` `awaiting_approval` or later: report the existing handoff and stop without drafting.
- `alreadyPrepared: true`, `state` `returned`: nothing changed since the person reverted a step. Fix what `previousJudgment` lists first, then run this skill again.
- Non-null `previousJudgment`: the last judgment sent the work back (`outcome: "returned"`) or asked about the explanation (`outcome: "asked"`). Read `<this skill>/references/rework.md` and handle every entry before drafting.
- `ok: false`: report `error.message` and `error.hint`; stop. `E_INPUT` (exit 2) requires clarification, not guessing; `E_CONFLICT` (3) means concurrent processing; `E_TRANSIENT` (75) already retried, so do not rerun.
- Otherwise use `taskId`, `draftPath`, `source.files`, `materials`, `unknowns`, `relatedRecords`, and `reviewMatchesSource`.
- Non-null `recheck` (`kind: "explanation"`): the work was judged before and changed since. Read `<this skill>/references/rework.md` before drafting. With `openPr` also set, mark the open PR's paragraph first, as that file says.
- `relatedRecords`: decision records (`id`, `choice`, `scope`) whose `scope` covers a changed file. Read them with `recall-context`. If the change contradicts one, say so in the step that explains that code and in the report, and propose a replacing decision (see "Decision records").
- `conversation.path` freezes the user's typed messages. If `available: false`, continue with document sources and report `reason`: `no_session` (no recorded session), `ambiguous` (concurrent sessions), `unreadable`, or `empty`.

Only hooks record sessions. Never manufacture conversation input, write `~/.heirloom/` files other than the draft and the probes file, or call library modules directly. If conversation evidence is needed, the user starts a new session or ends the competing one; then rerun `prepare`.

## 2. Run probes (optional)

A probe is a command whose output shows what this change does. Heirloom runs every probe on the base (the frozen merge-base) and on the head (the handed-off state, uncommitted changes included), each in a temporary worktree, and records the outputs. A step or the before-and-after view can cite a probe as evidence ("실행 확인"). Probes are optional: a handoff without them is complete. Run them when an observed value makes a step easier to believe, for example a boundary value or a status code.

Write a probes file next to `draftPath`, outside the repository:

```json
{
  "probes": [
    { "id": "p1", "title": "5만 원 주문 배송비", "run": ["node", "-e", "import('./src/shipping.mjs').then((m) => console.log(m.calcShipping(50000)))"] }
  ],
  "tests": { "command": ["node", "--test", "--test-reporter=tap"], "parser": "node-tap" }
}
```

- `run` is an argument list without a shell, run from the repository root. Use `["sh", "-c", "..."]` only when a shell is needed. At most 10 probes; `timeoutSeconds` (default 30) per probe. Print the observed value plainly.
- `tests`: the project's test command with `parser` `node-tap` (`node --test --test-reporter=tap`), `pytest` (`pytest -v`), `jest-json` (`jest --json --testLocationInResults`) or `exit-code`. Needed when a decision proposal anchors a test (see "Decision records").
- `setup`: commands run once in each worktree before the probes, for example `[["npm", "ci"]]`. The worktrees have no ignored files such as `node_modules`. The project setting `probe.setup` is used when the file has none.

```sh
node <this skill>/scripts/probe.mjs --task <taskId> --file <probes file> [--timeout-minutes <n>]
```

Nothing runs until the person allows the commands. Commands they allowed before in this repository (exactly the same argument list) run right away. Otherwise the script shows every command in the dashboard and waits for the answer, 8 minutes by default. Give the shell call a longer timeout, or run it in the background if the host wakes you on completion. If the host cannot give a shell call more than 8 minutes, pass `--timeout-minutes` below its limit, and handle a `pending` result as the list below says.

- `permission.state: "allowed"`: the probes ran; read `probes` (outputs per side, `sameOutput`), `tests.changed`, `warnings` and `probeSetHash`.
- `permission.state: "pending"` (`timedOut: true`): no answer yet. Tell the user the dashboard (`permission.dashboardUrl`) waits for their allowance of `permission.commands`, then run the same command again. Do not change the probes file meanwhile: changed commands make a new request.
- `E_INPUT` "사람이 탐침 명령을 거절함": the message carries the person's reason. Change the probes file accordingly, or hand off without probes. Never run the commands yourself to get around a denial.

The last run is the one the draft is checked against.

## 3. Write the draft

Read the diff (`git diff <base.mergeBase>`, plus untracked files in `source.files`) and the code around it before writing. Write JSON to `draftPath`:

```json
{
  "schemaVersion": 3,
  "taskId": "<taskId>",
  "inputSourceHash": "<source.hash>",
  "probeSetHash": "<probeSetHash of the last probe run; only with evidence>",
  "summary": "5만 원 주문이 무료 배송으로 바뀜",
  "compare": {
    "type": "table",
    "node": "judge",
    "rows": [
      { "situation": "49,999원 주문", "before": "배송비 3,000원", "after": "배송비 3,000원", "node": "judge" },
      { "situation": "50,000원 주문", "before": "배송비 3,000원", "after": "무료 배송", "node": "judge" },
      { "situation": "50,001원 주문", "before": "무료 배송", "after": "무료 배송", "node": "judge" },
      { "situation": "50,000원 주문 결제 금액", "before": "53,000원", "after": "50,000원", "node": "order" }
    ],
    "evidence": { "probe": "p1", "text": "50,000원 주문 배송비 3,000원 → 0원" }
  },
  "flow": [
    { "id": "order", "label": "주문 확정", "file": "src/order.mjs", "symbol": "placeOrder", "lines": [18, 22], "explain": "상품 금액 합계를 배송비 계산에 넘긴다." },
    { "id": "judge", "label": "무료 배송 판단", "file": "src/shipping.mjs", "symbol": "isFreeShipping", "lines": [12, 14], "explain": "합계가 기준 이상이면 무료 배송이다." }
  ],
  "lanes": {
    "modules": [
      { "name": "주문", "role": "상품 금액 합산", "files": ["src/order.mjs"] },
      { "name": "배송 정책", "role": "무료 배송 여부 판단", "files": ["src/shipping.mjs"], "delta": [{ "before": "5만 원 초과", "after": "5만 원 이상" }] }
    ],
    "notes": ["책임 이동 없음", "판단 기준만 바뀜"]
  },
  "steps": [
    {
      "id": "s1",
      "unit": "무료 배송 판단",
      "title": "무료 배송 기준이 \"5만 원 초과\"에서 \"5만 원 이상\"으로 바뀜",
      "before": "합계가 50,000원을 넘어야 무료 배송",
      "after": "합계가 50,000원 이상이면 무료 배송",
      "body": ["기준 금액은 그대로이고, 기준과 같은 금액을 어느 쪽에 넣을지만 바뀌었습니다.", "정확히 50,000원인 주문만 결과가 달라집니다."],
      "locs": [{ "file": "src/shipping.mjs", "lines": [13, 13], "symbol": "FREE_THRESHOLD" }],
      "evidence": { "probe": "p1", "text": "50,000원 주문 배송비 3,000원 → 0원" },
      "sources": [{ "ref": "docs/specs/shipping.md", "lines": [12, 12], "quote": "5만 원 이상 구매 시 무료 배송" }]
    }
  ],
  "inferences": [{ "text": "<a claim neither the code shown nor a probe backs>", "reason": "<why it could not be shown>" }],
  "notes": ""
}
```

Write the texts in the project's language, for a reader who knows the product but not this code.

- `summary`: one line saying what this work did, in plain words. It titles the task in the dashboard.
- `compare`: the change seen from outside, before and after, in the form that shows it best. The person reads it one side at a time (수정 전, then 수정 후) next to the code of a flow node, so the changed values must stand out on each side. Pick one `type`: `numberline`, `matrix`, `states`, `cases`, `record`, `ranking`, `timeline`, `text` or `table` (anything else). Read `<this skill>/references/compare-types.md` for when each fits and its fields.

  `node` (required) names the `flow` node whose code makes the behavior: on the view, and on every row of `table` rows, `cases`, `record` fields and `matrix` rows. Selecting a row shows its node's code before and after the change. A missing `node`, or one that is not in `flow`, is refused.

- `flow`: the functions the changed behavior passes through, in call order, including unchanged ones that matter for understanding. Heirloom marks the nodes whose lines changed.
- `lanes`: the modules involved and what each is responsible for. `delta` says how a module's responsibility changed (`before`? → `after`, or `subject` + `after` such as `{ "subject": "매니저", "after": "+ 환불 승인" }`). `notes`: short badges such as `책임 이동 없음` (no responsibility moved).
- `steps`: the explanation the person judges, one step at a time. Split the work by feature, not by file or line: one step per feature the change touches, saying how that feature changed. Aim for 2 to 5 steps; more than 7 warns. The step screen shows the code at the step's `locs` beside the words, so the words say what changed and why without repeating the code. Each step (`unit`, `before` and `after` are required):
  - `unit`: the feature, in a few words (`무료 배송 판단`, `장바구니 안내`).
  - `title`: one line, how that feature changed.
  - `before` / `after`: one line each, how the feature behaved before and after the change.
  - `body`: 1 to 3 sentences, each at most 160 characters. Say why it changed and what else it affects; do not restate the code.
  - `locs`: the lines this step explains, at head: `{ "file", "lines": [from, to], "symbol"? }`. A deleted file is named without `lines`. Keep ranges tight: they decide which changed lines count as explained. A range may hold at most 40 unchanged lines (lines in it that are not added lines); a wider one is refused. A range over a wholly added file has none, so a new file can be named whole. `flow` nodes have no such cap.
  - `evidence`? `{ "probe", "text" }`: a probe that shows the step. Every number and every string in double quotes in `text` must appear in that probe's command or outputs.
  - `sources`? spec lines or the user's words the step rests on (see below).
  - `reply`?: only when the last judgment asked a question about this step: the direct answer.
- Never quote code in the draft. Heirloom shows the code at each location from the files and the diff.
- Every changed code line should belong to a step's `locs`. Lines no step covers are listed as **설명되지 않은 변경** (unexplained changes) and the person checks each one; submit warns how many there are. Markdown files are not code and are left out, and so are runs of blank lines only, such as the spacing between two steps' ranges. The person sees at most the first 200 lines of one unexplained run, so cover a large added file with a step. A file too large to read as text (about 512 MiB) counts as binary: one unexplained change without lines.
- `inferences`: claims about behavior that neither the shown code nor a probe backs, with the reason.

Sources: documents `{"ref": "<path>", "lines": [from, to], "quote": "<exact text from those lines>"}`; the conversation `{"ref": "@conversation", "quote": "<exact text from one message>"}`, without `lines`. Read `conversation.path`; cite only text the user typed, never agent or tool output. A bare agreement to your proposal is not a stated choice. If `reviewMatchesSource` is false, report that code changed after review without judging it an error.

### Decision records

A decision later work on this code must keep can be proposed for the person to keep in the repository. Most changes need none; a record every few PRs at most is normal. Before you propose one, or offer a decision settled in a PR review or issue discussion, read `<this skill>/references/decision-records.md`.

## 4. Submit

```sh
node <this skill>/scripts/submit-draft.mjs --task <taskId>
```

- `E_VERIFY` (exit 4): fix errors at the reported JSON paths and resubmit; stop after two fix rounds and report remaining errors. The task stays `prepared` and needs no cleanup: running this skill again on the same code returns the same `taskId` and `draftPath`, with the draft still in it.
- `E_CONFLICT` "소스가 바뀜": repeat step 1 (and step 2 if you used probes) and rewrite from the new inputs.
- Success: `awaiting_approval`; starts the dashboard and attempts browser opening once per task. Use `dashboardUrl`; `browserOpened: false` and `browserNote` explain skipped/failed opening.
- `dashboardError`: handoff is saved and awaiting approval despite startup failure. Report its message and hint.

## 5. Wait for the approval in the background

If the host supports background commands that wake you on completion (Claude Code: Bash `run_in_background`), start once per handoff immediately after submit:

```sh
node <this skill>/scripts/wait-approval.mjs --task <taskId>
```

Never wait in the foreground. Without this host capability, skip; the next session start lists approvals. Default timeout is 60 minutes (`--timeout-minutes` overrides).

On completion, handle `data.state`:

| Result | Action |
| --- | --- |
| `approved` | Run `apply-approval` immediately; approval authorizes it, so do not ask again. |
| `applied`, `pr_created`, `merged` | Report already applied elsewhere. |
| `discarded`, `expired` | Report; do not apply. |
| `stale` | Report code changed during review. After changes finish, rerun this skill for a recheck. |
| `returned`, `outcome: "returned"` | The person reverted a step; `data.returned` lists the steps and unexplained changes with reasons. Report them, change the code, then rerun this skill. Do not open a PR. If an item's `timesReturned` is 2 or more, stop after reporting and recommend agreeing on the design first, as `references/rework.md` says. |
| `returned`, `outcome: "asked"` | The person asked about the explanation; `data.returned` lists the questions. Rerun this skill right away for the same code and answer them in the new draft (step 1, `previousJudgment`). |
| `timedOut: true`, still `awaiting_approval` | Report no approval yet; it remains applicable later. |

## 6. Report

Report immediately after starting the wait (or skipping it):

- Ready, awaiting approval; never claim approved.
- Approval location: `dashboardUrl` or `dashboardError` hint; readable copy: `handoffPath`.
- Warnings, unknowns, and `conversation.reason` if unavailable conversation excluded a decision.

You may end the session; saved approval can be applied later. If a wait was started, say you will apply approval when it arrives.
