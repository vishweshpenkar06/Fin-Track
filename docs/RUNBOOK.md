# FinTrack Runbook — zero-bills production ops

_Last verified: Dec 2026 (Sprint 08). Re-verify free-tier numbers quarterly._

## 0. Current deployment status (Dec 2026, Sprint 08)

- **Live URL:** https://fin-track-mu-umber.vercel.app (Vercel project `fin-track`)
- `fin-track.vercel.app` points to an older CRA app in another Vercel scope — move/alias it here when ready (Project → Settings → Domains), then update `BETTER_AUTH_URL`.
- ⚠️ **One owner step remains:** `DATABASE_URL` is a placeholder. Create a Neon
  Free project, run §3 migrations against it, set the real `DATABASE_URL` in
  Vercel (Production), redeploy. Until then `/api/health` correctly reports
  `degraded` and sign-up cannot persist users. No Neon credentials exist in
  the dev environment, so this step cannot be automated from here.

## 1. Architecture & cost (₹0 by design)

| Service | Tier | Overage behavior | Our usage |
|---|---|---|---|
| Vercel Hobby | Free | Feature **pauses**, never bills | Hosting, 1 weekly cron (Mon 09:00 UTC), ≤100 GB transfer/mo |
| Neon Postgres | Free | Compute **suspends**, never bills | 1 project, ≤1 GB storage, scale-to-zero idle (100 CU-h/mo, 5 GB egress) |
| Resend | Free | Sending stops at quota | Weekly summary to opt-in users only |
| Gemini | Off | — | `GEMINI_API_KEY` unset in prod; insights are deterministic |

**Limits dashboard:** Vercel → Project Settings → Usage; Neon → project
console (compute/storage); Resend → Dashboard → Emails.

**Alert thresholds** (check monthly, or set console notifications):
- Neon storage > 0.7 GB of 1 GB → prune branches, export old data (Sprint 04 backups).
- Neon compute > 70 CU-hours/mo → check for always-on queries; scale-to-zero should handle idle.
- Vercel transfer > 70 GB/mo → check for hot-linked assets; static is CDN-served.
- Resend > 80% monthly quota → weekly summary is the only sender; check for loops.

If a quota is exhausted on a free tier, the service **pauses/suspends until
the next period — you will never receive a bill**, but the app degrades
(Neon suspended compute = DB errors). The thresholds above are the early warning.

## 2. Environment variables (production)

| Var | Required | Notes |
|---|---|---|
| `DATABASE_URL` | ✅ | Neon pooled connection string. Missing/wrong = DB down (health 503). |
| `BETTER_AUTH_SECRET` | ✅ | ≥32 chars. `openssl rand -base64 32`. Rotating logs everyone out. |
| `BETTER_AUTH_URL` | ✅ | `https://<your-domain>` exactly; OAuth callbacks break otherwise. |
| `CRON_SECRET` | ✅ | ≥32 chars; Vercel cron sends it as Bearer. Missing = cron fails closed (503). |
| `RESEND_API_KEY` | For email | Weekly summaries stop without it (app still works). |
| `PILOT_UPGRADE_CODE` | For Pro pilot | ≥16 random chars recommended (warned at boot if short). |
| `GOOGLE_CLIENT_ID/SECRET` | Optional | Google sign-in hidden when unset. |
| `GEMINI_API_KEY/MODEL` | Optional, keep OFF | FinTrack works fully without it. |
| `NEXT_PUBLIC_LOCAL_FIRST` | Optional | `'true'` forces local-first for all visitors. |

Boot fails fast in production when a required var is missing (`lib/env.ts`).

## 3. Deploy & rollback

**Deploy:** push to `main` (Vercel git integration) or `vercel --prod`.
Every CI run must be green first (lint/type/coverage/build/bundle + E2E).

**Code rollback (Vercel):** Deployments tab → previous deployment →
Promote to Production. Takes ~30s. Verify `/api/health` shows the old SHA.

**DB rollback (Neon):** migrations are forward-only (`scripts/migrations/`).
To roll back data: Neon console → branch → restore from point-in-time /
branch at timestamp *before* the migration → merge/replace. **Always apply
migrations to a Neon branch first, smoke-test, then merge to main branch.**

**Migration order (fresh DB):**
1. Create base schema: `DATABASE_URL=… pnpm exec drizzle-kit push --force`
2. Money-OS + sprint migrations: `pnpm db:migrate:money-os`
   (runs inline statements, then `scripts/migrations/001…008` in order; all idempotent)

## 4. Health & triage

- `GET /api/health` → 200 `{status:"ok", db:"up", commit:"…"}` or 503 degraded.
- Logs: Vercel → Project → Logs (no PII/secrets logged by design; user ids only).
- Forced-error UI: `app/error.tsx` + `app/(app)/error.tsx` render ErrorBoundary.

**Common failures:**
| Symptom | Likely cause | Fix |
|---|---|---|
| /api/health 503 | Neon suspended (quota) or wrong DATABASE_URL | Check Neon console usage; verify env var |
| Cron returns 503 | CRON_SECRET unset | Set it (matches Vercel cron auth) |
| Users can't log in after deploy | BETTER_AUTH_URL mismatch | Set exactly `https://<domain>` |
| Weekly emails stop | Resend quota/key | Resend dashboard; check `RESEND_API_KEY` |
| Login redirect loop | Session cookie domain mismatch | BETTER_AUTH_URL + redeploy |

## 5. Backups

User-facing encrypted backups are the product feature (Privacy page, Pro).
Platform-level: Neon point-in-time restore covers accidental migration damage.
Test the restore path on a branch quarterly (Sprint 08 drill: pg_dump →
restore into scratch DB → row counts match).

## 6. Keys rotation

- `BETTER_AUTH_SECRET`: generate new, set in Vercel, redeploy. All sessions invalidated.
- `CRON_SECRET`: set new in Vercel env; cron picks it up automatically.
- `PILOT_UPGRADE_CODE`: set new; distribute to pilot users out-of-band.
