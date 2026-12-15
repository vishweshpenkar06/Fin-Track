-- Sprint 02 / Task 2.2 — DB-backed rate-limit counters.
-- Rollback: DROP TABLE IF EXISTS rate_limit;

CREATE TABLE IF NOT EXISTS rate_limit (
  key text PRIMARY KEY,
  "windowStart" bigint NOT NULL,
  count integer NOT NULL DEFAULT 0,
  "updatedAt" timestamp NOT NULL DEFAULT NOW()
);
