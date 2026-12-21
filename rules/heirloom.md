---
trigger: always_on
---

# Heirloom handoff

Before you tell the user that the implementation and final review of a **spec-based task** are finished, invoke the `prepare-handoff` skill. Pass the spec you worked from and say which source state the final review covered.

Do not request a handoff for intermediate progress reports, while you wait for the user, after the user interrupted you or an error stopped you, or again for the same state.

Work without a spec is handed off too, before any `git push` or pull/merge request: run `prepare-handoff` without `--spec`. Push and open pull/merge requests only through `apply-approval`, after the person's judgment; a guard hook stops a push or PR whose code nobody judged.

Run Heirloom only through the scripts its skills name. Never call its library modules yourself. Never create or edit files under `~/.heirloom/`, except the draft at `draftPath` and the probes file that `prepare-handoff` tells you to write. When a script reports something unavailable, tell the user instead of working around it.

The `using-heirloom` skill has the full convention: unknown values, project context and the approval boundary.
