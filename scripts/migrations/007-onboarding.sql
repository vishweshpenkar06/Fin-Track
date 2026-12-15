-- Sprint 06 / Task 6.2 — onboarding completion flag.
-- Rollback: ALTER TABLE "user" DROP COLUMN IF EXISTS "onboardingCompleted";

ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "onboardingCompleted" boolean NOT NULL DEFAULT false;
