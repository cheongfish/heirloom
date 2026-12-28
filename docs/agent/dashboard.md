# Dashboard

The dashboard is a local web page where a human reads the agent's explanation of a handed-off change and judges it step by step. One server per user runs on `127.0.0.1`.

## Opening it

- **Automatically.** After a handoff is submitted, the browser opens once per task. Turn this off with the user setting `dashboard.openBrowser`.
- **On request.** Ask the agent to "open the Heirloom dashboard". Add the task ID to open a specific task.
- **Address.** The default is `http://127.0.0.1:17380/`. You can change the port in [Configuration](configuration.md).
- **If no browser opens.** On WSL, Heirloom uses `rundll32.exe url.dll,FileProtocolHandler`, or `wslview` when that fails. It opens only plain `http(s)` addresses. If nothing works, the agent tells you the address so you can paste it.

## Overview

| Section | Content |
| --- | --- |
| 탐침 실행 허락 대기 (probe permit) | Tasks whose probe commands wait for your allowance before they run. Shown only when there are some. |
| 승인 대기 (awaiting approval) | Handoffs waiting for a human. Always shown. |
| 반영 대기 (waiting to apply) | Accepted tasks whose PR is not open yet (approved, applied). A line under the list says the next step: ask the agent to apply them (apply-approval). |
| 인계되지 않은 변경 (unhanded changes) | Worktrees with code changes but no handoff for their current state |
| 오래된 미처리 건 (stale) | Unfinished tasks whose last activity is older than `dashboard.staleDays` (default 7). They never expire just because time passed. |
| 진행 중 (in progress) | Tasks whose draft is still being prepared, and tasks sent back (되돌림) |
| 최근 끝난 작업 (recently finished) | The last ten finished tasks |

Sections after 승인 대기 are shown only when they have rows. A task row is titled with the draft's one-line work summary (`summary`), or the branch name when the draft has none; under it are the branch, the repository's folder name and when it was last updated. When the same title is listed from more than one worktree (in any section), each of those rows says which one with a **작업 트리 <folder>** badge after the title (the full path when two folders share a name; pointing at it shows the path), and the folder leaves the line under it. The full path and the task ID are on the task screen. Clicking a task row opens its task screen; the row turns orange on hover or keyboard focus.

When the list holds tasks or unhanded changes from more than one repository, two things are added; with one repository the list stays as above.

- Inside each section, rows sit under a header per repository, repositories in name order. A repository is named by the folder most of its rows come from (on a tie the shorter name); two repositories with one name show their full paths, and pointing at a header shows the path. A row from that folder leaves the folder out of the line under it; a row from another worktree of the repository keeps it. The **작업 트리 <folder>** badge is given only for the same title in more than one worktree of one repository: the header already tells repositories apart.
- Under the 전체 목록 heading, chips (전체 and each repository) narrow the list to one repository. The choice goes in the address as `?repo=<repository ID>`, so a reload or a bookmark shows the same; with one repository chosen the per-repository headers are left out. An ID no longer in the list shows everything.

Times on the list and the task screens say how long ago they were: 방금 (just now) under a minute, then the largest whole unit, such as 3분 전, 3시간 전, 6일 전, 2개월 전. Pointing at one shows the exact time. Times on an open page keep counting every minute.

When the overview is shown, tasks whose PR or MR was created are checked with `gh` or `glab` in the background, so the list never waits for the network. A PR or MR closed without merge marks its task as expired (만료됨), a merged one as merged (머지됨), and open screens update. Either way the task is not checked again; others are checked again after five minutes. Without `gh` or `glab` nothing changes.

## Task screen

Every task screen fits the window and does not scroll; only the panel in the middle scrolls. Details that are not always needed (변경 파일, 자세히, 위험 영역, a probe run) sit in folds: a bordered row with a chevron that opens it. At the top are ← 전체 목록, the repository and `branch → base`, and the state. Below them, the work summary (`summary`, or the branch without one) is the title on the left of the tab row, on up to two lines (a longer one is cut and shown whole on hover), and the tabs are on the right.

