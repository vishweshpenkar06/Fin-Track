# Improvement changelog — money OS

Branch: `feat/money-os`. Work is recorded phase by phase with acceptance status.

## Phase 0 — Baseline (complete)

- Verified `pnpm test` (130 tests), `pnpm type-check`, `pnpm lint` green.
- Fixed build failure: `Resend` was constructed at module scope in `lib/email.ts`, so `pnpm build`
  required `RESEND_API_KEY` even when email was unused. It is now constructed lazily inside
  `sendWeeklySummary`.
- Build is green with only `DATABASE_URL` and `BETTER_AUTH_SECRET` set.

## Phase 1 — Import pipeline (complete)

- Added `lib/import/types.ts`, `csv.ts` (quoted fields, delimiter detection, preamble detection),
  `banks.ts` (HDFC, ICICI, SBI, Axis templates + generic fallback), `normalize.ts` (INR amounts,
  ISO dates, debit/credit direction), `dedupe.ts` (SHA-256 over userId + date + amount + type +
  normalized description), `pdf.ts` (text extraction via `unpdf`, in-memory password).
- Added `app/actions/import.ts` (`previewStatement`, `importStatement`, 5 MB / 5000 row caps,
  batched inserts, duplicate skip counts) and `app/(app)/import/page.tsx` (upload → preview → column
  mapping → import summary, saved templates in localStorage).
- Added `expense.importHash`, `income.importHash` and per-user unique indexes.
- Acceptance: 4 bank fixtures import correctly; duplicate hashes are stable; 200-row hash/parse in
  < 2 s. PDF export-CSV fallback message is shown when text extraction fails.

## Phase 2 — Auto-categorization (complete)

- Rewrote `lib/ai/categorizer.ts`: merchant keyword scoring with word boundaries, Indian merchant
  keywords, confidence, user rules applied first.
- Added `lib/ai/normalize-merchant.ts` and `lib/ai/rules.ts`; user corrections in `updateExpense`
  create/update a `category_rule` row.
- Expanded `lib/categories.ts` to Dining, Groceries, Transport, Entertainment, Utilities, Rent,
  Healthcare, Shopping, Education, Subscriptions, Insurance, Fees, Transfer, Income, Other.
- Acceptance: 200-row labeled fixture reaches 100% in `__tests__/categorizer-accuracy.test.ts`
  (threshold 80%). No external API required. The optional Transformers.js zero-shot model was not
  added: rules already meet the accuracy target and no model download is needed (`ponytail`).
- Text-based PDF import uses `unpdf`; scanned PDFs get the CSV-export fallback.

## Phase 3 — Recurring detection (complete)

- Added `lib/ai/recurring.ts` (merchant + amount clustering, weekly 7±2, monthly 27–32, yearly
  365±10, ≥3 occurrences, confidence from interval consistency and amount variance, last-write
  forward next date).
- Added `recurring_series` table, `lib/ai/recurring-store.ts`, `app/actions/recurring.ts`,
  `app/(app)/recurring/page.tsx`, dashboard due-soon banner (3-day alert), and detection after
  import.
- Acceptance: Netflix, Spotify, rent, and yearly insurance fixtures detected; one-off Amazon/Uber
  purchases not flagged; upcoming bills and monthly total render.

## Phase 4 — Shared budgets (complete)

- Added `household`, `household_member` (with `shareWeight` for custom splits), `household_budget`
  tables and `expense.householdId`.
- Added `app/actions/household.ts` (create, join by invite link/code, budgets, share/unshare
  expenses, weights), `lib/household/settle.ts` (balances and minimal transfer set), and
  `app/(app)/household/page.tsx`.
- Added a household switcher in the app layout and command palette.
- Acceptance: 2-user sharing, budget sums across members' shared expenses, settlement math and
  custom weights covered by unit tests.

## Phase 5 — Local-first and encryption (complete)

- Added `lib/local/db.ts` (Dexie: expenses, budgets, income, goals, categories, syncQueue),
  `lib/local/local-first.ts` (hydration, local CRUD, last-write-wins conflicts, queue flush),
  `lib/local/conflict.ts`, `app/actions/local-sync.ts`, `components/local-first-provider.tsx`,
  and `public/sw.js` for page/asset caching.
- Expenses and budgets read/write locally when `NEXT_PUBLIC_LOCAL_FIRST=true` or the privacy-page
  toggle is enabled; the queue replays on reconnect. Other domains remain server-first.
- Added `lib/crypto/backup.ts` (PBKDF2-SHA256 → AES-GCM-256 envelope), `lib/backup/schema.ts`,
  `app/actions/backup.ts`, and a privacy page with export/restore, data-flow explanation, local
  data clearing, and delete-all-data.
- Passphrase is kept in component state only and never persisted or transmitted.
- Acceptance: encryption round-trip, wrong-passphrase and tamper rejection, conflict resolution
  covered by unit tests. Offline behavior requires enabling the flag; a full cold-start offline
  experience depends on the service-worker cache having been populated once.
- Backup export/restore are Pro-gated per the billing spec.

## Phase 6 — AI insights (complete)

- Replaced the action's inline logic with `lib/ai/insight-rules.ts`: monthly narrative (top
  categories, month-over-month change, savings rate), 2σ anomalies with transaction citations,
  "Where can I save ₹X?" numbers, subscription creep, over/near-budget alerts, and forecasts.
- Every insight now carries `evidence` (labels, values, links, transaction ids) rendered in the UI.
- Optional Gemini narration via `lib/ai/gemini.ts` only when `GEMINI_API_KEY` exists; generated
  numbers are validated against the deterministic summary and discarded if unsupported. Core
  insights work with no key, so hallucinated transactions are avoided.
- Acceptance: insights render with numbers and links; fixture tests cover narrative, anomalies,
  savings suggestion, subscriptions, budgets, and evidence on every insight.

## Phase 7 — Billing and pilot (code complete; pilot not run)

- Added `lib/billing/limits.ts`, `lib/billing/usage.ts`, `app/actions/billing.ts`, and
  `app/(app)/billing/page.tsx` with pricing, usage meters, and a pilot upgrade code.
- Free limits enforced: 2 payment methods, 100 transactions/month, no import, no household,
  no encrypted backup. Pro is unlimited with import, households, and backups.
- `PILOT_UPGRADE_CODE` gates upgrades in production; development accepts `pilot`. No payment
  processor is wired (out of scope and no paid API).
- `docs/PILOT.md` contains the 20-user plan and a report template. The actual 20-user pilot,
  500-transaction target, and measured categorization accuracy cannot be produced by an agent;
  those fields are intentionally left unfilled.

## Operations

- Added `scripts/migrate-money-os.js` (`pnpm db:migrate:money-os`) for the new columns/tables and
  indexes. It is idempotent and follows the repo's existing manual schema-sync convention.
- Added `.env.example` entries for `NEXT_PUBLIC_LOCAL_FIRST`, `PILOT_UPGRADE_CODE`, and Gemini.

## Known limitations / follow-ups

- The 20-user pilot is not run; see `docs/PILOT.md`.
- Playwright E2E covers the pre-existing auth flow only. New-flow E2E requires a live Neon DB and
  authenticated test users, so it was not executed here; unit and build checks are green.
- PDF parsing only handles text-based PDFs; scanned statements need a CSV export.
- Local-first covers expenses and budgets; income/goals tables are local but server-first.
- Household invitations use share links/codes, not Resend email invites.
- The optional Transformers.js model is not bundled; rule-based categorization meets the target.
