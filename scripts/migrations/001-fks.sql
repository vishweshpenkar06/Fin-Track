-- Sprint 01 / Task 1.2 — Foreign keys to "user" (and expense.householdId).
-- Purpose: deleting a user cascades their financial rows instead of orphaning them.
-- Idempotent: safe to re-run (orphan cleanup is a no-op once clean; constraints guarded).
-- Rollback: drop the named constraints (see bottom). Data deleted by the orphan
-- cleanup is NOT recoverable from this migration — take a Neon branch first.

DO $$
DECLARE n integer;
BEGIN
  DELETE FROM expense WHERE "userId" NOT IN (SELECT id FROM "user"); GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'orphan expenses deleted: %', n;
  DELETE FROM budget WHERE "userId" NOT IN (SELECT id FROM "user"); GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'orphan budgets deleted: %', n;
  DELETE FROM income WHERE "userId" NOT IN (SELECT id FROM "user"); GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'orphan income deleted: %', n;
  DELETE FROM goal WHERE "userId" NOT IN (SELECT id FROM "user"); GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'orphan goals deleted: %', n;
  DELETE FROM category_rule WHERE "userId" NOT IN (SELECT id FROM "user"); GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'orphan category rules deleted: %', n;
  DELETE FROM recurring_series WHERE "userId" NOT IN (SELECT id FROM "user"); GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'orphan recurring series deleted: %', n;
  DELETE FROM household_member WHERE "userId" NOT IN (SELECT id FROM "user"); GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'orphan household members deleted: %', n;
  DELETE FROM household WHERE "ownerId" NOT IN (SELECT id FROM "user"); GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'orphan households deleted: %', n;
  UPDATE expense SET "householdId" = NULL
   WHERE "householdId" IS NOT NULL AND "householdId" NOT IN (SELECT id FROM household);
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'expenses with dangling householdId nulled: %', n;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expense_userId_fk') THEN
    ALTER TABLE expense ADD CONSTRAINT "expense_userId_fk" FOREIGN KEY ("userId") REFERENCES "user"(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'budget_userId_fk') THEN
    ALTER TABLE budget ADD CONSTRAINT "budget_userId_fk" FOREIGN KEY ("userId") REFERENCES "user"(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'income_userId_fk') THEN
    ALTER TABLE income ADD CONSTRAINT "income_userId_fk" FOREIGN KEY ("userId") REFERENCES "user"(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'goal_userId_fk') THEN
    ALTER TABLE goal ADD CONSTRAINT "goal_userId_fk" FOREIGN KEY ("userId") REFERENCES "user"(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'category_rule_userId_fk') THEN
    ALTER TABLE category_rule ADD CONSTRAINT "category_rule_userId_fk" FOREIGN KEY ("userId") REFERENCES "user"(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'recurring_series_userId_fk') THEN
    ALTER TABLE recurring_series ADD CONSTRAINT "recurring_series_userId_fk" FOREIGN KEY ("userId") REFERENCES "user"(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'household_ownerId_fk') THEN
    ALTER TABLE household ADD CONSTRAINT "household_ownerId_fk" FOREIGN KEY ("ownerId") REFERENCES "user"(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'household_member_userId_fk') THEN
    ALTER TABLE household_member ADD CONSTRAINT "household_member_userId_fk" FOREIGN KEY ("userId") REFERENCES "user"(id) ON DELETE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'expense_householdId_fk') THEN
    ALTER TABLE expense ADD CONSTRAINT "expense_householdId_fk" FOREIGN KEY ("householdId") REFERENCES household(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Rollback (manual, if ever needed):
-- ALTER TABLE expense DROP CONSTRAINT "expense_userId_fk", DROP CONSTRAINT "expense_householdId_fk";
-- ALTER TABLE budget DROP CONSTRAINT "budget_userId_fk";
-- ALTER TABLE income DROP CONSTRAINT "income_userId_fk";
-- ALTER TABLE goal DROP CONSTRAINT "goal_userId_fk";
-- ALTER TABLE category_rule DROP CONSTRAINT "category_rule_userId_fk";
-- ALTER TABLE recurring_series DROP CONSTRAINT "recurring_series_userId_fk";
-- ALTER TABLE household DROP CONSTRAINT "household_ownerId_fk";
-- ALTER TABLE household_member DROP CONSTRAINT "household_member_userId_fk";