A task that does not wait for judgment (signed, sent back, applied, merged, expired, discarded, or waiting for a probe permit) has two tabs in this frame: **개요** (overview: notices, 작업 경계 and, while the task has not ended, the discard button folded under **위험 영역**) and **판정 내용** (the judgment card, then the next step while it waits to be applied, and the PR link) once it was judged or has a PR, or **탐침 실행 허락** while probe commands wait. It opens on 탐침 실행 허락 while commands wait, and on 판정 내용 when there is a judgment. The card's title follows the task: 서명 완료 · 에이전트가 PR을 만들 수 있음 while the PR is not made, then 기록이 반영됨, PR이 열려 있음, 머지됨, 폐기됨 or 만료됨. A task with no draft yet is titled with its repository and branch (`repo · feat`).

While a task waits for judgment, the tabs are the ones below. Each panel's head has its title on the left and on the right **← / →** buttons that name the tab they go to (they move between tabs only; 작업 정보 is outside that order, and so is an empty 결정 기록; on 작업 정보 they are hidden) and the save button.

The screen is used with a pointer only: buttons, tabs and checkboxes take no keyboard focus and there are no key shortcuts. Text fields still take focus for typing.

| Tab | Content |
| --- | --- |
| 수정 전·후 (before and after) | A **수정 전 / 수정 후** switch under the title. The modules involved, each holding its flow nodes in a strip (a changed module shows how its responsibility changed; changed nodes are marked 바뀜), then side by side the behavior and **이렇게 동작한 코드** (the code that behaves this way; a roles × actions matrix takes the full width with the code below it; a state diagram runs from top to bottom, and the code beside it stays in view while a long one scrolls). The behavior is the view the agent chose (number line, roles × actions matrix, state diagram, cases, record, ranking, timeline, text, or a situation table) drawn for one side: on 수정 전 what will change is marked in orange with "수정 후 달라짐"; on 수정 후 it is green, the old value struck through beside the new one and the changed words marked. The behavior's header says how far to trust it: **실행 확인** (run confirmed) when the view cites a probe (`compare.evidence`, whose fold, titled 실행 확인 and the claim, sits under the view and opens to the base and head output), otherwise **에이전트 설명 · 실행으로 확인 안 됨** (the agent's description, not confirmed by a run), and then the changed words are underlined with dots instead of filled. The code is the selected node's lines cut by Heirloom from the merge-base (수정 전, with merge-base line numbers) or head (수정 후), the changed characters marked, with the agent's one-line explanation. Selecting a row selects the node its `node` names. Below, claims no run confirmed (실행으로 확인하지 못한 것) and the agent's notes. |
| 이해 점검 n/N (understanding check) | Step buttons under the title, then after a divider 설명 안 된 줄 with one button per unexplained change. One item at a time; see below. On the tab, a ring fills as steps and unexplained changes are judged, beside the count. |
| 결정 기록 (decision records) | Decisions the agent proposed (the choice, the open question, symbol chips, "지키는 테스트 N개" without test paths), records it proposes to remove (with the recalled choice and anchor check), decisions found in discussions (quote, link, author), and the spec lifetime. See below. With none of these the tab is dimmed with a 0 and says 남길 결정 기록 없음 (no decision records to keep); it still opens. |
| 작업 정보 (task info) | Chips for the changed file count, the step count and the unexplained changes (red when there are some), notices (warnings, missing review or materials, for a recheck the judgment it builds on), 작업 경계 (changed files as 신규/수정/삭제, repository path, reviewed source state, trigger, materials) and, folded at the bottom under **위험 영역** (danger zone), the discard button. A badge counts notices that need attention. |

### Explanation steps

