# Sprint 01 — DB Integrity & Migrations

**Goal:** the database itself enforces the invariants the app currently only
*hopes* for: no orphaned financial rows, no duplicate budgets, no impossible
dates accepted, and a tombstone column ready for Sprint 04.
**Fixes:** B1, B2, B3, B25 (see [00-baseline-audit.md](./00-baseline-audit.md)).
**Depends on:** none (foundation sprint — do first).
**Risk:** highest in the plan (schema). Work on a Neon branch copy first.

## Ground rules for this sprint

- Every migration: forward-only SQL in `scripts/migrations/NNN-name.sql`,
  header comment with purpose + rollback, idempotent (`IF NOT EXISTS` /
  guarded adds). Apply order documented. Test: apply to branch → run app
  against branch → apply again (must be a no-op).
- Keep `lib/db/schema.ts` (Drizzle) and SQL migrations in sync in the *same*
  task — never one without the other.
- Backfill before constraint (dedupe first, then unique index), in that order.

## Task 1.1 — Calendar-date validation everywhere (B25)

**Description:** `2026-13-40` passes the `^\d{4}-\d{2}-\d{2}$` regexes and
then explodes as a Postgres 500. Replace regex-only checks with a shared
`isoDate` zod validator that also verifies a real calendar date (round-trip
through `Date`). Apply in expenses, income, goals, local-sync, import,
backup schemas.

**Acceptance criteria:**
- [ ] Shared validator exported from one place (e.g. `lib/validation.ts`), used by all schemas above
- [ ] `2026-13-40`, `2026-02-30`, `2026-00-10` rejected with a field error, never a 500
- [ ] Valid leap date `2024-02-29` accepted

**Verification:** `pnpm test` (add cases to `__tests__/validation.test.ts`) + manual: submit expense with `2026-13-40` via server action → clean validation error.

**Files:** `lib/validation.ts` (new or existing home), `app/actions/{expenses,income,goals,local-sync}.ts`, `lib/backup/schema.ts`, `lib/import/normalize.ts`
**Scope:** M

## Task 1.2 — Foreign keys to `user` with cascade (B1)

**Description:** `expense.userId`, `budget.userId`, `income.userId`,
`goal.userId`, `household.ownerId`, `householdMember.userId` are plain text.
Deleting a user row (Better Auth admin path) orphans financial data forever.
Add `.references(() => user.id, { onDelete: 'cascade' })` (+ `expense.householdId → household.id, onDelete: 'set null'`).

**Acceptance criteria:**
- [ ] Migration adds all FKs; pre-check query proves **zero orphan rows exist** before adding (fix orphans first if any — log count, delete only rows whose user is gone and note it)
- [ ] Deleting a test user on the branch cascades their expenses/budgets/income/goals/memberships
- [ ] Deleting a household sets member expenses' `householdId` to null, rows survive

**Verification:** branch DB: `pnpm test` + manual cascade check with SQL counts before/after; `pnpm build`.
**Files:** `lib/db/schema.ts`, `scripts/migrations/001-fks.sql`, `scripts/migrate-money-os.js` (register step)
**Scope:** M · **Rollback:** drop the FK constraints (documented in header).

## Task 1.3 — Unique budget per (user, category, month) (B2)

**Description:** Duplicate budget rows each display the same category spent,
double-counting the overview. Add unique index `(userId, category, month)`;
make `addBudget` an upsert (`onConflictDoUpdate`, the pattern already used
for household budgets) instead of blind insert.

**Acceptance criteria:**
- [ ] Migration dedupes existing rows (keep newest `createdAt`, log removed count) then adds unique index
- [ ] `addBudget` twice for same category/month updates the limit, one row results
- [ ] Budget overview totals no longer double-count

**Verification:** `pnpm test` (extend `__tests__/budgets.test.ts`) + manual double-add check.
**Files:** `lib/db/schema.ts`, `app/actions/budgets.ts`, `scripts/migrations/002-budget-unique.sql`
**Scope:** M

## Task 1.4 — `getBudgets()` month-correct spent (B3)

**Description:** Without a `month` argument, spent is computed only for the
first budget's month and applied to every budget. Group the spent query per
budget month (single query, `GROUP BY category, month`) and join correctly.

**Acceptance criteria:**
- [ ] Budgets in two different months each show their own month's spent
- [ ] One aggregate query (no N+1, no per-budget loop query)

**Verification:** `pnpm test` + manual: seed two months, compare both cards.
**Files:** `app/actions/budgets.ts`
**Scope:** S

## Task 1.5 — Tombstone columns (foundation for Sprint 04, ≠ behavior yet)

**Description:** Add `deletedAt timestamptz` (nullable) to `expense` and
`budget`. This task adds columns + schema only; enforcement lands in Sprint 04
Task 4.1. Deletes still hard-delete until then — no behavior change.

**Acceptance criteria:**
- [ ] Columns exist, all reads unaffected (existing tests green unchanged)
- [ ] Migration is a no-op on re-apply

**Verification:** `pnpm test`, `pnpm build`, SQL `\d expense` shows column.
**Files:** `lib/db/schema.ts`, `scripts/migrations/003-tombstones.sql`
**Scope:** XS

## Task 1.6 — Index + query audit for hot paths

**Description:** Confirm indexes exist for every `where(userId, …)` hot path
(expenses by month/category, budgets by month, household expenses by
household+month — which Sprint 04 settlement aggregation will use). Add only
missing ones; document each with the query it serves.

**Acceptance criteria:**
- [ ] `EXPLAIN` on dashboard/reports/insights queries shows index scans, not seq scans, on a seeded branch DB (~1k rows is enough to prove the point)
- [ ] No index added without a named query

**Verification:** paste EXPLAIN outputs into the sprint report.
**Files:** `lib/db/schema.ts`, `scripts/migrations/004-indexes.sql`
**Scope:** S

## Checkpoint — Sprint 01

- [ ] All migrations apply cleanly twice on a Neon branch; rollback notes present
- [ ] `pnpm type-check && pnpm lint && pnpm test && pnpm build` all pass
- [ ] Orphan/dedupe counts logged in report (not silent)
- [ ] MASTER-CHECKLIST Sprint 01 ticked
