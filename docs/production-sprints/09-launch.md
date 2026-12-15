# Sprint 09 — Launch & Pilot

**Goal:** promote `feat/money-os` → `main`, pass the final release gate,
publish, and run a safe 20-user pilot (see `../PILOT.md`) at ₹0.
**Depends on:** Sprints 01–08 all checkpointed. **Nothing ships if any
checkpoint is unticked.**

## Task 9.1 — Final release gate (the checklist is the product)

**Description:** Run in order, attach evidence for each:
1. Fresh checkout of the release commit.
2. `pnpm install --frozen-lockfile`
3. `pnpm type-check` → clean
4. `pnpm lint` → clean
5. `pnpm test` → all pass, count ≥ Sprint 07 count
6. `pnpm test:e2e` (critical) → pass
7. `pnpm build` with placeholder env → pass
8. Migrations 001–005 applied to a **branch copy** of prod → app boots → merge branch
9. Manual smoke (below) on the deployed URL with a **throwaway test account**

**Acceptance criteria:** all 9 green with output pasted in the release PR/commit. Any red = stop, fix, restart gate from step 1.

**Smoke script (manual, ~15 min):** sign up → onboarding (currency=₹) →
add expense/budget/income → edit expense payment method → import CSV fixture
(totals reconcile) → re-import (0 new) → household create+invite second test
user → settlement totals sum → recurring scan → encrypted backup export →
wipe test data → restore → values match → delete-all → empty states correct
→ logout → logged-out route redirect → login again clean.

## Task 9.2 — Promote branch & publish

**Description:** Merge `feat/money-os` → `main` (squash or merge per repo
history — match existing style), tag `v1.0.0`, GitHub release notes from
Sprint 00 §2/§3 (fixed vs. sprint-fixed). Update README: screenshots
(actual, post-06 currency rendering), accurate setup (migrations + order),
accurate free-tier architecture note, remove stale "20 ESLint warnings" /
placeholder badges if untrue.

**Acceptance criteria:**
- [ ] `main` builds/deploys from tag; deployed URL = release commit (verify via `/api/health` SHA)
- [ ] README claims all verified true (setup commands actually run — Sprint 08 proof)

## Task 9.3 — Pilot ops (20 users, ₹0)

**Description:** Execute `../PILOT.md` adapted: invite-only pilot codes
(Sprint 05 hardened), weekly check of Neon storage/CU + Vercel transfer +
Resend quota against RUNBOOK thresholds, feedback intake (simple form/link —
no paid tooling), bug triage rule: severity-1 (data loss/auth) → hotfix
sprint-style (test first, minimal fix, redeploy, rollback-ready); severity-2 →
batch into next sprint. Public signup stays open only while quotas ≪ limits;
otherwise pilot-code gate (document the env-flag procedure in RUNBOOK).

**Acceptance criteria:**
- [ ] Pilot cohort onboarded; usage numbers week 1 recorded vs quotas
- [ ] At least one backup/restore round-trip done by a real pilot user (with consent/test data)

## Task 9.4 — Post-launch hardening backlog (explicitly NOT launch blockers)

**Description:** Record as GitHub issues (not plans): CSP if deferred in
Sprint 02; tombstone purge cron (90-day) when user count justifies it;
household expense pagination; `Expense` receipt storage review; i18n beyond
currency symbols; accessibility pass (labels/focus) — score it, don't gold-plate.

**Acceptance criteria:** issues created with links in release notes.

## Task 9.5 — Production audit re-score

**Description:** Re-run the Sprint 00 production-audit lenses against the
live deployment. Target ≥85 ("Strong") with evidence; anything <85 must have
accepted-risk notes signed by the owner (you). Update
`00-baseline-audit.md` with a dated addendum — never rewrite history.

**Acceptance criteria:**
- [ ] Dated re-score in docs with evidence checked/missing lists
- [ ] Remaining risks either fixed or explicitly accepted in writing

## Checkpoint — Sprint 09 (release)

- [ ] Release gate 9.1 fully green with evidence
- [ ] Live URL = tagged release; smoke passed on prod with test account (cleaned up after)
- [ ] Pilot running inside free quotas; RUNBOOK thresholds monitored
- [ ] MASTER-CHECKLIST 100% ticked or every unticked item has a written waiver

**Post-launch rule:** any future change re-enters at Sprint 07's gate
(tests + CI + build). The plan folder stays as the permanent record — append
dated addenda, don't rewrite closed sprints.