Each step is one feature: its name, the title, how the feature behaved 수정 전 and 수정 후, up to three sentences, the spec lines or your own words it rests on, and a fold titled 실행 확인 and the claim when a probe backs it (opening it shows the base and head output). Beside the words, on the right, is the code at each of the step's locations, headed `file:line` and marked as context, added and deleted lines; long code scrolls inside its box. Wherever a box hides content sideways (code, the module strip, the behavior view), its edge on that side fades. On a narrow screen the code goes below the words. The changed words of 수정 후 are filled when a probe backs the step and underlined with dots when none does, as in 수정 전·후. On a window wider than 640px the words stay at the top of the panel while the code beside them scrolls.

The step ends in a judgment bar: the position (단계 1/4, or 설명 안 된 줄 1/1 for an unexplained change), the step's title, the verdict buttons and the note field a verdict needs. While the step is taller than the panel the bar stays at the bottom of the panel's visible area, so you can judge without scrolling down; scrolled to the end it sits under the step's last content and covers nothing. The ← / → and save buttons stay in the panel's head. To the right of the verdict buttons, after a thin divider, one button jumps on without a long trip of the pointer: **다음 미판정 →** (next open item) goes to the next step or unexplained change that still misses a verdict or a required note, wrapping to the first; it says **설명 안 된 줄로 →** when that item is an unexplained change reached from a step, so a line left after the last step is not missed. When no other item is open and 결정 기록 has something to answer it reads **결정 기록 →** and stays disabled until this item is complete; with nothing left it is hidden. Choosing a verdict never moves to the next item or adds or removes the button. Choose:

- **이해함** (understood).
- **질문 있음** (question): write what to ask the agent (required).
- **되돌림** (revert): write why (required). When the step cites the spec, also choose **spec 처리**: spec이 틀렸다, 미룬다 or spec은 스냅샷, each shown with what it makes the agent do.

**줄 짚기 (pick the line).** Up to two steps of a judgment first show only their name, title and 수정 전 / 수정 후, then **이 동작이 결정되는 줄을 고르세요** (pick the line where this behavior is decided) with a line under it, 아래 코드에서 해당하는 줄을 클릭하세요 (click the line below), and every changed hunk of the handoff at head, grouped by file, without diff marks or deleted lines, and a **모르겠음** (don't know) button. A hunk that adds more than 200 lines is not offered. The steps are those judged this round whose locations hold a changed line of an offered hunk: one a probe backs first, then the narrowest; the same draft always asks the same steps. Click a line. The pick is recorded once and cannot be changed; then a line says **줄 짚기 맞음** (right) with the line picked, or **줄 짚기 틀림** (wrong) with the line picked and the answer (`file:line` of the step's locations), and the step opens as above. A pick is right when it is inside one of the step's locations and no more than two lines from a changed line there; 모르겠음 counts as wrong. A wrong pick still allows 이해함 unless the project sets `judge.pathCheck` to `"require"`; then 이해함 is disabled for that step. Nothing is asked when the change has fewer than two hunks of code or `judge.pathCheck` is `"off"`. The save button stays disabled until every step asked is picked.

A step asked about in the last round shows your question and the agent's answer. A step whose words and code did not change since you understood it is locked as **이전 판정 유지** (previous judgment kept). When the same step was reverted before, the step shows that reason, and the second time **설계부터 다시 합의하세요** (agree on the design first) appears: another round of fixes is unlikely to converge. It is only a recommendation.

An unexplained change (설명 안 된 줄) shows the changed lines as code, with the same judgment bar. A run of more than 200 lines shows its first 200, then **(이하 N줄 생략)** (N more lines left out). Choose **확인함** (checked) or **설명 요청** (ask, with an optional note).

### Decisions and spec at merge

Decisions, removals, discussions and the spec lifetime are answered only when everything is understood and checked; while a question or revert is chosen they are disabled. Each proposal is kept by default (저장소에 계속 유지); clear the box to drop it. The spec lifetime (삭제 / 보관 / 유지, each shown with what it does) is preselected from `spec.afterMerge` (유지 unless the project sets another); with 유지, the owner field (spec 소유자 (선택)) is optional.

### Saving

