# Sprint 00 — Baseline Audit (evidence snapshot)

**Purpose:** freeze the truth about the codebase *before* the fix sprints, so
no sprint re-does finished work and every remaining bug has a home sprint.
**This sprint has no code tasks** — it is the reference every later sprint
checks against. (Skills used: `production-audit`, `planning-and-task-breakdown`.)

## 1. Production score at baseline

**Production audit: 68/100, risky** — capped at 69 because there was no
documented rollback path and no server-side route guard; raised after the
pre-plan fix pass (below) but **not yet launchable** until Sprints 01–09 pass.

| Lens | Score driver |
|------|--------------|
| Security/auth | Actions are all user-scoped ✅; no `(app)` server guard, no rate limits ❌ → Sprint 02 |
| Data integrity | No FKs to `user`, no unique budget constraint ❌ → Sprint 01 |
| Reliability | Sync/backup had silent data-loss paths ❌ → Sprint 04 |
| Ops | Build failed without env (fixed), no health check, no rollback doc ❌ → Sprint 08 |

## 2. Already fixed (pre-plan fix pass — do NOT redo)

Verified by execution at fix time: `tsc` clean, `eslint` clean, **193/193
vitest tests pass**, `next build` passes with only `BETTER_AUTH_SECRET` set.

- DB import no longer throws (build passes without `DATABASE_URL`) — `lib/db/index.ts`
- Cron auth fails closed when `CRON_SECRET` unset; weekly-summary pref match is jsonb containment — `app/api/cron/weekly-summary/route.ts`, `.../test/route.ts`
- Insights no longer exclude the last day of the month (`lt`→`lte`) — `app/actions/insights.ts`
- Import parser: `500.00Cr` parses; negative debit = income reversal — `lib/import/normalize.ts`
- Local today instead of UTC in insights/recurring; dead `/income` link → `/dashboard` — `lib/ai/insight-rules.ts`, `lib/ai/recurring.ts`
- Household weights: owner-only + must be > 0 — `app/actions/household.ts`; settlement sums exactly (largest-remainder cents) — `lib/household/settle.ts`
- Goal amounts rounded at write + on backup export; backup schema rejects negative/zero; `importHash`/`householdId` preserved — `app/actions/goals.ts`, `app/actions/backup.ts`, `lib/backup/schema.ts`
- Sync: per-item results (skipped items no longer silently deleted), 500-chunking, per-item validation, positive amounts, future-timestamp clamp — `app/actions/local-sync.ts`, `lib/local/local-first.ts`
- Settings delete + both logout paths clear local-first data; notification toggle rolls back — `app/(app)/settings/page.tsx`, `app/(app)/layout.tsx`
- Billing bypasses closed: expense edit checks account limit; transaction count includes income; `addIncome` asserts limit — `app/actions/expenses.ts`, `income.ts`, `lib/billing/usage.ts`
- Auth/Google submit buttons can't stick on spinner; errors surfaced — `components/auth-form.tsx`, `components/google-sign-in.tsx`; Google provider only registered with real credentials — `lib/auth.ts`
- Expenses/Budgets/Goals surface save/load errors + client amount guards; Billing unreachable-error fixed — `app/(app)/{expenses,budgets,goals,billing}/page.tsx`
- Command palette "Add Expense" opens the form (`?new=1`); anomaly detection O(n²)→O(n) — `components/command-palette.tsx`, `app/(app)/expenses/page.tsx`, `lib/ai/predictor.ts`
- PWA icons 192/512 generated; `sw.js` served `no-cache`; theme `system` first-paint fixed — `public/icon-*.png`, `next.config.mjs`, `app/layout.tsx`

## 3. Remaining known bugs → home sprint

