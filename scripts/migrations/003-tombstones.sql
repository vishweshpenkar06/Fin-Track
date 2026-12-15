-- Sprint 01 / Task 1.5 — Soft-delete tombstone columns (enforced in Sprint 04).
-- Rollback: ALTER TABLE expense DROP COLUMN IF EXISTS "deletedAt";
--           ALTER TABLE budget  DROP COLUMN IF EXISTS "deletedAt";

ALTER TABLE expense ADD COLUMN IF NOT EXISTS "deletedAt" timestamp;
ALTER TABLE budget ADD COLUMN IF NOT EXISTS "deletedAt" timestamp;