The save button says what happens and is enabled once every line of 줄 짚기 is picked, every step and unexplained change is judged and the required notes and choices are filled. While it is disabled, pointing at it or clicking it opens a bubble, **저장하려면 남은 것** (what is left before saving), with one line per kind, such as 판정하지 않은 항목 2개 (2 items not judged):

| Button | When | Result |
| --- | --- | --- |
| 서명하고 저장 (sign and save) | Everything understood and checked | Approved; the agent can open the PR |
| 질문 보내기 (send questions) | Questions or asks, no revert | The explanation goes back; the agent answers in a new round for the same code |
| 되돌림으로 저장 (save as revert) | Any revert | The work goes back with your reasons; asks for a confirmation first |

Confirmations are a dialog in the page, not the browser's: focus starts on the confirming button, and Escape or 취소 cancels. A step that cannot be undone (되돌림으로 저장, 작업 폐기, 허락하고 실행) asks in a small alert with a question as its title.

After 서명하고 저장 succeeds, a wider dialog titled 서명을 마쳤습니다 (signed) asks 대시보드를 닫을까요? (close the dashboard?). 닫기 (close) closes the tab; the server stops by itself once no tab has been open for the idle time. A browser lets a page close only a tab a script opened or one with a single history entry, such as the tab the agent opened; otherwise a second dialog asks you to close the tab yourself. Saving questions or a revert does not ask.

Whatever you save, discard or answer on a probe permit, a notice at the bottom of the window says it went through for four seconds (such as 질문을 보냈습니다, sent the questions); a failure shows in the banner at the top instead and stays.

After saving, the judgment card shows the outcome (서명 완료, 질문 보냄 or 되돌림), when it was judged (such as 3시간 전 판정), each step and unexplained change with its verdict and note, spec choices, kept and removed records and the spec lifetime. While the task waits to be applied, a note says the next step: ask the agent to apply it (apply-approval). The signing key and approver stay in the signed file.

### Allowing probe commands

When the agent uses probes, the task screen opens on **탐침 실행 허락** (allow probe commands) before anything runs. It lists every command that would run on base and head: setup commands (준비), probes (탐침, with id and title) and the test command (테스트), each in full. Commands you allowed before in this repository are marked 이전에 허락함; the others 새 명령 (new).

- **허락하고 실행** (allow and run) signs the allowance after a confirmation; the waiting agent starts the run. The same commands are not asked again in this repository.
- **거절** (deny) needs a reason. The agent gets it and changes its probes file, or hands off without probes.

The browser opens once per new request, as after a submit (`dashboard.openBrowser`).

### Other

- **Discard.** "작업 폐기" (discard), under 위험 영역 in 작업 정보 (or in 개요 for a task that does not wait for judgment), ends the handoff after a confirmation. Every task that is not discarded, expired or merged can be discarded. A discarded task cannot be judged or applied.
- **Unsaved input.** While a judgment or a denial reason is not saved, the browser asks before you reload or leave the page. If you leave anyway, the tab keeps what you chose and typed, and opening the same task again in that tab brings it back, as long as the draft and the probe request are the same. When the server restarts while you are typing, a banner offers to reload instead of reloading under you.
- **Missing explanation data.** If the computed explanation does not match the draft, a banner asks you to have the agent submit the draft again.
- **Older tasks.** A task whose draft is not schema 3 (prediction drafts from before 0.6, item approvals from before 0.4) shows only its task info; hand it off again to judge it.

## Server lifetime

- The server stops by itself after 30 minutes with no open screen and no requests. Change the time with `dashboard.idleMinutes`.
- All state is on disk, so nothing is lost when the server stops. It starts again with the next handoff or dashboard request.
- After a plugin update, the server restarts with the new code the next time it is needed.

## Port conflicts

If another program uses the port, the dashboard does not start. The handoff and its waiting state are kept.

```sh
lsof -i :17380
ss -ltnp 'sport = :17380'
```

Stop the other program, or set `dashboard.port` to another value.
