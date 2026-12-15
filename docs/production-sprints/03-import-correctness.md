# Sprint 03 — Import Correctness

**Goal:** bank imports are *exactly* right — PDFs parse, legitimate repeat
transactions survive dedupe, dates/amounts decode unambiguously.
**Fixes:** B6, B7, B8, B9. **Depends on:** Sprint 01 (date validator, Task 1.1).

## Task 3.1 — Real PDF line parser (B6)

**Description:** Today extracted PDF text is fed to the CSV parser unchanged —
space-separated columns collapse into one field and commas inside amounts
split numbers mid-value. Write `parseStatementText` in `lib/import/pdf.ts`:
split lines, detect the date token, take trailing numeric columns
(amount/balance tokens from the right), join the middle as description.
Detect "no column structure found" and return a clear user error instead of
a garbage preview. Keep CSV path untouched.

**Acceptance criteria:**
- [ ] Fixture PDFs (text layer) for HDFC/ICICI/SBI/Axis-style layouts parse to correct date/description/amount
- [ ] Amount `50,000.00` at line end parses as 50000, not split fields
- [ ] Structure-less text → explicit error message, import blocked (not silently wrong)

**Verification:** `pnpm test` with new fixtures in `__tests__/fixtures/` (generated text-layer PDFs or extracted-text fixtures if PDF generation is heavy — justify); manual upload of one real-format sample.
**Files:** `lib/import/pdf.ts`, `app/actions/import.ts`, `__tests__/import.test.ts`, `__tests__/fixtures/*`
**Scope:** L (split: parser → fixtures → wiring if it grows)

## Task 3.2 — Dedupe that keeps legitimate repeats (B7)

**Description:** Hash is `user|date|amount|type|normalized description`;
intra-file repeats are dropped, so two ₹50 rides/day lose one forever.
Redesign: include running **balance** and/or bank reference/UTR when the
source provides them; for intra-file duplicates without disambiguators, use
*count-aware* matching against existing DB rows (multiset compare, not set
compare) so N identical existing rows + M identical file rows import only
M−N. Document the tradeoff in code (`ponytail:` comment naming the ceiling).

**Acceptance criteria:**
- [ ] Two identical ₹50 same-day rides in one file, zero in DB → both import
- [ ] Re-import of same file → zero new rows (idempotent)
- [ ] File with 3 identical, DB already has 1 → exactly 2 import

**Verification:** `pnpm test` — all three scenarios as cases in `__tests__/import.test.ts`; manual double-import check.
**Files:** `lib/import/dedupe.ts`, `app/actions/import.ts`, `lib/import/types.ts`, `lib/import/csv.ts` (balance/ref plumbing)
**Scope:** M

## Task 3.3 — Date-order handling (B8)

**Description:** Numeric dates are assumed `DD/MM/YYYY`. Add a `dateOrder`
option (`'DMY' | 'MDY'`, default DMY for Indian banks) to column
mapping/templates, plus inference: sample rows containing a component >12
reveal the order — warn/suggest, never silently flip. `12/31/2026` under MDY
must parse; under DMY must error clearly (already), not guess.

**Acceptance criteria:**
- [ ] Template/mapping exposes date-order; default DMY unchanged for existing Indian-bank files
- [ ] MDY fixture parses correctly end-to-end
- [ ] Inference only *suggests* (UI hint), import still uses chosen order

**Verification:** `pnpm test` (parseDate cases both orders) + manual mapping UI check.
**Files:** `lib/import/normalize.ts`, `lib/import/banks.ts`, `lib/import/types.ts`, `app/(app)/import/page.tsx`
**Scope:** M

## Task 3.4 — Decimal-comma amounts (B9)

**Description:** All commas are stripped, so European `123,45` becomes
`12345` (100× error). Rule: if the token has no dot and exactly one comma
followed by 1–2 digits at the end → decimal comma. Indian grouping
(`1,00,000`, `50,000.00`) has ≥2 commas or a dot → thousands separators as
today. Apply in `parseAmount` only.

**Acceptance criteria:**
- [ ] `123,45` → 123.45 · `1,00,000` → 100000 · `50,000.00` → 50000 · `1.234,56` → 1234.56 (if supported, else documented unsupported)
- [ ] No existing fixture changes value

**Verification:** `pnpm test` amount cases; re-run full import suite.
**Files:** `lib/import/normalize.ts`, `__tests__/import.test.ts`
**Scope:** S

## Task 3.5 — Import preview integrity (totals cross-check)

**Description:** The preview must prove its own math: show parsed-row count,
skipped-as-duplicate count, error count, and sum(dr)/sum(cr) totals; require
the user to confirm. Post-import, show the same numbers reconciled against
inserted rows. Any mismatch blocks with an explanation. (Implements the
"prove the numbers" discipline for the one path that creates money data
bulk-wise.)

**Acceptance criteria:**
- [ ] Preview totals equal sum of rows that will be inserted (test)
- [ ] Post-import report matches preview numbers; discrepancies surface as errors, not silence

**Verification:** `pnpm test` + manual import of fixture with known totals.
**Files:** `app/actions/import.ts`, `app/(app)/import/page.tsx`
**Scope:** M

## Checkpoint — Sprint 03

- [ ] All import fixtures (CSV + PDF-text) parse to asserted values
- [ ] Double-import idempotency proven by test
- [ ] `pnpm type-check && pnpm lint && pnpm test && pnpm build` pass
- [ ] MASTER-CHECKLIST Sprint 03 ticked
