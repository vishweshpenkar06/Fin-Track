# 20-user pilot plan and report

## Goal

Validate that Fin-Track works as a privacy-first money OS for a small group before any paid launch.

## Cohort

- 20 people: classmates and family.
- Mix: 10 with regular salaried income and subscriptions; 10 with variable/shopkeeper income.
- Each participant gets a Pro pilot account (upgrade code from `PILOT_UPGRADE_CODE`, or `pilot` in
  development) so import, households, and encrypted backup can be exercised.

## Onboarding checklist (per participant)

1. Sign up and record at least one manual expense and one budget.
2. Import one CSV statement (HDFC, ICICI, SBI, or Axis) and confirm preview/mapping.
3. Re-import the same file; verify duplicates are skipped.
4. Correct one wrong category; verify the saved rule applies to a later import.
5. Run a recurring scan; confirm Netflix/Spotify/rent/insurance appear and one-off purchases do not.
6. Open insights; verify every number links back to transactions or aggregates.
7. (Optional) Enable local-first, add an expense offline, reconnect, and verify sync.
8. Export an encrypted backup with a passphrase, restore it, and confirm counts match.
9. If sharing a household: create/join with an invite link and check settlement.

## Metrics to collect

| Metric | How to measure | Target |
|---|---|---|
| Transactions imported | Sum of `importStatement` imported counts | ≥ 500 total |
| Categorization accuracy | Correct categories / imported expenses after user review | ≥ 80% |
| Recurring precision | True recurring series / detected series | ≥ 80% |
| Weekly active users | Distinct users with a session per week | ≥ 12 by week 2 |
| Time to first insight | Signup → first insights page view | < 10 min median |
| Free-to-paid conversion | Pilot users opting to continue paid | Record only |
| Import duplicate rate | Skipped / attempted rows on re-import | 100% on repeat |

## Feedback prompts

- Which bank CSV format broke mapping?
- Which categories were wrong, and what merchant text caused it?
- Were recurring alerts useful or noisy?
- Did offline edits sync without conflicts?
- Did the encrypted backup restore cleanly?

## Report

Fill this in after the pilot and commit it with the results.

- Pilot window: _not run_
- Participants: _not run_
- Transactions imported: _not run_ (target ≥ 500)
- Measured categorization accuracy: _not run_ (target ≥ 80%)
- Recurring precision: _not run_
- Weekly active users: _not run_
- Median time to first insight: _not run_
- Duplicate import rate: _not run_
- Top three issues found: _not run_
- Changes made from feedback: _not run_
