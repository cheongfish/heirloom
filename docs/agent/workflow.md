# Workflow

Heirloom does not do the development work. It takes over work finished with an SDLC tool such as Superpowers and checks, before merge, that a human understands what the change does. It keeps that understanding on the PR (a paragraph and a commit status) and, for the few choices later work must keep, as narrow decision records.

```
1. Handoff and explanation  →  2. Read and judge  →  3. PR, status, records  →  4. Recall in later work
   (agent, Heirloom)              (human)               (agent)                    (agent)
```

## 1. Handoff and explanation

The agent does this.

- **When.** After finishing the implementation and final review of a spec-based task, and before reporting completion, the agent runs the `prepare-handoff` skill.
- **If the agent forgets.** The stop hook reminds it once. Three conditions must hold: there are code changes linked to a spec, no handoff exists for that state, and no reminder was given for the same state. A spec counts as linked when this branch changed it, and also when the session read a spec that was already on the target branch (checked in the session transcript; how each host records reads is in [Hosts](hosts.md#differences)).
- **If specs live elsewhere.** The stop hook recognizes specs by the spec location setting (`specGlobs`). If yours are elsewhere, add a pattern to `.heirloom/config.json` ([Configuration](configuration.md#project-settings)) and commit it.
- **Work without a spec.** A small fix, a refactor or work asked for in the chat has no completion signal, so it is handed off when it is about to leave the machine: before any push or pull request, the agent runs `prepare-handoff` without a spec. The stop hook says nothing about it.
- **Push guard.** A hook that runs before each shell command stops the agent's `git push`, `gh pr create`, `glab mr create` and `gh api`/`glab api` calls that create a pull request or merge request, unless the person judged the code it sends (the task is applied and HEAD holds the judged code) or it changes Markdown files only. Pushes and PRs go through `apply-approval` after the judgment; code changed after a judgment needs a new handoff. When the target branch cannot be resolved, the guard tells the agent to ask you for it instead of guessing. There is no switch to turn the guard off for a single push; push yourself when you need to. Your own pushes are not stopped: the merge gate covers them ([Requiring the status for merge](#requiring-the-status-for-merge)). Which hosts run the guard: [Hosts](hosts.md#support-level).
- **Steps.**
  1. **Freeze.** Heirloom freezes the source state, the merge-base, the materials (spec, review documents) and the messages the user typed in the session.
  2. **Probes (optional).** When an observed value makes the explanation easier to believe, the agent writes a probes file: commands whose output shows what the change does, and optionally the test command. Heirloom runs them itself, once in a temporary worktree of the merge-base and once of the head (uncommitted changes included), and records exit codes, output and hashes. With a test command it compares results per test (`node --test --test-reporter=tap`, `pytest -v` and `jest --json` are read per test; anything else by exit code only). Expensive preparation such as `npm ci` goes into `probe.setup` ([Configuration](configuration.md#project-settings)). Nothing runs until you allow the commands in the dashboard; commands you allowed before in the same repository are not asked again ([Dashboard](dashboard.md#allowing-probe-commands)). A handoff without probes is complete.
  3. **Draft.** The agent explains the code path the change touches:
     - a one-line summary;
     - the change seen from outside, before and after, in the form that shows it best (a number line, a roles × actions matrix, a state diagram, cases, a record, a ranking, a timeline, text, or a situation → before → after table);
     - the code flow: the functions the behavior passes through, in call order;
     - the responsibility flow: the modules involved and how their responsibilities changed;
     - 2 to 5 explanation steps, each a title and up to three sentences, pointing at the exact lines it explains, optionally with a probe as evidence ("실행 확인") and the spec lines or your words it rests on.

     Claims neither the shown code nor a probe backs go into a separate list.
  4. **Check.** Heirloom refuses the draft when a location names a file, line range or name that is not there at head, a step's range holds more than 40 unchanged lines, a number or quoted value in evidence is not in the cited probe output, a spec or conversation quote does not match its source, the before-and-after view is malformed, or a decision record proposal or discussion does not hold up ([section 3](#decision-records)). The agent never quotes code: Heirloom cuts every excerpt from the files and the diff against the merge-base, and lists every changed code line no step points at as an **unexplained change**.
- **Result.** When the check passes, the dashboard opens, once per task. A readable handoff file (`handoff.md`) is also written.

Which session's messages are frozen: the session start and stop hooks record each session's transcript per worktree, and a handoff takes the session that was active last. When another session of the same worktree ran at the same time within the last two hours, Heirloom does not guess: the handoff goes ahead without the conversation.

A handoff only means the agent reports the work is ready. It is not proof that the work is correct, and it is not an approval.

## 2. Read and judge

A human does this. See [Dashboard](dashboard.md) for the screens.

1. **Read.** The before and after, the code flow with the changed functions marked, and the responsibility flow.
2. **Judge each explanation step.** One step at a time, with the code it points at (the diff marked). For up to two steps you first pick the line where the step's behavior is decided among the changed lines (줄 짚기; see [Dashboard](dashboard.md#explanation-steps)); the step opens after the pick, which is signed with the judgment. A miss still allows 이해함 unless `judge.pathCheck` is `"require"`; the agent's next round learns which steps were missed (`pathMiss`) and may make their location clearer.

   | Verdict | Meaning | Result |
   | --- | --- | --- |
   | 이해함 (understood) | You follow the step and the code it points at | Accepted |
   | 질문 있음 (question) | You do not follow it yet; write what to ask | The explanation goes back |
   | 되돌림 (revert) | The code this step describes is wrong; write why | The work goes back |

3. **Check each unexplained change.** 확인함 (checked) after reading the lines, or 설명 요청 (ask for an explanation).
4. **Spec choices.**
   - When a reverted step cites spec lines, also choose what the spec becomes: spec이 틀렸다 (the spec is wrong: the agent fixes or removes the lines and leaves "거절: <reason>"), 미룬다 (deferred: the agent marks the lines "보류: <follow-up>"), or spec은 스냅샷 (snapshot: the spec stays, and the PR says the part is not implemented).
   - When everything is understood and the handoff has a spec, choose its lifetime after merge: 유지 (keep, the default; the spec stays as the project's reference, and an owner you name is written in the PR), 삭제 (delete; it stays in git history and the PR), or 보관 (archive to `docs/specs/archive/`). The project default is `spec.afterMerge`.
5. **Records.** When everything is understood, keep or drop each decision the agent proposed, each record it proposed to remove, and each decision it found in a PR or issue discussion.
6. **Save.** The button says what happens: 서명하고 저장 (sign and save) when everything is understood and checked, 질문 보내기 (send questions) when there are questions, 되돌림으로 저장 (save as revert) when a step is reverted. Every judgment is signed with your key together with the judged commit and, per step, a fingerprint of the step and the code it showed.

A question or an ask sends the explanation back (**질문 보냄**): the agent answers in a new round for the same code, and steps you understood are not asked again. A revert sends the work back (**되돌림**): no PR is opened, and the agent gets your reasons and spec choices. If its session is still waiting it continues right away; otherwise the next session start lists the task. When it hands off again, Heirloom refuses the draft while lines you called wrong or deferred are still there word for word.

When the same step (same id) is reverted a second time, the dashboard recommends agreeing on the design before another round. The agent gets the count too (`timesReturned`) and stops to ask you instead of fixing again. Nothing else changes: the work is returned and no PR is opened.

The judgment can come hours later. In Claude Code, the agent waits in the background for up to 60 minutes after the handoff (in other hosts, when the host can run a command in the background): if you judge while the session is open, it continues right away. Otherwise the next session picks it up.

## 3. PR, status, records

The agent does this with the `apply-approval` skill, as soon as you accept everything if its session is still waiting, otherwise when you ask it to "apply the approved handoff".

1. **Check the judgment.** Verify the signature, and that the working tree still holds the judged code. Markdown changes do not count; any other change stops here as `stale` (see [Changes after the judgment](#changes-after-the-judgment)).
2. **Spec lifetime.** Delete the spec with `git rm` or move it with `git mv`, as you chose. A spec with uncommitted changes is left alone until it is committed; a spec that is not Markdown is never moved or deleted.
3. **Decision records.** Write the records you kept to `.heirloom/decisions/`, and remove the records they replace or that you retired.
4. **Commit and open the PR.** Commit, push, and open the PR with `gh` (GitHub) or the merge request through Heirloom's `open-mr.mjs`, which calls `glab` (GitLab). The body is the project's template (or the agent's short description) plus the "이해 점검 결과" (understanding check result) paragraph, which only Heirloom writes, from the signed judgment: the summary, the code flow as a folded mermaid diagram (and the state transitions, when the before and after are states), each explanation step with its locations and evidence (and, for a step asked in 줄 짚기, `줄 짚기 맞음` or `줄 짚기 틀림, 정답 확인 후`), the unexplained changes you checked, kept and removed decision records, confirmed discussions, claims without run evidence, and the spec choices. When the branch already has a PR, only that paragraph is replaced.
5. **Commit status.** Post `heirloom/understood: success` on the commit that holds exactly the judged code. Making it a merge requirement is your choice; see [Requiring the status for merge](#requiring-the-status-for-merge).

If no PR can be opened (the remote is neither github.com nor GitLab, or `gh`/`glab` is missing or not logged in), the work is committed and you open the PR or merge the branch yourself. Once the branch is on the target branch, the task is finished (머지됨). A squash or rebase merge counts too: Heirloom looks for the branch's change among the target branch's commits, as one commit or commit by commit. It reads the local remote-tracking branch, so the result is as fresh as the last fetch.

If the PR or MR is closed without merge, the task expires and its records never become active. A merged PR or MR finishes the task (머지됨). Heirloom learns either through `gh` or `glab` at session start, when the agent applies the task again, or when the dashboard overview is shown, and never asks about that task again. At session start it waits about a second for the answer and reports an expiry once; a slower answer is asked again at the next session start. Without the tool, or offline, the task keeps waiting.

A finished task stays finished: deleting its branch later changes nothing, and a new handoff on the same branch starts a new task.

### Requiring the status for merge

Heirloom does not make `heirloom/understood` a merge requirement; each repository decides. With it required, a commit pushed after the judgment cannot be merged until it is judged again. The push guard stops only the agent; the merge gate is the one check a push you make yourself cannot skip.

- GitHub: in the repository's Settings → Rules → Rulesets (or a branch protection rule under Branches), turn on "Require status checks to pass" for the target branch and add `heirloom/understood`. It shows up in the list only after the status was posted once, so the agent tells you this the first time Heirloom posts the status to a repository.
- GitLab: a commit status posted through the API counts toward the commit's pipeline status. Turning on "Pipelines must succeed" under Settings → Merge requests makes it a merge requirement, but how this behaves in a project without CI can depend on the GitLab version and settings. Push one commit after a judgment and check that merging is really blocked.

### Decision records

Most changes need no record; a record every few PRs at most is normal. A record comes in only two ways:

- **A decision the agent proposed and you kept.** The proposal names the choice, the code paths it covers (`scope`), where the code holds it now (`anchors`: a name in a file, and at least one test that locks it and passed on head in the probe run), and the record it `replaces`, if any. The screen shows how many tests lock it, not their paths.
- **A decision settled in a discussion.** A PR review comment or issue comment that settled a choice with no trace in code, tests or commits. The agent cites the comment URL and an exact quote; Heirloom fetches the comment with `gh` or `glab`, checks that it belongs to this repository and contains the quote, and keeps its author. You confirm it.

Records are never edited in place. A new record replaces an old one; a record that no longer holds is removed when you confirm the agent's proposal to retire it, in that PR. Records cover code and tests, never specs, so an outdated spec does not make a record outdated.

## Changes after the judgment

When the code changes after you judged, for example to address review comments, you do not judge everything again.

1. **Detection.** Applying stops with `stale` ("재확인 필요"). After a PR exists, a new commit has no `heirloom/understood` status, the session start says the judgment was made on an older commit, and the stop hook reminds the agent once per state. Carrying out the spec lifetime you chose (the spec deleted, or moved unchanged to the archive) is not such a change.
2. **Recheck.** The agent runs `prepare-handoff` again and writes the explanation for the new head. If the PR is open, it first marks the PR paragraph "재확인 중" (rechecking).
   - A step whose words and the code at its locations are unchanged keeps its verdict and is not asked again.
   - A step whose code changed is asked again, so a fix that also changed other behavior is caught.
   - Changed code files no step pointed at are reported to the agent, and changed lines no step covers show as unexplained changes.
3. **Judge.** You judge only the open steps and unexplained changes. The new judgment points at the previous one and marks the kept verdicts.
4. **PR.** The paragraph is rebuilt from the new judgment and the status goes on the new commit.

## 4. Recall in later work

The agent does this.

- **At session start.** The agent receives two rules (do not overturn an existing decision on its own; a spec is the intent at the time it was written, and `docs/specs/archive/` is past record) and the list of paths that decision records cover. Record text is not included.
- **Once the task is known.** Before changing a file under a covered path, the agent runs the `recall-context` skill with the files it is about to change. Each record comes with its anchors checked:

  | Anchor check | Meaning | What the agent does |
  | --- | --- | --- |
  | `active` | Every anchor file and name is there; the locking test exists and did not fail on its last recorded probe run | Follows it as a rule |
  | `possibly-stale` | An anchor is gone, or its test failed on the last run | Neither follows nor ignores it; asks you, and may propose retiring it in the next handoff |

  Only presence is checked, not meaning: a function that keeps its name but changes its behavior is caught only when the locking test fails. A test's "last run" is the newest probe run of this repository that ran it; with none, only presence is checked.
- **Limits.** Recall returns at most `recall.maxRecords` records within `recall.maxTokens` tokens ([Configuration](configuration.md#project-settings)). Records left out are listed by ID.

### When a record is active

| State | Meaning | Served as a rule |
| --- | --- | --- |
| Active | The record file is merged into the target branch | Yes |
| Pending merge | Written on the task branch, not merged yet | Only to that task. Other tasks see it, and records it retires, as a warning. |
| Unknown | The target branch cannot be resolved | The worktree's records are used and marked unconfirmed |

- **No fetch.** Recall compares with the local remote-tracking branch (for example `origin/main`) and never fetches. It reports when the repository was last fetched.
- **Records from before 0.4.** Decisions and axioms of the old format are not rules. Recall names them under `legacy` with their file, for background only. How to carry one forward is in [Data locations](data.md#records-from-before-04).
