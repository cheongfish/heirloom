# README demo GIF

Scripts that recorded `docs/assets/heirloom-demo.gif` (960x600, 91 frames, 46.78 s, about 1.9 MB). The first take was on 2026-12-03 and the second on 2026-12-08 for issue #73 (step code, 실행 확인 and 에이전트 설명 badges, 줄 짚기). It was re-recorded on 2026-12-10 for the dashboard UI rework (수정 전·후 / 이해 점검 / 결정 기록 tabs, the step judgment bar pinned to the panel's bottom). A second re-recording that day followed the SEED recipe adoption (the progress ring in the 이해 점검 tab, 실행 확인 evidence in accordion fold rows, radio lists, the SEED close dialog and snackbar). It was recorded again on 2026-12-21 for the jump button in the judgment bar and the 줄 짚기 hint and highlight. The shipped one was recorded on 2026-12-28 for the wider panel. With the defaults below `build-gif.py` reproduces the frame selection and timings of the shipped GIF from that take's work directory.

The GIF has four scenes:

1. A shell prints the spec, then types `claude`.
2. Claude Code implements the spec with pstack and hands off with prepare-handoff. The work is fast-forwarded.
3. The dashboard: before/after with its 실행 확인 badge, and for each understanding step the 줄 짚기 pick, then the step's text beside its code and the verdict; the decision record, the sign-and-close dialog.
4. Back in the terminal, the waiting agent runs apply-approval.

## Prerequisites

- `tmux`, `git`, Node.js 20+.
- The `claude` CLI, logged in, plus the pstack plugin on disk. `PSTACK_DIR` points at it, for example `~/.claude/plugins/cache/cursor-plugins/pstack/0.15.43`.
- Playwright core and a Chromium build, passed as paths:
  - `PLAYWRIGHT_CORE`: a `playwright-core` package directory, for example from `npx playwright-core`: `~/.npm/_npx/<hash>/node_modules/playwright-core`.
  - `CHROMIUM`: the browser binary, for example `~/.cache/ms-playwright/chromium-1187/chrome-linux/chrome`.
- A Korean-capable font for the terminal renderer. The page asks for `DejaVu Sans Mono` and falls back to `UnDotum`.
- `uv` and Pillow: `uv venv gifenv && VIRTUAL_ENV=gifenv uv pip install pillow`, or `uv run --no-project --with pillow python ...`. `build-gif.py` uses `/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf` for the fast-forward badge.

All scripts take a work directory `W` outside the repo. Nothing is written into the repo.

```sh
export W=/tmp/heirloom-demo
export PSTACK_DIR=~/.claude/plugins/cache/cursor-plugins/pstack/0.15.43
export PLAYWRIGHT_CORE=... CHROMIUM=...
export HEIRLOOM_PORT=17390   # keeps the demo off your real dashboard port
```

## Run order

1. `tools/demo/setup-shop.sh $W`
   Creates `$W/origin.git` (bare, `main` only), `$W/shop` on `feat/free-shipping`, and `$W/hlhome/config.json` with `openBrowser: false`. The spec `free-shipping.md` is committed on `main` at `docs/specs/`. The config needs `schemaVersion`, or the dashboard server does not start.
2. `tools/demo/start-claude.sh $W`
   Starts the `hldemo` tmux session (110x32) running `claude --plugin-dir <this repo> --plugin-dir $PSTACK_DIR --permission-mode auto` with `HEIRLOOM_HOME=$W/hlhome`. An installed Heirloom plugin is turned off for the session. The script also accepts the folder trust prompt.
3. `tools/demo/rec.sh $W` in the background. It saves the pane to `$W/frames/<epoch ms>.ans` whenever it changes.
4. `tools/demo/type-request.sh`
   Types `/pstack:poteto-mode docs/specs/free-shipping.md 기획서대로 구현하고, 인계할 때 탐침으로 전후 동작도 확인해줘` and presses Enter. The request asks for a probe because two takes on 2026-12-21 without that wording handed off with no probe, so no 실행 확인 showed.
5. Allow the probe. The agent asks the dashboard to run its probe commands and waits for the answer. Once `$W/hlhome/tasks/<id>/probe-permit-request.json` exists, run
   `node tools/demo/permit.mjs "http://127.0.0.1:$HEIRLOOM_PORT/r/-/w/-/t/$(ls $W/hlhome/tasks)"`. Left unanswered, the agent waits for minutes, then hands off without evidence, so every claim shows as 에이전트 설명.
6. Wait for the handoff. Watch `tmux attach -t hldemo` or poll until the agent's turn ends (`Worked for` on screen, or a prompt such as `Enter to select`). Answer any question by hand. The agent's report prints the dashboard URL.
7. `tools/demo/intro.sh $W` records the intro scene to `$W/intro/`. It runs in its own tmux session, so it can run at any time after step 1.
8. Sign in the dashboard:
   ```sh
   T=$(ls $W/hlhome/tasks)
   rm -rf $W/shots $W/profile; mkdir -p $W/shots
   HEIRLOOM_HOME=$W/hlhome node tools/demo/sign.mjs "http://127.0.0.1:$HEIRLOOM_PORT/r/-/w/-/t/$T" $W/shots
   ```
   It should end with `closed: true errors: []`. Each screenshot is named `<nnn>-<hold seconds>-<label>.png`, and `build-gif.py` reads the hold from the name.
