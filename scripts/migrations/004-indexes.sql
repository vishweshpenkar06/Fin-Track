-- Sprint 01 / Task 1.6 — Composite index for household expense queries
-- (householdId + date range), used by household details/settlement (Sprint 04
-- aggregates over this). Existing indexes already cover (userId, date),
-- (userId, category), (userId, month), (userId, nextExpectedDate).
-- Rollback: DROP INDEX IF EXISTS expense_householdId_date_idx;

CREATE INDEX IF NOT EXISTS expense_householdId_date_idx
  ON expense ("householdId", date);
