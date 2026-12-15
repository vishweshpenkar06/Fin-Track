# Sprint 02 — Auth Guard & Security Hardening

**Goal:** defense-in-depth around auth (server actions already enforce
`getUserId()` — this sprint makes the *routing* layer enforce it too), abuse
rate limits, and a secrets/upload audit. **Fixes:** B4, B5 (auth part).
**Depends on:** Sprint 01 (independent code-wise, but keep order).

## Task 2.1 — Server-side guard for `(app)/*`

**Description:** `app/(app)/layout.tsx` is a client component with no session
check and there is no middleware; every page except dashboard renders the
shell to anonymous visitors (and shows leftover local-first data — the
shared-browser leak fixed for logout in the pre-plan pass, but pages still
render logged-out). Add a **server wrapper**: keep the client layout as-is,
add `app/(app)/layout.tsx` → rename client part to `app-shell.tsx`, server
layout calls `auth.api.getSession({ headers })` and `redirect('/login')`
when absent. (Middleware via `proxy.ts`/`middleware.ts` checking the session
cookie is an acceptable alternative — pick ONE, justify in report. Server
layout is smaller and doesn't fight Better Auth cookie config.)

**Acceptance criteria:**
- [ ] Logged-out visit to `/expenses`, `/budgets`, `/goals`, `/reports`, `/import`, `/settings`, `/household`, `/billing`, `/insights`, `/recurring`, `/privacy` → redirect to `/login` (server-side, no shell flash)
- [ ] Logged-in navigation unchanged; `(app)/error.tsx` still works
- [ ] No page double-redirects after login (`/dashboard` flow intact)

**Verification:** manual incognito checks per route + `pnpm build` (routes stay ƒ/○ as before) + existing e2e `e2e/auth-flow.spec.ts` still green.
**Files:** `app/(app)/layout.tsx`, `app/(app)/app-shell.tsx` (new), possibly `lib/auth.ts` (session helper)
**Scope:** S

## Task 2.2 — Rate limiting on abuse surfaces

**Description:** No rate limiting exists anywhere. Add a tiny in-DB or
in-memory limiter (ponytail: a `rateLimit` table keyed by user/IP+action with
window counts is enough at this scale; no Redis, no new service = ₹0) and
apply to: (a) sign-in/sign-up attempts (Better Auth has built-in rate limit
config — enable it first, custom only where it doesn't reach), (b) Pro code
upgrade attempts (full fix in Sprint 05 Task 5.2 — this task adds the counter
mechanism), (c) cron test endpoint, (d) import preview.

**Acceptance criteria:**
- [ ] N+1 rapid `upgradeToPro` calls → blocked with clear error, counter increments
- [ ] Auth endpoints respect Better Auth rate-limit config (document chosen limits)
- [ ] Limiter fails **open** on DB error for auth, **closed** for Pro-code path (justify in code comment)

**Verification:** `pnpm test` for limiter logic (pure function) + manual burst test.
**Files:** `lib/rate-limit.ts` (new), `app/actions/billing.ts`, `app/api/cron/weekly-summary/test/route.ts`, `lib/auth.ts`
**Scope:** M

## Task 2.3 — Fail-fast env validation at boot

**Description:** `BETTER_AUTH_URL` silently falls back to `http://localhost:3000`
in production (breaks OAuth callbacks); `DATABASE_URL` placeholder (from the
pre-plan fix) can mask misconfiguration until query time. Add a single
`lib/env.ts` check run once at server start: in production, require
`DATABASE_URL`, `BETTER_AUTH_SECRET` (≥32 chars), `BETTER_AUTH_URL`,
`CRON_SECRET`; warn-only in development. Cron/email/Gemini keys stay optional.

**Acceptance criteria:**
- [ ] Production boot with missing `BETTER_AUTH_URL` → clear startup error naming the variable (not a localhost fallback)
- [ ] Dev boot unaffected; `.env.example` matches `lib/env.ts` exactly

**Verification:** boot dev server with vars unset → works; simulate production env check in a test.
**Files:** `lib/env.ts` (new), `lib/auth.ts`, `lib/db/index.ts`, `.env.example`
**Scope:** S

## Task 2.4 — Upload & payload limits audit

**Description:** Import accepts CSV/PDF uploads; backup restore accepts large
JSON. Audit every entry point for size caps: file size, decompressed PDF text
length, JSON body size, base64 receipt length (already `max(2000)` — verify
all paths), and `unpdf` resource bounds. Reject oversize with a friendly
error before parsing.

**Acceptance criteria:**
- [ ] Oversize CSV/PDF/backup payloads rejected with specific message, no OOM/timeout
- [ ] Limits documented in one place (`lib/limits.ts` or per-module constants with comments)

**Verification:** manual: generate a 20 MB CSV → clean rejection; normal fixture still imports.
**Files:** `app/actions/import.ts`, `app/actions/backup.ts`, `lib/import/pdf.ts`
**Scope:** S

## Task 2.5 — Secrets & client-exposure audit

**Description:** Grep the whole repo (incl. `.next` build output after a
build) for `NEXT_PUBLIC_` misuse, secrets in client components, tokens in
logs (`console.*` with user data/email), and committed files (`.env*` in
git history). Fix findings; add `.env*` (except example) to `.gitignore`
verification.

**Acceptance criteria:**
- [ ] No secret value reachable in client JS bundle (check build output)
- [ ] No `console.log` of emails/tokens/PII in server actions (cron error logs email — reduce to user id)
- [ ] Report lists every grep hit and its disposition

**Verification:** `pnpm build` + bundle grep commands in report; `git log --all --full-history -- .env*` clean.
**Files:** wherever hits are (expected: `app/api/cron/weekly-summary/route.ts` logging, maybe `lib/email.ts`)
**Scope:** S

## Task 2.6 — Security headers verify + CSP decision

**Description:** `next.config.mjs` already sets HSTS/nosniff/frame/referrer/
permissions headers. Verify each actually ships on `/`, `/login`, API routes;
then decide CSP: either ship a tested `Content-Security-Policy` (must allow
Next inline theme script in `app/layout.tsx` — use hash or nonce) or document
explicitly why CSP is deferred with a follow-up issue. No silent half-CSP.

**Acceptance criteria:**
- [ ] Header dump (curl -I) for 3 route classes in report
- [ ] CSP enabled-and-working (login/theme/dashboard render, no console violations) OR deferral documented with owner+date

**Verification:** `curl -sI localhost:3000/login` etc.; browser console clean.
**Files:** `next.config.mjs`, `app/layout.tsx`
**Scope:** S

## Checkpoint — Sprint 02

- [ ] Logged-out redirect works for every `(app)` route
- [ ] `pnpm type-check && pnpm lint && pnpm test && pnpm build` pass
- [ ] Secrets audit report attached (commands + hits, even if zero)
- [ ] MASTER-CHECKLIST Sprint 02 ticked
