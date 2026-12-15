# FinTrack — Production Sprint Plan (Zero-Bills Launch)

> **Goal:** take FinTrack from "works, with known remaining bugs" to a
> **publishable production release with zero known bugs and ₹0/month
> infrastructure cost**, executed sprint-by-sprint by an AI agent (or human).
>
> **Honesty note (read first):** "Zero bugs" means *zero known bugs from the
> audit + a passing test/build/smoke gate* — no software can be proven
> bug-free. "Zero bills" means the app runs entirely inside free tiers
> (Vercel Hobby + Neon Free + Resend Free + DIGILOCKER-none) whose overage
> behavior is *pause/suspend, never bill* (verified Dec 2026, Sprint 00 §4).
> The plan stays inside those limits by design and adds usage alarms so you
> find out before a pause, not after.

## How to run these sprints

1. Open [`RUN-PROMPT.md`](./RUN-PROMPT.md), copy the prompt, paste it to your
   coding agent with the sprint number you want.
2. The agent executes **one sprint at a time**, in order. Sprints are
   dependency-ordered; do not skip ahead (Sprint 01 DB changes gate 04/05).
3. After each sprint, the agent must tick the sprint's **Checkpoint** section
   and report: files changed, tests run, results, anything left unverified.
4. Never merge a sprint that fails its checkpoint. Fix first, then proceed.

## Sprint index

| Sprint | File | Theme | Why it gates launch |
|--------|------|-------|---------------------|
| 00 | [00-baseline-audit.md](./00-baseline-audit.md) | Baseline audit + evidence | Records what was already fixed, what remains, production score |
| 01 | [01-db-integrity.md](./01-db-integrity.md) | DB integrity & migrations | FKs, unique constraints, tombstone columns — foundation for 04/05 |
| 02 | [02-auth-security.md](./02-auth-security.md) | Auth guard & security hardening | Server-side route protection, rate limits, upload/secret audit |
| 03 | [03-import-correctness.md](./03-import-correctness.md) | Import correctness | Real PDF parser, dedupe that keeps legitimate repeats, date-order |
| 04 | [04-sync-backup-correctness.md](./04-sync-backup-correctness.md) | Sync & backup correctness | No resurrection, no silent overwrite, atomic delete/restore |
| 05 | [05-billing-integrity.md](./05-billing-integrity.md) | Billing integrity | Race-proof limits, unguessable Pro code, stronger KDF |
| 06 | [06-ux-completeness.md](./06-ux-completeness.md) | UX completeness | Currency everywhere, onboarding reachable, household/recurring/SW fixes |
| 07 | [07-tests-ci-hardening.md](./07-tests-ci-hardening.md) | Tests & CI hardening | Coverage gates, E2E critical paths, CI must be green to merge |
| 08 | [08-zero-bills-deploy.md](./08-zero-bills-deploy.md) | Zero-bills production deployment | Free-tier config, env checklist, health check, usage alarms, rollback |
| 09 | [09-launch.md](./09-launch.md) | Launch & pilot | Smoke script, rollback drill, pilot runbook, release checklist |

Master tracker: [`MASTER-CHECKLIST.md`](./MASTER-CHECKLIST.md) — one checkbox
per task across all sprints. Tick there as you go.

## Rules for every sprint (non-negotiable)

1. **Read before writing.** Trace the real flow end-to-end; fix root causes in
   the shared function, not per-caller patches.
2. **Never weaken tests** to make a build pass. If a test encodes buggy
   behavior, stop and flag it — behavior changes need explicit approval.
3. **Minimal diff.** No new dependencies without justification. No drive-by
   refactors outside the sprint's file list.
4. **Verify with execution.** Every task lists its verification command.
   "Looks right" is not verification.
5. **Migrations are forward-only + documented** with a rollback note in the
   migration file header. Test against a Neon *branch*, never directly
   against the only production copy.
6. **Secrets never in code, logs, client bundles, or commits.** `.env.example`
   documents names only.
7. **One sprint = one PR** (or one commit series on `feat/money-os` →
   promote to `main` only at Sprint 09).

## Definition of Done (per sprint checkpoint)

- [ ] `pnpm type-check` clean
- [ ] `pnpm lint` clean
- [ ] `pnpm test` — all tests pass (count must not decrease)
- [ ] `pnpm build` succeeds
- [ ] Sprint's manual/acceptance checks performed and noted
- [ ] MASTER-CHECKLIST updated

## Definition of Done (final release, Sprint 09)

Above, plus: E2E critical paths green, fresh-clone setup from README works,
rollback drill performed, free-tier usage alarms configured, pilot runbook
ready. See Sprint 09 for the release checklist itself.

## Cost architecture (why ₹0 is realistic)

| Service | Tier | Cost behavior on overage | FinTrack usage |
|---------|------|--------------------------|----------------|
| Vercel | Hobby (free) | **Pauses feature, no bill** | Next.js hosting, 1 weekly cron, ≤100 GB transfer/mo |
| Neon Postgres | Free | **Suspends compute, no bill** | 1 project, ≤1 GB, scale-to-zero at idle |
| Resend | Free | Sends stop at quota, no bill | Weekly summary only, opt-in users only |
| Gemini | Off by default | ₹0 unless `GEMINI_API_KEY` set | Optional narration only |
| Better Auth / Drizzle / Dexie | OSS | — | No SaaS fee |

Full limit table + monitoring tasks: Sprint 08.
