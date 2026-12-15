# Sprint 05 — Billing Integrity

**Goal:** plan limits are actually enforced under concurrency, the Pro
upgrade path can't be brute-forced, and backup encryption meets current
standards. **Fixes:** B15, B16, B17 (+ B5 Pro-code half). **Depends on:**
Sprint 01 (FKs), Sprint 02 Task 2.2 (rate-limit counter).

## Task 5.1 — Race-proof transaction/account limits (B15)

**Description:** `assertTransactionLimit`/`assertNewAccountAllowed` do
count-then-insert in separate statements; parallel calls both pass and
exceed the cap. Ponytail-correct fix at this scale: perform count+insert in
one `db.transaction` with `SELECT … FOR UPDATE` on the user row (serializes
per-user writers — exactly the granularity we need), re-checking inside the
transaction. Apply to `addExpense`, `addIncome`, `updateExpense`
(paymentMethod change), and local-sync inserts. No distributed locks, no Redis.

**Acceptance criteria:**
- [ ] 20 parallel `addExpense` at limit−1 → exactly 1 succeeds, rest get limit error (concurrency test)
- [ ] Sequential behavior unchanged (existing billing tests green)
- [ ] Transaction helper is shared (one implementation, all four call sites)

**Verification:** `pnpm test` (`__tests__/billing.test.ts` + concurrency case against branch DB or mocked tx); manual burst via script.
**Files:** `lib/billing/usage.ts`, `app/actions/{expenses,income}.ts`, `app/actions/local-sync.ts`
**Scope:** M

## Task 5.2 — Pro upgrade code hardening (B16)

**Description:** Plain `===` against `PILOT_UPGRADE_CODE`, no attempt
limiting, production requires a "long random code" only by convention.
Changes: (1) compare SHA-256 hashes in constant time (`timingSafeEqual`
from `node:crypto`); (2) per-user attempt counter via Sprint 02 limiter —
e.g. 5 failed attempts/hour, generic error message (never reveal which part
failed); (3) startup env check (Sprint 02 Task 2.3) warns if
`PILOT_UPGRADE_CODE` < 16 chars in production; (4) dev-only `'pilot'`
fallback stays strictly `NODE_ENV !== 'production'` (verify, don't regress).

**Acceptance criteria:**
- [ ] 6th wrong attempt in an hour → blocked message, correct code during lockout also blocked (documented UX)
- [ ] Correct code succeeds; wrong-code errors indistinguishable
- [ ] Audit log line (user id + timestamp, never the attempted code)

**Verification:** `pnpm test` billing cases + manual burst.
**Files:** `app/actions/billing.ts`, `lib/billing/limits.ts`, `lib/rate-limit.ts`
**Scope:** S

## Task 5.3 — Backup KDF upgrade + envelope validation (B17)

**Description:** PBKDF2-HMAC-SHA256 at 210k iterations (OWASP: 600k).
Raise to 600k for **new** backups; store iterations in the envelope
(already store salt/iv — add `iter` field, default-read 210k for old files
so existing backups still decrypt). Validate decoded salt = 16 bytes and
IV = 12 bytes on decrypt; reject truncated envelopes with a clear error.

**Acceptance criteria:**
- [ ] New backup → envelope shows 600k; decrypt round-trips
- [ ] Pre-change fixture backup (210k) still decrypts
- [ ] Truncated/corrupt salt or IV → specific error, no partial plaintext

**Verification:** `pnpm test` extend `__tests__/backup.test.ts` crypto cases.
**Files:** `lib/crypto/backup.ts`, `lib/backup/schema.ts` (if envelope typed there)
**Scope:** S

## Task 5.4 — Usage counters integrity (display = enforcement)

**Description:** Billing page numbers must equal enforcement numbers:
`getMonthlyTransactionCount` (now expenses+income), `getUsedAccounts`,
household count. Add a reconciliation test: seed mixed data → `getUsageSummary`
matches direct SQL counts. Fix any drift found (e.g. tombstoned rows counted
after Sprint 04 — decide: tombstones excluded from counts, document).

**Acceptance criteria:**
- [ ] Reconciliation test passes; tombstone counting rule documented in code
- [ ] Billing page numbers after Sprint 01–04 changes still match DB truth

**Verification:** `pnpm test` + manual billing page vs SQL.
**Files:** `lib/billing/usage.ts`, `__tests__/billing.test.ts`
**Scope:** S

## Checkpoint — Sprint 05

- [ ] Concurrency limit test passes; brute-force lockout manual-checked
- [ ] Old + new backup envelopes both decrypt
- [ ] `pnpm type-check && pnpm lint && pnpm test && pnpm build` pass
- [ ] MASTER-CHECKLIST Sprint 05 ticked
