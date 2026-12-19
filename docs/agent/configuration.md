# Configuration

All settings files are optional; without them the defaults apply. Copy an example file, which lists every setting at its default, and change only what you need.

| Settings | Location | Example |
| --- | --- | --- |
| User settings | `~/.heirloom/config.json` | [`examples/user-config.example.json`](../../examples/user-config.example.json) |
| Project settings | `<repository>/.heirloom/config.json` (committed) | [`examples/project-config.example.json`](../../examples/project-config.example.json) |

The `examples/` folder is in the plugin's install folder ([Install](install.md#install-locations)) and in the repository.

```sh
cp <plugin folder>/examples/user-config.example.json ~/.heirloom/config.json
cp <plugin folder>/examples/project-config.example.json <repository>/.heirloom/config.json
```

The files are JSON, so they cannot hold comments. Unknown keys and out-of-range values are reported as errors. Both files need `"schemaVersion": 1`. Keys from before 0.4 (`sessionIndex`, `curation`) are accepted and ignored.

## User settings

| Key | Default | Description |
| --- | --- | --- |
| `dashboard.port` | `17380` | Dashboard port (1024–65535). A change applies the next time the server starts; a running server moves to the new port after it stops for idleness or restarts. |
| `dashboard.idleMinutes` | `30` | Minutes without an open screen or a request before the server stops |
| `dashboard.openBrowser` | `true` | Whether to open the browser automatically after a handoff. Explicit requests to open the dashboard are not affected. |
| `dashboard.staleDays` | `7` | Days after which an unfinished task is listed as stale in the overview |

## Project settings

| Key | Default | Description |
| --- | --- | --- |
| `baseBranch` | none | Target branch of the PR. Without it, `origin/HEAD` is used. If neither exists, or several remotes make it unclear, Heirloom reports an error instead of guessing. |
| `specGlobs` | `["docs/superpowers/specs/**", "**/specs/**/*.md"]` | Paths that count as spec documents. Used by the stop hook's handoff reminder. If your specs live elsewhere, add a pattern here yourself. |
| `recall.maxRecords` | `8` | Maximum number of decision records returned by context recall |
| `recall.maxTokens` | `6000` | Token budget for context recall, estimated as UTF-8 bytes ÷ 3 (about one token per Hangul syllable) |
| `testCadence.mode` | `"off"` | How often the development workflow (Superpowers and the like) runs tests. `"phase"` adds rules at session start: the plan groups its tasks into phases, each task runs only its own tests, task reviews rely on the implementer's reported runs (a focused test only for a specific doubt), and the full test suite runs only at the end of each phase and at the end (before the final review and the handoff). The test commands are the ones the plan states. |
| `probe.setup` | `[]` | Commands (argument lists, no shell) run once in each temporary probe worktree before the probes, for example `[["npm", "ci"]]`. The worktrees have no ignored files such as `node_modules`. A probes file with its own `setup` replaces this. |
| `probe.maxProbes` | `10` | Maximum number of probes in one probe run |
| `probe.setupTimeoutSeconds` | `600` | Time limit of each setup command |
| `probe.testTimeoutSeconds` | `600` | Time limit of the test command when the probes file gives none |
| `pr.diagrams` | `true` | Whether the PR paragraph carries mermaid diagrams, folded after the summary: the code flow (modules as boxes, changed nodes and modules marked) and, when the before and after are states, the state transitions. Heirloom draws them from the checked draft; a diagram over 12 flow nodes or 15 states is replaced by its node count. Turn it off when the repository host does not render mermaid. |
| `judge.pathCheck` | `"record"` | 줄 짚기 (picking the line): before up to two explanation steps open, the person clicks the line where the step's behavior is decided, among this handoff's changed hunks. A hunk that adds more than 200 lines is not offered, and a step whose changed lines are only in such hunks is not asked. The answer is the step's own `locs`. `"record"` asks and signs the pick with the judgment; a miss still allows 이해함. `"require"` also refuses 이해함 for a missed step (질문 있음 and 되돌림 remain). `"off"` asks nothing. A handoff with fewer than two changed hunks of code is never asked. |
| `spec.afterMerge` | `"keep"` | The spec lifetime the judgment screen offers first when everything is accepted: `"keep"` (stays as the project's reference; the person may name an owner), `"delete"` (removed in the PR; kept in git history) or `"archive"` (moved to `docs/specs/archive/`). The person can choose another one each time. |

## Environment variables

| Variable | Description |
| --- | --- |
| `HEIRLOOM_HOME` | Location of the local store. Default `~/.heirloom` |
| `HEIRLOOM_PORT` | Dashboard port. Takes precedence over `dashboard.port`. Mainly for development and tests. |
| `HEIRLOOM_KEYSTORE=file` | Keep the private key in a file instead of the keychain. Mainly for development and tests. |
