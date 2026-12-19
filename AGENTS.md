# Heirloom development rules

Rules for agents that change Heirloom itself in this repository. Installation, configuration and usage are in `docs/agent/`.

## 1. Runtime

- Node.js 20 or later, with no runtime dependencies. Code in `skills/` imports only `node:` built-in modules and files by relative path.
- `package.json` is for development (typescript, test scripts). It is not published to npm.
- Types are checked with JSDoc + `checkJs`: `npm run typecheck`.

## 2. Code layout

- All code needed at run time lives in `skills/`. Some host packages include only `skills/`, so code outside it can be missing.
- Code shared by several skills lives in `skills/using-heirloom/lib/`. Other skills import it by relative path, such as `../../using-heirloom/lib/...`. Installing a single skill on its own is not supported.
- Dashboard code lives in `skills/using-heirloom/dashboard/`.
  - The dashboard UI is built from SEED (`@seed-design/css`) recipes first. Add a recipe only through `RECIPES` in `tools/vendor-seed-design.mjs` and a rerun; never edit the vendored files by hand.
  - What SEED has no recipe for is drawn only through the Heirloom components: `beforeAfterValue`, `codeHunk`, `flowLane`, `judgmentBar` and `evidenceChip` in `static/components.js`, and `compareView` in `static/compare.js`. Do not build a second copy of one of them.
  - The step buttons and verdict buttons stay Heirloom's own: SEED's chip-tabs and toggle-button have no positive, informative or critical tone.
  - The dashboard is mouse-only. Do not add keyboard shortcuts.
- There is no unified CLI with subcommands. Each skill keeps single-purpose scripts in its `scripts/`, and its SKILL.md runs a script and reads the resulting JSON. Hooks also run scripts that import `lib/` directly.
- Code that handles the signing key lives only in `lib/` and `dashboard/`. Skill scripts run by the development agent only verify signatures; they never create them.
- Development scripts (vendor copy, release build) live in `tools/`. They are not shipped.
- Documents agents read (`AGENTS.md`, `skills/*/SKILL.md`, `docs/agent/`, `rules/`) are written in English. When they quote dashboard UI text, script output, or draft example values, keep the original text. `README.md`, `CHANGELOG.md` and the PR template are out of scope.

## 3. Skill names

- Except for the convention skill `using-heirloom`, a skill name is a bare verb + noun (for example `prepare-handoff`).
- Names take no `heirloom` prefix.
- There is no separate `commands/` directory. Users invoke skills directly too.

## 4. Dashboard server

- Bind to `127.0.0.1` only. The default port is 17380; the `dashboard.port` setting or the `HEIRLOOM_PORT` environment variable changes it.
- The port is fixed, so there is one server per user. Repositories, worktrees and tasks are told apart by URL path.
- If another program holds the port, do not switch to another port automatically. Report the conflict and keep the state.
- The dashboard handles the signing key, so never remove these: the `Host` and `Origin` checks, the session token on state-changing requests, and the CORS denial.

## 5. Tests

| Location | Covers |
| --- | --- |
| `tests/unit/` | Pure core logic (hashes, state transitions, signature verification, source checks, etc.) |
| `tests/integration/` | Full flows against temporary git repository fixtures. External CLIs such as `gh` are replaced by fake executables that record their arguments. |
| `tests/hooks/` | Output of the hook shell scripts and their behavior without Node. Runs the real shell entry points as processes. |
| `tests/layout/` | SKILL.md frontmatter and naming rules, the import rules inside `skills/`, and that skill directories hold no development files |
| `evals/` | Reproduction scenarios of real host sessions. Not run in CI. |

- Run: `npm test` (`node --test`), `npm run typecheck`. No external test framework (`node:test`, `node:assert`).
- Write tests first for state transitions, hashes and signatures. For a bug, write the reproducing test first.
- For a dashboard UI change, capture `tools/gallery` before and after the change and compare the shots. Every difference must come from the change.
- Do not test the content of drafts an LLM wrote. Test only the format checks and source checks.
- Keep test fixtures, scenarios and authoring notes out of skill directories. An agent reading a skill directory could take a scenario sentence for a real instruction.

## 6. PR

- PR title format: `[YYYYMMDD] (<head> -> <base>) [<type>, <type>…] : <summary>`.
  - `YYYYMMDD`: the date the PR is opened.
  - `<head> -> <base>`: branch names. A release PR is written `(main -> release)` even when it is opened from a `release-build/<YYYYMMDD>` branch.
  - `[<type>…]`: the commit types (`.gitmessage`) in the PR, without duplicates, in `.gitmessage` order (feat, fix, docs, style, refactor, test, chore).
  - `<summary>`: written in Korean, ending in a noun form.
  - Examples: `[20261116] (fix/dashboard-mobile -> main) [fix, chore] : 모바일 승인 바와 작은 터치 영역 개선, 0.3.6`, `[20261118] (main -> release) [chore] : 0.4.0 릴리스`
- To create a PR or change its title or body, use the REST API instead of `gh pr create` or `gh pr edit`. `gh pr edit` fails with the GitHub Projects (classic) deprecation error. Pass the body as a file.
  - Create: `gh api -X POST repos/{owner}/{repo}/pulls -f title='<title>' -f head=<head> -f base=<base> -F body=@<body file>`
  - Edit: `gh api -X PATCH repos/{owner}/{repo}/pulls/<number> -f title='<title>' -F body=@<body file>`
- Follow the section layout of `.github/pull_request_template.md` for the PR body. Keep every required section, and delete optional sections and tables that do not apply, as the template comments say.
- Check only the checklist items you actually verified. Leave the rest unchecked with the reason next to each.

## 7. README

- `README.md` and `README.en.md` have exactly these sections, in this order: the intro with the example (`사용 예시` / `An example`), `적용 범위` / `Scope`, `설치` / `Install`, `저장 위치` / `Storage`, `라이선스` / `License`.
- Never add, split or rename a section, and never suggest doing so. New information goes into an existing section or into `docs/agent/`.
- `적용 범위` / `Scope` has exactly these `###` subheadings, in this order: `추천하는 작업` / `Recommended for`, `권하지 않는 작업` / `Not recommended for`, `작업 흐름 속 위치` / `Where it fits in your workflow`. The other sections have no subheadings. The rule above applies to them too.
- Keep the two files in the same structure. A change to one is made to the other too.
