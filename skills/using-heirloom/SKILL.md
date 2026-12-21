---
name: using-heirloom
description: "Heirloom session conventions for context recall, handoffs, and human approval. Injected at session start."
---

# Using Heirloom

Heirloom hands off finished work with an explanation of the code path it changed, for a human to understand and judge step by step in the dashboard before merge, and keeps the few decisions later work must respect as anchored records. A handoff reports readiness; it proves neither correctness nor approval.

## When to request a handoff

Before you tell the user that the implementation and final review of a **spec-based task** are finished, invoke the `prepare-handoff` skill. Pass the spec you worked from and say which source state the final review covered.

Do not request a handoff for intermediate progress, while awaiting a user answer, after interruption or error, or again for the same state (`prepare-handoff` detects duplicates).

Work without a spec is handed off too, before it leaves the machine: before any `git push` or pull/merge request, invoke `prepare-handoff` without `--spec`. A guard hook stops a push or PR creation whose code no person judged, unless it changes Markdown files only.

Push and open pull/merge requests only through `apply-approval`, after the person's judgment. Code changed after a judgment needs a new handoff. If the guard stops a push you cannot hand off, tell the user; they can push themselves.

`prepare-handoff` freezes the user's typed messages as possible decision sources. Your suggestion is not a decision unless the user's message states it.

Never guess the target branch, task identifier or spec; leave unknown values unknown.

## Project context

The session-start `<heirloom-project>` block gives two rules, the paths that decision records cover, and this worktree's open handoffs. It never gives record titles or text.

- Follow the two rules for the whole session.
- Before editing a file under a listed path, use `recall-context` with the intended paths and read the full records. Its result says which records are active, pending for this task, or other tasks' unmerged changes (not rules; report conflicts).
- Do not discover rules by reading `.heirloom/decisions/` or `.heirloom/axioms/` directly: working-tree files may be unmerged, and records from before 0.4 (schema 1 decisions, axioms) are past records, not rules.

## Approval boundary

Only humans approve, through the dashboard.

- Never create or edit `~/.heirloom/tasks/*/approvals/` or hand-edit `.heirloom/decisions/` and `.heirloom/axioms/`.
- Only `apply-approval` writes decision records, from a verified signed judgment. Do not claim approval before verification.
- Report approved but unapplied handoffs listed at session start, and applied ones that still have no PR; run `apply-approval` when the user asks.
- A handoff listed as returned (되돌림) or with questions (질문을 남김) was sent back in the dashboard with reasons. Report it; when the user asks, fix the code or answer the questions and hand off again with `prepare-handoff`.
- Only this session's approval wait (`prepare-handoff` step 5) acts without asking: on `approved`, run `apply-approval` immediately; on `returned`, follow that step.

## Dashboard

To show pending approvals or reopen a handoff:

```sh
node <this skill>/scripts/open-dashboard.mjs [--task <taskId>]
```

Omitting `--task` opens the overview. If `opened` is false, give the printed `url` to the user. Never call the dashboard HTTP API directly.

When the user asks for Heirloom usage numbers, run `node <this skill>/scripts/report-stats.mjs` and summarize its output.

## Scripts and commits

Read session-start commit guide files and follow them for every commit.

Use only the scripts named by skills. Never call library modules directly (including via `node -e`). Never create or edit `~/.heirloom/` files, except the draft at `draftPath` and the probes file that `prepare-handoff` tells you to write. Report missing inputs instead of working around them.

Each script prints one JSON object: `{"ok": true, "data": ...}` or `{"ok": false, "error": {"code", "message", "retryable", "hint"}}`.

Exit 75 (`E_TRANSIENT`) means a retry already occurred. Do not rerun; report the error and hint.
