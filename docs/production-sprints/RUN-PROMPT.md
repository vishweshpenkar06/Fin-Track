# Run Prompt — paste this to your coding agent, one sprint at a time

Replace `NN` with the sprint number (01–09). Run sprints **in order**.

```text
You are executing ONE sprint from docs/production-sprints/ in this repo.

Read first, in this order:
1. docs/production-sprints/README.md        (rules + definition of done)
2. docs/production-sprints/00-baseline-audit.md  (what is already fixed — do NOT redo it)
3. docs/production-sprints/NN-*.md          (your sprint — the only scope)

Hard rules:
- Execute ONLY sprint NN. Do not start later sprints or touch files outside
  the sprint's "Files likely touched" unless a task requires it — if so, say why.
- Never weaken, delete, or skip a test to make things pass. If a test encodes
  buggy behavior, STOP and report it instead of editing the test.
- Minimal diff. No new dependency without written justification in your report.
- Verify every task with the exact command listed in the sprint file
  (pnpm type-check / pnpm lint / pnpm test / pnpm build / manual check).
- Migrations: forward-only, with rollback note in header; test on a Neon
  branch copy, never only against production data.
- No secrets in code, logs, or commits. No Co-authored-by AI trailers.

Work task-by-task in the sprint file's order (dependencies matter).
After each task, tick its acceptance criteria in your head honestly — only
tick what you actually verified.

When done, report back in exactly this shape:
1. Tasks completed (list, with verification evidence: command + result line)
2. Files changed (full list)
3. Test count before/after, build result
4. Anything NOT verified and why (manual steps needing a browser/DB/dummy keys)
5. Any test that encoded buggy behavior (if any) — do not hide this
6. Update docs/production-sprints/MASTER-CHECKLIST.md ticks for this sprint

Then STOP. Do not start the next sprint until I say go.
```

## Parallel-run note (optional, Sprint 07+ only)

Sprints 01–06 are sequential (shared DB/sync contracts). Within Sprint 07,
test-writing tasks for different subsystems can run in parallel sessions.
Never run two agents on the same sprint file at once.
