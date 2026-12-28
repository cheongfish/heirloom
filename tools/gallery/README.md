# Judge screen gallery

Fixtures and a headless capture of every dashboard judge-screen variant, to check layout changes to the modules in `skills/using-heirloom/dashboard/static/` and `app.css`. Development only; nothing here ships.

## Prerequisites

- Node.js 20+ and `git`.
- Playwright core and a Chromium build, passed as paths as in `tools/demo`:
  - `PLAYWRIGHT_CORE`: a `playwright-core` package directory.
  - `CHROMIUM`: the browser binary, for example `~/.cache/ms-playwright/chromium-1187/chrome-linux/chrome`.

## Run

```sh
export PLAYWRIGHT_CORE=... CHROMIUM=...
node tools/gallery/fixtures.mjs /tmp/heirloom-gallery/fixtures
node tools/gallery/capture.mjs /tmp/heirloom-gallery/fixtures /tmp/heirloom-gallery/out
```

Open `/tmp/heirloom-gallery/out/gallery.html`.

`fixtures.mjs <dir>` writes `<dir>/home` (a throwaway `HEIRLOOM_HOME`), `<dir>/repos` (the git repositories the tasks come from) and `<dir>/manifest.json`. The directory must be outside this repository. A rerun replaces a directory it wrote before and refuses any other non-empty one. Tasks go through the real prepare, probe, submit, judge and apply code, reusing `tests/helpers/judge-fixture.mjs`:

| Task | Covers |
| --- | --- |
| `numberline` | number line view, a decision record |
| `matrix`, `states`, `cases`, `record`, `ranking`, `timeline`, `text` | that compare view, no decision records |
| `table` | table view with long situation labels |
| `states-branch` | state diagram with skipping, returning and self transitions, and a state nothing leads to any more |
| `states-many` | state diagram of ten states, taller than the window; the code stays in view while it scrolls |
| `numberline-back` | number line whose boundary moves back, with a mark |
| `numberline-tiers` | number line with four ranges, several moved boundaries, and a range too narrow for its name |
| `pathcheck` | 줄 짚기 (two changed files) |
| `stress` | very long summary, module strip wider than the panel, long code lines, an unexplained change; `judge.pathCheck` is `off` so code shows |
| `tall` | a first step taller than the window (code in four boxes), so the judgment bar is pinned; no spec and no decision records, so 결정 기록 is dimmed with 0 and empty; `judge.pathCheck` is `off` |
| `permit` | pending 탐침 실행 허락 |
| `dup-waiting`, `dup-finished` | the same summary in two worktrees of one repository; the second is signed, applied and merged |

`capture.mjs <fixtures dir> <out dir>` copies `<fixtures dir>/home` to `<out dir>/home`, starts `skills/using-heirloom/dashboard/main.mjs` on that copy on `HEIRLOOM_PORT` (default 17392), captures each screen at one width, 900 px high, once its animations and transitions have ended, and stops the server by its pid; then again from a fresh copy for the other width (1440 and 1024 px). The fixtures are never changed, so they can be captured again, for example before and after a change. If the port is in use, it stops and says so. It writes:

- `<shot>@<width>.png`: the window as a person sees it.
- `<shot>@<width>-full.png`: when the panel or the page scrolls, the same screen tall enough to show everything.
- `metrics.json`: per shot, `pageOverflow` (how much wider the document is than the window) and `containers` (every element that hides content sideways: its classes, `overflowX` or ellipsis, and the hidden width).
- `gallery.html`: every shot labelled, with its overflow flags.
- `server.log`: the server's output.
- `home/`: the copy the last width ran on.

Shots: the list, the list narrowed to the `dup` repository with its filter chip, then for each task waiting for judgment 수정 전·후 (수정 전 and 수정 후; for `states-many` also 수정 후 with the panel scrolled to the end; for the first task also the help bubble of the disabled save button), 이해 점검 (the first item; for the first task also that item with its 실행 확인 fold open, with 이해함 chosen (the tab's progress ring part filled), and with 되돌림 chosen, so its reason and spec 처리 fields show; every step and unexplained change for `pathcheck` and `stress`; for `tall` also the first step with the panel scrolled halfway), 결정 기록 and 작업 정보 (for the first task also with 변경 파일 and 자세히 open, with 위험 영역 open, and with the 작업 폐기 confirmation open); 탐침 실행 허락, its 허락하고 실행 confirmation and 개요 for `permit`; 판정 내용 (also with 자세히 open) and 개요 for `dup-finished`. Last, two shots that save on the copy: the first task signed (every step 이해함, then 서명하고 저장: the close offer, with the snackbar behind it) and the second discarded (the snackbar 작업을 폐기했습니다). The script exits 1 when a screen failed to render.
