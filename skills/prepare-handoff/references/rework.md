# Rework after a judgment

Read this when `prepare` returns a non-null `previousJudgment`, `recheck` or `openPr`. Handle each one before you write the draft.

## `previousJudgment`

The last judgment sent the work back (`outcome: "returned"`) or asked about the explanation (`outcome: "asked"`). Each entry of `returned` is a step (`kind: "step"`) or an unexplained change (`kind: "unexplained"`, with `loc`), with the person's `reason`:

- `verdict: "revert"`: the step describes code that is wrong. Change the code, then explain the new code in a step with the same `id`. `timesReturned` counts how often that step has been reverted; at 2 or more, the fixes are not converging: before another round, report it to the user and recommend agreeing on the design of that behavior first, and continue only when the user says how.
- `verdict: "question"`: the person did not follow the step. The code may stay. Rewrite the step so it answers the question, keep its `id`, and put a direct answer in `reply`. After an `asked` judgment, `prepare` starts a new round for the same code.
- `verdict: "ask"` (unexplained change): the person wants these lines explained. Add a step whose `locs` cover them, or extend an existing step.
- When a reverted step cited the spec, `spec.choice` says what the spec becomes, and `spec.parts` lists the cited lines:
  - `spec-wrong`: the behavior should never have been there. Fix or remove the cited lines and leave one line `거절: <reason>` in their place.
  - `defer`: right, but not in this change. Mark the cited lines themselves with `보류: <follow-up issue, or the reason>`.
  - `snapshot`: leave the spec alone; the PR paragraph will say the cited part is not implemented.

  For `spec-wrong` and `defer`, submit refuses the draft while the cited lines are still there word for word: change text inside the cited lines, not only next to them. Cite the edited lines (not the old quote) if a step still rests on that spec part.

- `pathMiss` lists the ids of steps judged in that round whose line the person missed in 줄 짚기 (picking the line where the step's behavior is decided, before the step's body and code open). The outcome stays as judged; you may rewrite such a step so its title and `before`/`after` point more clearly at the code that decides the behavior (name the function or condition), or narrow its `locs` to that code. Do not change the code for it.

Steps the person understood keep their verdict and are not asked again as long as the step and the code at its locations stay exactly the same: change only what the judgment asks about.

## `recheck`

The work was judged before and changed since. Write a full draft for the current state. Keep the `id` and exact wording of each step that still holds; a step whose words and code did not change keeps its verdict. `recheck.unlinked` lists changed code files no step of the last round pointed at: explain them.

## `openPr`

The PR's judgment no longer covers the code. Before drafting, mark its paragraph: fetch the PR body into a file (`gh pr view <url> --json body -q .body`, or `glab api` for an MR), run `node <apply-approval skill>/scripts/pr-body.mjs --task <taskId> --body-file <file> --rechecking`, and update the PR body with it as `apply-approval` step 4 shows. This changes only Heirloom's paragraph.
