# Sprint 06 — UX Completeness

**Goal:** every screen does what its copy promises: currency is real,
onboarding is reachable, households/recurring behave, PWA lifecycle is sane.
**Fixes:** B18, B19, B20, B21, B22, B23. **Depends on:** Sprints 01–05
(no hard deps except 04 for recurring/local data shapes — keep order).

## Task 6.1 — One currency formatter everywhere (B18)

**Description:** `user.currency` is stored but never read; pages hardcode `$`
(dashboard partially) and `₹` (partially) inconsistently. Create
`lib/format.ts`: `formatMoney(amount, currency)` using `Intl.NumberFormat`
with the user's currency (fallback map ₹/$/€/£), thread currency into pages
via existing data loads (`getCurrentUser` / dashboard action already fetch
the user — extend return shape, don't add queries). Replace every hardcoded
`$`/`₹` in `(app)` pages + insights strings. Amounts stay stored as plain
numbers — display only.

**Acceptance criteria:**
- [ ] Set currency=EUR on test account → every money figure on dashboard/expenses/budgets/goals/reports/insights shows € formatting, no `$` anywhere
- [ ] `grep -rn '\$' app/(app)` money usages gone (except fallbacks in format.ts)
- [ ] Existing users (currency null) → default ₹ (product is India-first; document)

**Verification:** `pnpm test` formatter unit cases + manual currency flip check on all pages.
**Files:** `lib/format.ts` (new), `app/(app)/*/page.tsx`, `app/actions/{insights,ai-insights,settings}.ts`, `lib/ai/insight-rules.ts`
**Scope:** L — split per page if needed; formatter first, then pages in batches.

## Task 6.2 — Onboarding reachable + honest (B19)

**Description:** Nothing links to `/onboarding`; both sign-up paths redirect
to `/dashboard`, so currency/budget setup never runs; and currency-save
failures are swallowed while the flow advances anyway. Fix: sign-up (email +
Google callback) → `/onboarding` when user has no currency set (check in
dashboard server component or auth callback — pick one, document); onboarding
save failures show error and block advance; step-2 empty budget is a real
optional skip (label it "Skip" clearly, button not just disabled-dead).

**Acceptance criteria:**
- [ ] Fresh sign-up lands on onboarding; completing it lands on dashboard with chosen currency visible everywhere (Task 6.1)
- [ ] Returning user with currency set skips onboarding
- [ ] Failed currency save → error shown, user stays on step 1

**Verification:** manual fresh-account flow both providers; `pnpm test` for redirect-condition helper if extracted.
**Files:** `app/onboarding/page.tsx`, `components/auth-form.tsx`, `components/google-sign-in.tsx`, `app/(app)/dashboard/page.tsx`
**Scope:** M

## Task 6.3 — Household invite/switcher/month fixes (B20)

**Description:** Three bugs: (a) joining via invite link then refreshing with
the pre-join query id lands on the wrong household — pass `joined.id` to
`refreshHouseholds`; (b) header switcher pushes `?householdId=` but the page
reads `window.location.search` once on mount — drive from
`useSearchParams()` with effect deps (or key content by param); (c) clearing
the month input fires `getHouseholdDetails(id, "")` producing `NaN` bounds —
ignore empty month changes / reset to current month. Also make the member
weight input controlled (or reset on server rejection) so rejected values
don't display as if saved (server now owner-only per pre-plan fix — UI should
hide/disable weight editing for non-owners instead of letting it fail).

**Acceptance criteria:**
- [ ] User with household A opens invite for B → lands viewing B
- [ ] Switcher changes household while already on `/household` page
- [ ] Clearing month input → no error state, stays on last valid month
- [ ] Non-owner sees weights read-only

**Verification:** manual two-account flow; `pnpm build`.
**Files:** `app/(app)/household/page.tsx`, `components/household-switcher.tsx`
**Scope:** M

## Task 6.4 — Recurring: cluster key + persistent dismiss (B21)

