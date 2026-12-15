# Security notes (Sprint 02 audit, Dec 2026)

## Auth model
- Every server action calls `getUserId()` (throws when unauthenticated) and
  scopes all queries by `userId`. No IDOR found in the Sprint 00 audit.
- `(app)/*` is now additionally guarded server-side (`app/(app)/layout.tsx`
  redirects to `/login` without a session) — defense in depth.
- Sessions: Better Auth, DB-backed, 7-day expiry.

## Rate limits (DB-backed, `lib/rate-limit.ts` + Better Auth built-in)
| Surface | Limit | Failure mode |
|---|---|---|
| Sign-in / sign-up (Better Auth) | 10/min per IP rule | fail-open (built-in) |
| Global API (Better Auth) | 100/min | fail-open (built-in) |
| Pro upgrade code (`pro-upgrade:{userId}`) | 5/hour, constant-time hash compare | **fail-closed** |
| Cron test endpoint (`cron-test:{ip}`) | 10/hour | fail-open, plus secret required |

Replica caveat: Better Auth's built-in limiter is per-instance; the DB-backed
limiter is shared. Both are speed bumps, not walls — the real controls are
hashing/lockout and secret strength.

## Env vars (fail-fast in production — `lib/env.ts`)
Required in production: `DATABASE_URL`, `BETTER_AUTH_SECRET` (≥32 chars),
`BETTER_AUTH_URL`, `CRON_SECRET`. Optional: `RESEND_API_KEY`,
`PILOT_UPGRADE_CODE` (≥16 chars recommended; warned otherwise),
`GEMINI_API_KEY`, `GOOGLE_CLIENT_ID/SECRET`. No `NEXT_PUBLIC_` secrets exist.

## Secrets & logging audit (Task 2.5)
- Grep for `console.*` with email/token/secret/password: one hit (cron
  weekly-summary failure log included the recipient email) — changed to log
  user id only.
- No secret values in client bundles (server-only modules; verified against
  build output in Sprint 02 verification).
- `.env.local` is git-ignored; only `.env.example` (names, no values) tracked.

## CSP decision (Task 2.6)
`Content-Security-Policy-Report-Only` ships site-wide
(`default-src 'self'`, `frame-ancestors 'none'`, inline scripts/styles
allowed for Next.js + the inline theme bootstrap in `app/layout.tsx`).
**Deferred enforcement:** after a clean pilot week with zero report
violations, drop `-Report-Only`. A nonce-based strict CSP needs middleware
and is tracked as a post-launch item (Sprint 09 Task 9.4). Other headers
(HSTS, nosniff, X-Frame-Options DENY, Referrer-Policy, Permissions-Policy)
already ship via `next.config.mjs` and were verified on the deployed build.

## Upload / payload limits (Task 2.4)
- Statement CSV: 5 MB (bytes, checked pre-parse). PDF bytes: 5 MB +
  base64 length cap; extracted text: 10 MB.
- Backup restore JSON: 15 MB serialized cap, then schema caps
  (20k expenses / 5k budgets / 20k income / 1k goals).
- Receipt field: 2,000 chars (zod).
