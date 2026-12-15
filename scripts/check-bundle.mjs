// Sprint 07 Task 7.5 — bundle budget gate.
// Fails CI if total client JS in .next/static grows past the budget.
// Baseline Dec 2026: ~1.57 MB across 35 files. Budget = baseline + ~15%.
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const BUDGET_BYTES = Number(process.env.BUNDLE_BUDGET_BYTES ?? 1_800_000)

function walk(dir) {
  let total = 0
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) total += walk(full)
    else if (entry.name.endsWith('.js')) total += statSync(full).size
  }
  return total
}

const total = walk('.next/static')
console.log(`Client JS total: ${(total / 1024 / 1024).toFixed(2)} MB (budget ${(BUDGET_BYTES / 1024 / 1024).toFixed(2)} MB)`)
if (total > BUDGET_BYTES) {
  console.error(`Bundle budget exceeded by ${((total - BUDGET_BYTES) / 1024).toFixed(0)} KB.`)
  console.error('Investigate with `npx next build` output per-route sizes before raising the budget.')
  process.exit(1)
}
console.log('Bundle budget OK')
