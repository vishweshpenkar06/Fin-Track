# MASTER-CHECKLIST — FinTrack Production Sprints

> Tick a box only when its task's verification actually ran green. One unticked box at Sprint 09 = written waiver required (see 09-launch.md).

Progress: update the count line after each sprint checkpoint.

- [ ] Sprint 00 read (baseline understood, pre-plan fixes NOT redone)

## 01-db-integrity
- [x] Task 1.1 — Calendar-date validation everywhere (B25)
- [x] Task 1.2 — Foreign keys to `user` with cascade (B1)
- [x] Task 1.3 — Unique budget per (user, category, month) (B2)
- [x] Task 1.4 — `getBudgets()` month-correct spent (B3)
- [x] Task 1.5 — Tombstone columns (foundation for Sprint 04, ≠ behavior yet)
- [x] Task 1.6 — Index + query audit for hot paths
- [x] **Checkpoint: 01-db-integrity** — Sprint 01

## 02-auth-security
- [x] Task 2.1 — Server-side guard for `(app)/*`
- [x] Task 2.2 — Rate limiting on abuse surfaces
- [x] Task 2.3 — Fail-fast env validation at boot
- [x] Task 2.4 — Upload & payload limits audit
- [x] Task 2.5 — Secrets & client-exposure audit
- [x] Task 2.6 — Security headers verify + CSP decision
- [x] **Checkpoint: 02-auth-security** — Sprint 02

## 03-import-correctness
- [x] Task 3.1 — Real PDF line parser (B6)
- [x] Task 3.2 — Dedupe that keeps legitimate repeats (B7)
- [x] Task 3.3 — Date-order handling (B8)
- [x] Task 3.4 — Decimal-comma amounts (B9)
- [x] Task 3.5 — Import preview integrity (totals cross-check)
- [x] **Checkpoint: 03-import-correctness** — Sprint 03

## 04-sync-backup-correctness
- [x] Task 4.1 — Tombstone enforcement in local-sync (B10)
- [x] Task 4.2 — Atomic local write + enqueue (B11)
- [x] Task 4.3 — Skipped-item visibility (no silent wedges)
- [x] Task 4.4 — Backup restore: LWW + transactional (B12)
- [x] Task 4.5 — Export/backup completeness (B13)
- [x] Task 4.6 — Atomic, ownership-safe delete-all (B14)
- [x] **Checkpoint: 04-sync-backup-correctness** — Sprint 04

## 05-billing-integrity
- [x] Task 5.1 — Race-proof transaction/account limits (B15)
- [x] Task 5.2 — Pro upgrade code hardening (B16)
- [x] Task 5.3 — Backup KDF upgrade + envelope validation (B17)
- [x] Task 5.4 — Usage counters integrity (display = enforcement)
- [x] **Checkpoint: 05-billing-integrity** — Sprint 05

## 06-ux-completeness
- [x] Task 6.1 — One currency formatter everywhere (B18)
- [x] Task 6.2 — Onboarding reachable + honest (B19)
- [x] Task 6.3 — Household invite/switcher/month fixes (B20)
- [x] Task 6.4 — Recurring: cluster key + persistent dismiss (B21)
- [x] Task 6.5 — Service worker lifecycle (B22)
- [x] Task 6.6 — Reports race + forecast month-filling (B23)
- [x] Task 6.7 — Empty/error states sweep
- [x] **Checkpoint: 06-ux-completeness** — Sprint 06

## 07-tests-ci-hardening
- [ ] Task 7.1 — Regression suite for every pre-plan + sprint fix
- [ ] Task 7.2 — Coverage gate
- [ ] Task 7.3 — E2E critical paths
- [ ] Task 7.4 — CI gates & dependabot
- [ ] Task 7.5 — Performance & bundle budgets
- [ ] Task 7.6 — Deterministic seeds & test data hygiene
- [ ] **Checkpoint: 07-tests-ci-hardening** — Sprint 07

## 08-zero-bills-deploy
- [ ] Task 8.1 — Re-verify free-tier terms (dated evidence)
- [ ] Task 8.2 — Production config (Vercel + Neon + Resend)
- [ ] Task 8.3 — Env checklist + start-from-clean proof
- [ ] Task 8.4 — Health endpoint + usage alarms (₹0 early-warning)
- [ ] Task 8.5 — Rollback runbook + drill
- [ ] Task 8.6 — Error visibility without paid SaaS
- [ ] **Checkpoint: 08-zero-bills-deploy** — Sprint 08

## 09-launch
- [ ] Task 9.1 — Final release gate (the checklist is the product)
- [ ] Task 9.2 — Promote branch & publish
- [ ] Task 9.3 — Pilot ops (20 users, ₹0)
- [ ] Task 9.4 — Post-launch hardening backlog (explicitly NOT launch blockers)
- [ ] Task 9.5 — Production audit re-score
- [ ] **Checkpoint: 09-launch** — Sprint 09 (release)

**Total tasks: 51** (plus 9 sprint checkpoints + Sprint 00 read)
