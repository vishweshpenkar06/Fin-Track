-- Sprint 01 / Task 1.3 — Unique budget per (userId, category, month).
-- Dedupes first (keeps the newest row per group, deletes the rest, logs count),
-- then adds the unique index. Idempotent apart from the one-time dedupe.
-- Rollback: DROP INDEX IF EXISTS budget_userId_category_month_unique;

DO $$
DECLARE n integer;
BEGIN
  DELETE FROM budget b
  USING (
    SELECT id, ROW_NUMBER() OVER (
      PARTITION BY "userId", category, month
      ORDER BY "createdAt" DESC, id DESC
    ) AS rn FROM budget
  ) ranked
  WHERE b.id = ranked.id AND ranked.rn > 1;
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'duplicate budgets removed: %', n;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS budget_userId_category_month_unique
  ON budget ("userId", category, month);