| # | Bug (evidence) | Sprint |
|---|---------------|--------|
| B1 | `expense/budget/income/goal.userId`, `household.ownerId`, `householdMember.userId`, `expense.householdId` have no FK — orphaned rows if a user is deleted (`lib/db/schema.ts`) | 01 |
| B2 | No unique `(userId, category, month)` on budget → duplicate budgets double-count (`lib/db/schema.ts`, `app/actions/budgets.ts`) | 01 |
| B3 | `getBudgets()` without month applies first budget's spent to all months (`app/actions/budgets.ts`) | 01 |
| B4 | No server auth guard for `(app)/*`; no middleware; unauthenticated users see app shell + leftover local data (`app/(app)/layout.tsx`) | 02 |
| B5 | No rate limiting anywhere (Pro code guessing, cron, auth) (`app/actions/billing.ts`, auth routes) | 02, 05 |
| B6 | PDF statements fed to CSV parser — typical bank PDFs misparse/silently truncate (`lib/import/pdf.ts`, `app/actions/import.ts`) | 03 |
| B7 | Import dedupe drops legitimate identical same-day transactions; ignores running balance/ref (`lib/import/dedupe.ts`) | 03 |
| B8 | Numeric dates always day-first; US format silently wrong/rejected (`lib/import/normalize.ts`) | 03 |
| B9 | Decimal-comma amounts (`123,45`) parsed as `12345` (`lib/import/normalize.ts`) | 03 |
| B10 | Deleted records resurrect from stale offline upserts — no tombstones (`app/actions/local-sync.ts`) | 04 |
| B11 | Local write + queue enqueue not atomic — crash between loses the mutation (`lib/local/local-first.ts`) | 04 |
| B12 | Backup restore overwrites newer data (no LWW check), non-transactional, fabricates `updatedAt=now` for missing timestamps (`app/actions/backup.ts`) | 04 |
| B13 | Export/backup omit goals' households, category rules, prefs; Settings "export all" omits goals/households/rules (`app/(app)/settings/page.tsx`, `lib/backup/schema.ts`) | 04 |
| B14 | `deleteAllUserData` non-atomic; nulls `householdId` on *other members'* expenses (`app/actions/settings.ts`) | 04 |
| B15 | Billing limits check-then-insert race (TOCTOU) (`lib/billing/usage.ts`) | 05 |
| B16 | Pro upgrade code: plain `===`, short/guessable pilot fallback (`app/actions/billing.ts`) | 05 |
| B17 | Backup PBKDF2 210k iterations (OWASP now 600k); envelope salt/IV lengths unvalidated (`lib/crypto/backup.ts`) | 05 |
| B18 | Chosen currency never used; pages hardcode `$` and `₹` inconsistently (`app/onboarding/page.tsx`, all `(app)` pages) | 06 |
| B19 | Onboarding unreachable (sign-ups go to `/dashboard`); currency-save failures swallowed (same files) | 06 |
| B20 | Household: invite lands on wrong household; switcher no-op on page; month input clearable to broken state (`app/(app)/household/page.tsx`, `components/household-switcher.tsx`) | 06 |
| B21 | Recurring: distinct amount clusters overwrite each other on `(userId, merchantPattern)` unique key; dismissals don't persist (`lib/ai/recurring-store.ts`, `app/actions/recurring.ts`) | 06 |
| B22 | SW: enable doesn't register, disable doesn't unregister, old caches never purged (`components/local-first-provider.tsx`, `public/sw.js`, `app/(app)/privacy/page.tsx`) | 06 |
| B23 | Reports period race (stale response overwrites); forecast treats missing months as consecutive (`app/(app)/reports/page.tsx`, `lib/ai/predictor.ts`, `lib/ai/insight-rules.ts`) | 06 |
| B24 | No health endpoint, no rollback runbook, no usage alarms; CI/E2E thin (`e2e/`, `.github/`) | 07, 08 |
| B25 | Date regexes accept impossible dates (`2026-13-40`) → Postgres 500, in expenses/income/goals schemas | 01 |

## 4. Zero-bills facts (verified Dec 2026 — re-verify in Sprint 08, Task 1)

- **Vercel Hobby ($0):** no billing cycle; overage **pauses** the feature
  until reset — it does not charge. 100 GB Fast Data Transfer/mo,
  1M function invocations/mo, cron included (Hobby cron = daily granularity
  ⇒ weekly summary cron is fine, sub-daily is not). Max function duration 300 s.
- **Neon Free ($0):** 100 CU-hours/project/mo, 1 GB storage/project,
  5 GB egress/project/mo, scale-to-zero after 5 min idle. Overage
  **suspends compute / blocks writes — never bills**. Paused compute still
  counts toward the 1 GB storage cap.
- **Resend Free ($0):** limited monthly email quota; FinTrack sends only to
  opt-in users, once weekly. Verify current quota in Sprint 08.
- **Gemini:** keep `GEMINI_API_KEY` unset in production (core insights are
  deterministic, zero-cost by design).

**Implication:** staying at ₹0 is an *operational discipline* problem
(quotas, alarms, cron-once-weekly), not a spending problem. Sprint 08 owns it.

## 5. Evidence checked

`package.json` scripts; `lib/db/schema.ts` (Serena symbol overview);
`app/actions/*`, `app/api/cron/*`, `lib/ai/*`, `lib/import/*`,
`lib/local/*`, `lib/billing/*`, `(app)` pages; `npx tsc/eslint/vitest/next build`
runs; Vercel + Neon official plan/limit docs (web, Dec 2026).

**Evidence missing (Sprint 08 must supply):** a real deployed URL smoke
test, Resend current quota, Lighthouse budgets on real hardware.
