# Sprint 08 — Zero-Bills Production Deployment

**Goal:** deploy to Vercel Hobby + Neon Free + Resend Free with every quota
understood, monitored, and impossible to accidentally bill. **Fixes:** B24
(ops half). **Depends on:** Sprint 07 (CI green). **Cost target: ₹0/month —
overage pauses/suspends on all three services, never charges (verified
Dec 2026; re-verify Task 8.1).**

## Task 8.1 — Re-verify free-tier terms (dated evidence)

**Description:** Limits change. Re-check official docs and record dated
numbers in this file's report: Vercel Hobby (transfer GB, function
invocations, cron granularity — Hobby cron is daily-or-coarser; our weekly
summary fits), Neon Free (CU-hours, storage/project, egress, suspend
behavior), Resend Free (emails/day+month, custom domain needs), Gemini
(keep key unset). If any term changed to billable overage, STOP and report —
the ₹0 strategy must be redesigned before deploying.

**Acceptance criteria:**
- [ ] Dated limit table in PR/report with source URLs
- [ ] Explicit confirmation: "overage pauses/suspends, does not bill" per service

**Verification:** doc links + quoted lines.
**Files:** this sprint's report (update `00-baseline-audit.md` §4 with new date)
**Scope:** XS

## Task 8.2 — Production config (Vercel + Neon + Resend)

**Description:** Configure for free tiers:
- **Vercel:** Hobby team, framework Next.js, env vars per Task 8.3 checklist,
  `vercel.json` cron = weekly only (`0 9 * * 1` — already), no paid add-ons
  (Analytics events within free allotment or disabled — decide by Task 8.1),
  image optimization already `unoptimized` (₹0, keep).
- **Neon:** single Free project, `DATABASE_URL` pooled string, scale-to-zero
  on (default), no read replicas, no extra branches beyond need, storage
  watch (1 GB/project cap). Apply Sprint 01 migrations **on a branch first**,
  smoke, then merge branch to main.
- **Resend:** verify sending domain (SPF/DKIM DNS) or use sandbox sender for
  pilot; quota-aware: weekly summary only, opt-in only (already enforced).

**Acceptance criteria:**
- [ ] Deployed URL serves `/`, `/login`, signup works, dashboard after onboarding
- [ ] Cron endpoint returns 503 without secret (Sprint pre-plan fix live), 401 with wrong secret, 200 with correct
- [ ] Neon compute shows scale-to-zero when idle; DB size recorded

**Verification:** deployed URL checks (HTTP + one manual browser flow with a test account); screenshots/numbers in report.
**Files:** `vercel.json`, `.env.example`, deployment docs in `docs/`
**Scope:** M (mostly ops clicks — agent guides, user may click)

## Task 8.3 — Env checklist + start-from-clean proof

**Description:** `lib/env.ts` (Sprint 02) defines required vars. Produce the
production env table (name, where to get it, required?, rotate procedure).
Prove fresh-clone: clean checkout → `cp .env.example .env.local` → fill →
`pnpm install && pnpm db:migrate:money-os && pnpm dev` → works. Fix README
setup section to match reality (migrations list incl. Sprint 01 files +
apply order).

**Acceptance criteria:**
- [ ] Env table complete; no undocumented required var
- [ ] Fresh-clone proof in report (commands + success), README accurate

**Verification:** clean-room run in a temp clone.
**Files:** `.env.example`, `README.md`, `scripts/migrate-money-os.js`
**Scope:** S

## Task 8.4 — Health endpoint + usage alarms (₹0 early-warning)

**Description:** Add `GET /api/health` (no auth): DB reachability (`SELECT 1`),
uptime, version/commit SHA from env. No secrets leaked. Then the alarms that
make ₹0 safe: Vercel usage notifications (team settings), Neon console
usage (bookmark + calendar reminder monthly), Resend quota page. Document
in `docs/RUNBOOK.md`: thresholds (Neon >0.7 GB, >70 CU-h/mo, Vercel >70 GB
transfer), what to do at each (archive old branches, reduce cron, pause
signups via env flag if ever needed).

**Acceptance criteria:**
- [ ] `/api/health` returns 200 healthy / 503 degraded correctly
- [ ] RUNBOOK.md exists with thresholds + actions + where each dashboard lives

**Verification:** curl health (up + DB-down simulated), RUNBOOK reviewed.
**Files:** `app/api/health/route.ts`, `docs/RUNBOOK.md`
**Scope:** S

## Task 8.5 — Rollback runbook + drill

**Description:** Vercel: previous deployment promote = rollback (/deployments
→ Promote). DB: Neon branch/point-in-time restore steps; migrations are
forward-only, so rollback = redeploy prior code + restore branch snapshot —
write the exact order. **Drill it**: deploy a no-op change, roll back, verify
app + data intact. Record timings.

**Acceptance criteria:**
- [ ] RUNBOOK rollback section executed once successfully (evidence in report)
- [ ] DB restore path tested on branch (not prod data)

**Verification:** drill evidence.
**Files:** `docs/RUNBOOK.md`
**Scope:** S

## Task 8.6 — Error visibility without paid SaaS

**Description:** No Sentry bill. Options in order: (1) Vercel function logs +
`/api/health`, (2) structured `console.error` with redaction (Sprint 02),
(3) optional self-hosted nothing. Decide: structured logs + RUNBOOK triage
steps is enough for pilot scale. Ensure `(app)/error.tsx` + root `error.tsx`
report errors visibly (already exist — verify they show useful UI, not blank).

**Acceptance criteria:**
- [ ] Forced error on staging shows error UI + log line with request context (no PII/secrets)
- [ ] Triage steps in RUNBOOK

**Verification:** manual forced-error check on deployed preview.
**Files:** `app/error.tsx`, `app/(app)/error.tsx`, `docs/RUNBOOK.md`
**Scope:** S

## Checkpoint — Sprint 08

- [ ] Deployed URL live on free tiers; cron verified end-to-end (test user opt-in receives OR no-send path logged)
- [ ] Health endpoint + alarms + rollback drill evidence attached
- [ ] Fresh-clone proof done; README setup accurate
- [ ] Projected monthly usage documented ≪ free quotas (numbers, not vibes)
- [ ] MASTER-CHECKLIST Sprint 08 ticked
