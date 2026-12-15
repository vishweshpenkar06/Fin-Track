-- Sprint 06 / Task 6.4 — recurring cluster identity + persistent dismissals.
-- New unique key: (userId, merchantPattern, frequency, amountBucket), where
-- amountBucket = round(averageAmount / 50) * 50 computed from existing rows.
-- Rollback (manual): drop new unique index, recreate old
-- recurring_series_userId_merchant_unique, drop columns. NOTE: legacy rows
-- collapsed by the old key are already lost; this migration cannot restore them.

ALTER TABLE recurring_series ADD COLUMN IF NOT EXISTS "amountBucket" integer NOT NULL DEFAULT 0;
ALTER TABLE recurring_series ADD COLUMN IF NOT EXISTS "dismissedAt" timestamp;

UPDATE recurring_series
SET "amountBucket" = (round("averageAmount" / 50) * 50)::int;

DO $$
DECLARE n integer;
BEGIN
  DELETE FROM recurring_series r
  USING (
    SELECT id, ROW_NUMBER() OVER (
      PARTITION BY "userId", "merchantPattern", frequency, "amountBucket"
      ORDER BY "updatedAt" DESC, id DESC
    ) AS rn FROM recurring_series
  ) ranked
  WHERE r.id = ranked.id AND ranked.rn > 1;
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'duplicate recurring series removed: %', n;
END $$;

DROP INDEX IF EXISTS recurring_series_userId_merchant_unique;
CREATE UNIQUE INDEX IF NOT EXISTS recurring_series_userid_pattern_freq_bucket_unique
  ON recurring_series ("userId", "merchantPattern", frequency, "amountBucket");