9. Wait until the agent finishes apply-approval, then stop recording: `touch $W/stop; tmux kill-session -t hldemo`.
10. `tools/demo/render-all.sh $W` renders `frames/` to `png/` and `intro/` to `intro-png/` at 1280x800.
11. `tools/demo/milestones.sh $W` lists seconds since the first frame at which the visible milestones change (prepare-handoff, test pass counts, the dashboard URL, apply-approval). Pick the build options from it, then look at the PNGs around those seconds.
12. Build:
    ```sh
    uv run --no-project --with pillow python -I tools/demo/build-gif.py $W $W/heirloom-demo.gif \
      --start-work-sec 6.1 --handoff-done-sec 83 --approval-start-sec 109 --approval-end-sec 121.5
    cp $W/heirloom-demo.gif docs/assets/heirloom-demo.gif
    ```

## Per-take judgment

The `build-gif.py` options default to the 2026-12-28 take. Re-pick them for every recording:

| Option | 2026-12-28 value | What to pick |
| --- | --- | --- |
| `--start-work-sec` | 6.1 | Second at which typing ends and the request is sent. Earlier frames play at typing speed. |
| `--handoff-done-sec` | 83 | Any second after the handoff report finished and before the approval arrived. The last frame at or before it is held 3.8 s. The take above stops before the frame where Claude Code's grey prompt suggestion (`승인했어, 적용하고 PR 올려줘`) appears. |
| `--approval-start-sec` | 109 | Second the agent shows the approval arrived after the dashboard closes. The take above starts at the first frame with `Skill(heirloom:apply-approval)` and drops the seconds before it (a spinner). |
| `--approval-end-sec` | 121.5 | Last second of the approval scene: the agent's final report. Frames showing a `Deleted` diff (the spec removal) are dropped, so the GIF ends before it. The take above kept the spec, so there was none. |
| `--intro-hold-frame` | 17 | Intro frame index held 3.2 s: the first frame after the spec is printed. It only changes if the intro command in `intro.sh` changes. |
| `--sample-sec` | 3 | Real seconds between the frames kept while the agent works, each shown 160 ms. Raise it for a long take; the badge reads `round(S / 0.16, -1)×`. |

Also check by eye:

- Whether the agent asked anything (base branch, a probe permit, a draft fix round). Take 1 asked for the base branch because the repo had no remote; the local bare origin avoids that. On 2026-12-08 a take with the probe permit left unanswered waited 7 minutes and showed no 실행 확인; the shipped take allowed it with `permit.mjs`.
- The fast-forward badge, `20×` at the default `--sample-sec 3`. The badge is a label, not a measured speed.
- Personal details. `render-term.mjs` prints the home directory as `~`; look for other names or paths in the frames. The 2026-12-28 take ran in a longer work directory, which was replaced by `/tmp/heirloom-demo` in the `.ans` files.
- Seasonal decoration on Claude Code's start screen. In the 2026-12-28 take the second and third PNGs showed snow and were deleted from `$W/png` before the build.
- File size and colours. All frames share one palette: 176 colours from the held frames plus every fourth frame, and 80 from the coloured areas of the dashboard, so that green and orange stay apart. This gives about 2 MB.

## sign.mjs follows the current judge screen

`sign.mjs` drives the dashboard with its selectors as of 2026-12-19: `.hl-x-nav` tabs with role `tab` (`이해 점검`, `결정 기록`), the `수정 후` radio of the 수정 전 / 수정 후 switch, the 줄 짚기 block `.hl-x-pick` with its line buttons `.hl-x-pick-ln[data-key="pick:<file>:<line>"]` and `.hl-x-pick-result`, `이해함` and `확인함` buttons in the open tab panel, role `tabpanel` (each tab has its own `#panel-<tab>` and the others are hidden; the buttons sit in the step's judgment bar, pinned to the panel's bottom while the step is taller than the window), step buttons named `N단계` or `설명 안 된 줄 N`, `#judge-submit` with `#judge-save-why` (what is left while it is disabled), and the `dialog.hl-dialog` close offer. The script always opens 결정 기록; when the take has nothing to record that tab is dimmed and shows 남길 결정 기록 없음. When the judge screen changes, update these steps first. For a step asked in 줄 짚기 it clicks the first changed line of the step's first anchor in `$HEIRLOOM_HOME/tasks/<id>/explain.json`, so it always picks right; a person finds the line by reading. 줄 짚기 asks only when the change has at least two hunks across code files; the demo spec changes `src/shipping.mjs` and `test/checkout.test.mjs`, which gives two. Check the screenshots in `$W/shots` before building.

## Files

- `setup-shop.sh`, `free-shipping.md`: the demo shop repo and its spec.
- `start-claude.sh`, `type-request.sh`: the Claude Code session.
- `rec.sh`: the pane recorder.
- `intro.sh`: the intro scene.
- `permit.mjs`: allows the probe commands the agent asked for, without screenshots.
- `sign.mjs`: picks lines in 줄 짚기, judges, signs and closes in the dashboard, with screenshots.
- `render-term.mjs`, `render-all.sh`: `.ans` to PNG through Chromium.
- `milestones.sh`: helps pick the per-take seconds.
- `build-gif.py`: frame selection, timing, palette, GIF.

`DEMO_SESSION` (default `hldemo`) and `DEMO_CDP_PORT` (default 9334) change the tmux session name and the Chromium debugging port.
