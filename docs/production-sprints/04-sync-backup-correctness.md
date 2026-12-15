# Sprint 04 — Sync & Backup Correctness

**Goal:** offline data can never resurrect deleted rows, silently overwrite
newer data, or vanish between write and enqueue; delete/restore are atomic.
**Fixes:** B10, B11, B12, B13, B14. **Depends on:** Sprint 01 (tombstone
columns + FKs). **This is the highest data-loss-risk sprint — extra care.**

## Task 4.1 — Tombstone enforcement in local-sync (B10)

**Description:** Deletes hard-delete, so a stale offline upsert (older
timestamp, from a device that hadn't seen the delete) re-inserts the row.
Now with `deletedAt` columns (Sprint 01 Task 1.5): server deletes set
`deletedAt` instead of deleting; upserts check: existing tombstone with
`deletedAt > incoming.updatedAt` → reject (counted skipped, stays queued —
see Task 4.3 note). Reads (`getExpenses`, `getBudgets`, local hydrate sources)
exclude tombstoned rows. Purge job: hard-delete tombstones older than 90 days
only inside `deleteAllUserData`/admin path for now (no new cron — ₹0 and
simplicity; document ceiling with `ponytail:` comment).

**Acceptance criteria:**
- [ ] Scenario test: delete at t10 syncs → upsert at t9 arrives → row stays deleted, result reported skipped
- [ ] Upsert newer than tombstone (t11, genuine re-create) → row restored with new values
- [ ] Normal lists never show tombstoned rows; `pnpm test` green

**Verification:** new `__tests__/local-sync.test.ts` scenario tests (mock DB layer like existing action tests) + manual two-tab local-first test if feasible.
**Files:** `app/actions/local-sync.ts`, `app/actions/expenses.ts`, `app/actions/budgets.ts`, `lib/local/local-first.ts`
**Scope:** L

## Task 4.2 — Atomic local write + enqueue (B11)

**Description:** `db.expenses.put()` and `db.syncQueue.add()` are separate
Dexie ops; a tab kill between them strands a local-only record that the next
hydrate stale-deletes. Wrap record mutation + enqueue (+ delete's local
removal) in one `db.transaction('rw', …)` in `saveLocalExpense`,
`deleteLocalExpense`, `saveLocalBudget`, `deleteLocalBudget`. Also coalesce:
enqueueing an upsert for a record already queued replaces the older queue
entry instead of appending (keeps queue small, helps the 500-cap).

**Acceptance criteria:**
- [ ] Kill-mid-operation is structurally impossible: code shows single transaction per mutation (review + test with fake failing queue add → record write rolled back)
- [ ] Repeated edits of same record keep queue length ≤ 1 per record

**Verification:** unit test with instrumented fake Dexie or transaction stub; manual offline-edit burst → queue count sane.
**Files:** `lib/local/local-first.ts`
**Scope:** M

## Task 4.3 — Skipped-item visibility (no silent wedges)

**Description:** Sprint pre-plan made sync keep skipped items queued. Now
make skips *visible*: `flushLocalQueue` returns skipped reasons summary
(e.g. "2 changes couldn't sync: monthly limit reached"); LocalFirstProvider /
privacy page surfaces a persistent, dismissible notice with "retry now".
Permanently-invalid items (invalid payload, other user's record) must not
retry forever: after N failed flushes, move to a `deadLetter` state shown to
the user with discard option. (Keep simple: counter on queue item.)

**Acceptance criteria:**
- [ ] Over-limit offline expense → visible notice, item retained, retry after limit reset succeeds
- [ ] Poison item → dead-lettered after threshold, user can discard, other items unaffected

**Verification:** manual offline flow + `pnpm test` for counter logic.
**Files:** `lib/local/db.ts`, `lib/local/local-first.ts`, `components/local-first-provider.tsx`, `app/(app)/privacy/page.tsx`
**Scope:** M

## Task 4.4 — Backup restore: LWW + transactional (B12)

**Description:** Restore currently overwrites owned rows unconditionally,
outside a transaction, and invents `updatedAt = now` for missing timestamps
(letting stale restores win future LWW). Fix: (1) schema-require valid
timestamps (reject backup rows with missing/invalid `createdAt`/`updatedAt`
with a clear error — no `now` fallback); (2) skip owned rows whose stored
`updatedAt` is newer than the backup's, count them in the result report;
(3) run all updates+inserts in one `db.transaction` (chunked inserts inside
it), so a failure mid-restore rolls back fully.

**Acceptance criteria:**
- [ ] Jan backup restored over Feb edit → Feb edit survives, report says "1 skipped (newer on server)"
- [ ] Corrupt/missing-timestamp backup → rejected wholesale, DB untouched
- [ ] Forced failure mid-restore (constraint violation in last batch) → zero partial changes

**Verification:** `pnpm test` extend `__tests__/backup.test.ts` with the three scenarios (mock/branch DB); manual restore round-trip.
**Files:** `app/actions/backup.ts`, `lib/backup/schema.ts`, `lib/crypto/backup.ts` (if envelope changes needed — avoid)
**Scope:** L

## Task 4.5 — Export/backup completeness (B13)

**Description:** Settings "export all" and encrypted backup omit goals'
households, `categoryRule`s, notification prefs, currency, recurring series.
Extend `backupDataSchema` (version stays 1 with optional new arrays —
backward compatible) + `getBackupData` + restore for: category rules,
notification preferences, currency. Settings JSON export: add goals +
households/memberships + rules (read-only snapshot; restore path is the
encrypted backup only — label UI accordingly). Fix UI copy that promises
"all your financial data" only when true.

**Acceptance criteria:**
- [ ] Backup → wipe test account data → restore → rules/prefs/currency identical
- [ ] Old v1 backups (pre-sprint fixtures) still restore (new fields optional)
- [ ] Settings export contains every table the copy claims

**Verification:** `pnpm test` round-trip test in `__tests__/backup.test.ts`.
**Files:** `lib/backup/schema.ts`, `app/actions/backup.ts`, `app/(app)/settings/page.tsx`, `lib/db/schema.ts` (read shapes)
**Scope:** M

## Task 4.6 — Atomic, ownership-safe delete-all (B14)

**Description:** `deleteAllUserData` is ~8 sequential awaits (mid-failure =
half-deleted) and nulls `householdId` on *all members'* expenses in owned
households. Wrap in `db.transaction`; for owned households: delete memberships
+ household budgets, and null `householdId` only on the *caller's own*
expenses (others' expenses keep pointing at the household until its owner
deletes it — document; household row itself: delete only if caller is owner,
after reassigning/nulling members' household links per schema FK `set null`).

**Acceptance criteria:**
- [ ] Injected failure mid-delete → account fully intact (transaction rollback test)
- [ ] Other members' expenses untouched by caller's delete-all
- [ ] Post-delete local-first resurrection still impossible (queue cleared first — already done pre-plan; keep)

**Verification:** `pnpm test` transaction test + manual delete-all on test account.
**Files:** `app/actions/settings.ts`
**Scope:** M

## Checkpoint — Sprint 04

- [ ] Three named data-loss scenarios (resurrect, stale-restore, partial-delete) have passing tests
- [ ] Old backups still restore; new backups round-trip fully
- [ ] `pnpm type-check && pnpm lint && pnpm test && pnpm build` pass
- [ ] MASTER-CHECKLIST Sprint 04 ticked
