# Sprint 07 — Tests & CI Hardening

**Goal:** "zero known bugs" becomes *enforced*: every fix from Sprints 01–06
has a regression test, CI gates merges, and coverage gaps that hide bugs are
closed. **Fixes:** B24 (test half). **Depends on:** Sprints 01–06 (tests
written against fixed behavior; writing them earlier would encode bugs).

## Task 7.1 — Regression suite for every pre-plan + sprint fix

**Description:** Audit test coverage against the bug list in
[00-baseline-audit.md](./00-baseline-audit.md) §3 plus the pre-plan fixes §2.
For each bug with no test, add one named like the bug:
`__tests__/regression-*.test.ts` or extend the owning suite. Priority order:
cron fail-closed, insights last-day, household weight authorization,
settlement cent-sum, sync skip-retention + tombstone, restore LWW/rollback,
backup round-trip + KDF envelope, billing concurrency, PDF fixtures,
dedupe multiset, currency formatter, recurring dismiss persistence.

**Acceptance criteria:**
- [ ] Every §2/§3 bug maps to ≥1 test name in the PR description (table)
- [ ] Deliberately reverting one fix (spot-check 2) makes its test fail — prove tests bite

**Verification:** `pnpm test` full run; spot-revert evidence in report.
**Files:** `__tests__/*`
**Scope:** L (parallelizable by subsystem across sessions)

## Task 7.2 — Coverage gate

**Description:** Run `pnpm test:coverage`, set realistic per-directory
thresholds in `vitest.config.ts` (start from current numbers, ratchet up —
never gate below current). Focus threshold pressure on `lib/ai`, `lib/import`,
`lib/local`, `lib/billing`, `app/actions` (money paths), not UI cosmetics.

**Acceptance criteria:**
- [ ] Coverage report committed to PR description (HTML summary numbers)
- [ ] CI (Task 7.4) fails if coverage drops below baseline

**Verification:** local coverage run + CI run showing gate.
**Files:** `vitest.config.ts`
**Scope:** S

## Task 7.3 — E2E critical paths

**Description:** Existing `e2e/auth-flow.spec.ts` covers signup→expense→logout
basics. Add Playwright paths for launch-critical journeys against the dev
server with a test DB/branch: (1) logged-out redirect for each `(app)` route
(Sprint 02), (2) onboarding fresh-signup flow incl. currency (06), (3) import
fixture → totals shown → rows present (03), (4) billing limit hit → friendly
error (05), (5) local-first offline add → online flush → server row (04).
Keep suite fast (<3 min); tag `@critical` for the merge gate subset.

**Acceptance criteria:**
- [ ] All 5 paths green locally; `@critical` subset green in CI
- [ ] No test depends on real email/payment/Gemini (mock or disable)

**Verification:** `pnpm test:e2e` output in report.
**Files:** `e2e/*.spec.ts`, `playwright.config.ts`
**Scope:** L

## Task 7.4 — CI gates & dependabot

**Description:** `.github/workflows/ci.yml`: type-check → lint → unit →
coverage gate → build (with dummy env proving the no-`DATABASE_URL` build) →
E2E critical. Enable Dependabot (config exists? add `.github/dependabot.yml`
for npm weekly, grouped minor/patch). Branch protection note: require CI on
`main` (document clicks for repo owner — agent can't set protection via code).

**Acceptance criteria:**
- [ ] PR with a deliberate type error fails CI red (prove once, then revert)
- [ ] Dependabot PRs arrive grouped, not 30 singles

**Verification:** CI run URLs in report.
**Files:** `.github/workflows/ci.yml`, `.github/dependabot.yml` (new)
**Scope:** S

## Task 7.5 — Performance & bundle budgets

**Description:** Production perf is a ₹0 lever (fewer function-seconds = more
headroom). Measure: `next build` bundle sizes per route; add `@next/bundle-analyzer`
only as a devDep if needed to find bloat (otherwise build output suffices —
justify). Fix top offenders (likely Recharts/unpdf lazy-load candidates):
dynamic-import heavy client libs, verify first-load JS per route. Add a
simple budget script that fails CI if a route's First Load JS grows >10%.

**Acceptance criteria:**
- [ ] Before/after First-Load-JS table per route in report
- [ ] Budget check runs in CI

**Verification:** two build outputs compared.
**Files:** `next.config.mjs`, `.github/workflows/ci.yml`, page files touched by dynamic imports
**Scope:** M

## Task 7.6 — Deterministic seeds & test data hygiene

**Description:** Tests must not depend on wall-clock month boundaries or
machine timezone (several Hari-qua bugs were TZ-shaped). Audit suites for
`new Date()` assumptions; pin clocks (vitest fake timers / explicit `today`
params — the libs already accept `today`), set `TZ` in CI. Fixtures live in
`__tests__/fixtures/` with a README of what each file represents.

**Acceptance criteria:**
- [ ] Suite passes with `TZ=Asia/Kolkata` and `TZ=UTC` and on the 1st/31st (fake-clock proof)
- [ ] No test writes to a real DB/service

**Verification:** two TZ runs in report.
**Files:** `vitest.config.ts`, `vitest.setup.ts`, `__tests__/*`
**Scope:** M

## Checkpoint — Sprint 07

- [ ] Bug→test mapping table complete; spot-revert proof attached
- [ ] CI green incl. coverage gate + E2E critical; deliberate-failure proof done
- [ ] `pnpm test:e2e` critical paths pass
- [ ] MASTER-CHECKLIST Sprint 07 ticked