**Description:** Two amount clusters under one merchant pattern overwrite
each other on the `(userId, merchantPattern)` unique key; dismissing a
series only flips `active`, and the next sync (auto-run after import)
reactivates it. Fix: include a cluster discriminator in the key (e.g.
`merchantPattern + '|' + frequency + '|' + roundedAmountBucket`) via
migration (Sprint 01-style, on branch first); persist dismissals
(`dismissedAt` or a dismissed-patterns list) excluded by sync; un-dismiss
path in UI if trivial.

**Acceptance criteria:**
- [ ] Netflix ₹199 + ₹649 monthly → two distinct series coexist
- [ ] Dismissed false-positive stays dismissed across import-triggered resync
- [ ] Migration dedupes existing collisions with logged counts

**Verification:** `pnpm test` extend `__tests__/recurring.test.ts` + manual import flow.
**Files:** `lib/db/schema.ts`, `scripts/migrations/005-recurring-key.sql`, `lib/ai/recurring-store.ts`, `app/actions/recurring.ts`, `app/(app)/recurring/page.tsx`
**Scope:** M

## Task 6.5 — Service worker lifecycle (B22)

**Description:** Register only on mount-if-enabled means toggling local-first
on in Privacy never registers until hard reload; toggling off never
unregisters; `activate` never purges old caches; navigate handler caches
every response (incl. errors/redirects). Fix: toggle handlers
register/unregister explicitly (or storage-event listener in provider);
`activate` deletes all caches except current version; only cache
`response.ok` navigations; bump cache version.

**Acceptance criteria:**
- [ ] Toggle on → SW active without reload (DevTools → Application shows it)
- [ ] Toggle off → SW unregistered, server mode clean
- [ ] Version bump purges previous cache (DevTools cache storage check)

**Verification:** manual DevTools checks (list them in report); `pnpm build`.
**Files:** `public/sw.js`, `components/local-first-provider.tsx`, `app/(app)/privacy/page.tsx`
**Scope:** S

## Task 6.6 — Reports race + forecast month-filling (B23)

**Description:** (a) Rapid period switching lets a slow earlier response
overwrite newer charts — sequence-guard `loadReports` (ref counter, ignore
stale). (b) Forecast regresses over only months-with-spending (Jan+Mar →
treated consecutive) and recent-vs-prior windows overlap — zero-fill a
contiguous month range before regressing; compute recent/prior from disjoint
calendar windows. Behavior change: existing predictor tests may encode the
bug — if so, flag per repo rule (do not silently edit tests; report first).

**Acceptance criteria:**
- [ ] Rapid Month→Year→Month toggling always ends showing Month data
- [ ] Jan+Mar-only spending forecasts as month 3 position, with a test
- [ ] Any test changed for (b) is called out explicitly in the sprint report

**Verification:** `pnpm test` (predictor/insights suites) + manual rapid-toggle.
**Files:** `app/(app)/reports/page.tsx`, `lib/ai/predictor.ts`, `lib/ai/insight-rules.ts`
**Scope:** M

## Task 6.7 — Empty/error states sweep

**Description:** Pre-plan fixed save errors on 3 pages. Sweep the rest
(reports, insights, recurring, household, import, privacy, billing already
done): every loader failure shows an error banner with retry, never a fake
"no data" empty state; expired-session lands on login (Sprint 02 guard) not
empty screens. Keep the pattern uniform (one small `ErrorBanner` component
reused).

**Acceptance criteria:**
- [ ] Kill the DB/dev-server mid-load on each page → error + retry visible, no misleading empty state
- [ ] Expired session → `/login`, everywhere

**Verification:** manual per page (checklist in report); `pnpm build`.
**Files:** `components/error-banner.tsx` (new), `(app)/*/page.tsx` as needed
**Scope:** M

## Checkpoint — Sprint 06

- [ ] Currency flip verified on every money page; onboarding flow verified fresh-account
- [ ] Household/recurring/SW manual scenarios pass per acceptance criteria
- [ ] `pnpm type-check && pnpm lint && pnpm test && pnpm build` pass
- [ ] MASTER-CHECKLIST Sprint 06 ticked
